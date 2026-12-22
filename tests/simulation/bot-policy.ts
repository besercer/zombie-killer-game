import type { InputMessage, PlayerAction } from '@shared/network/protocol';

import type { SteerDirection } from './bot-navigator';
import type { BotConfig, BotView } from './sim-types';

/**
 * Deterministic bot policy — no Math.random anywhere, so a seed fully determines
 * a run. Deliberately simple and readable: it is a measuring instrument for the
 * difficulty curve, not an attempt at optimal play. What matters is that it plays
 * the *same* way before and after a balance change.
 *
 * Behaviour: aim at the nearest zombie, back away when it gets close, fire when
 * something is in range, reload when dry, and work a fixed shopping list in PREP.
 *
 * The policy only decides *where it wants to be*. Getting there around walls is
 * the navigator's job (see `bot-navigator.ts`) — that split is what keeps this
 * file readable while the bot still handles real map geometry.
 */

/** Routes a straight-line wish into a wall-aware direction. */
export type SteerFn = (
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  stuckMs: number,
) => SteerDirection | null;

/** Weapons the bot will buy, cheapest-useful first. */
const WEAPON_PRIORITY = ['pistol', 'shotgun', 'mg', 'sniper'];

/**
 * Draw the blade once a shielded zombie is this close (px, ~10 tiles).
 *
 * Distance-gated rather than "is the nearest target shielded" on purpose: in a mixed
 * crowd the nearest target flips every few ticks, and the bot would spend the fight
 * swapping weapons instead of swinging. A plate that has entered this radius is
 * closing in and stays relevant until it dies.
 */
const MELEE_COUNTER_RANGE = 320;

/** One occupied inventory slot as the bot sees it. */
type SlotView = NonNullable<BotView['slots'][number]>;

/** Index of another slot matching `pick`, or -1. Never returns the active slot. */
function findOtherSlot(view: BotView, pick: (slot: SlotView) => boolean): number {
  return view.slots.findIndex(
    (slot, i) => slot !== null && i !== view.activeSlot && pick(slot),
  );
}

/**
 * Fewer rounds than this and a gun is not worth switching to — a knife at 90 dps
 * beats three shells followed by another switch. Guards against the flip-flop that
 * stalled wave 16: pull off the blade, fire the last of a magazine, run dry, pull
 * the blade again, never once closing the distance (#614).
 */
const MIN_SWITCHBACK_AMMO = 10;

/**
 * Who the bot is fighting this tick: the boss if one is alive, else the nearest.
 *
 * `bossFightTicks` measures boss spawn → boss death, and a bot that only ever shoots
 * whatever is closest spends a necromancer fight clearing the adds the necromancer
 * summons — it keeps 250 px of distance and teleports away when approached, so it is
 * almost never the closest thing. Measured that way the fight came out at 112,9 s
 * against a 90 s ceiling, with hardly a shot aimed at the boss. `isBoss` was in the
 * BotView from the first version and never read (#614).
 */
function pickTarget(view: BotView): BotView['zombies'][number] | undefined {
  return view.zombies.find((z) => z.isBoss) ?? view.zombies[0];
}

/**
 * What the trigger keys off: the boss while it is within reach, else the nearest
 * zombie that is (the list arrives sorted nearest-first).
 *
 * Separate from `pickTarget` because the two questions are different ones. Movement
 * asks "who am I fighting" — the boss, so the fight measures the boss (#614). The
 * trigger asks "can I hit anything right now", and reading the strategic target for
 * that answer deadlocks: with the hivemind 554 px out (mg reaches 400) and an add in
 * contact at 3 px, the bot retreated from the add, aimed at the boss, fired at
 * neither, and held wave 25 open for the full 417 s watchdog while 24 536 of 25 195
 * ticks had a killable zombie inside weapon range (#624).
 */
function pickFireTarget(view: BotView): BotView['zombies'][number] | undefined {
  const boss = view.zombies.find((z) => z.isBoss);
  if (boss && boss.dist <= view.range) return boss;
  return view.zombies.find((z) => z.dist <= view.range);
}

/** Index of the fullest other ranged slot and its ammo (-1 / 0 when there is none). */
function bestGunSlot(view: BotView): { slot: number; ammo: number } {
  let slot = -1;
  let ammo = 0;
  view.slots.forEach((s, i) => {
    if (s === null || s.isMelee || i === view.activeSlot) return;
    if (s.ammo > ammo) {
      ammo = s.ammo;
      slot = i;
    }
  });
  return { slot, ammo };
}

/** Quantised 8-direction movement, matching what a keyboard can express. */
function directionKeys(dx: number, dy: number): string[] {
  const keys: string[] = [];
  if (Math.abs(dx) < 0.35 && Math.abs(dy) < 0.35) return keys;
  const angle = Math.atan2(dy, dx);
  const octant = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
  // 0=E, 1=SE, 2=S, 3=SW, 4=W, 5=NW, 6=N, 7=NE  (screen coords: +y is down)
  if (octant === 7 || octant === 0 || octant === 1) keys.push('d');
  if (octant === 1 || octant === 2 || octant === 3) keys.push('s');
  if (octant === 3 || octant === 4 || octant === 5) keys.push('a');
  if (octant === 5 || octant === 6 || octant === 7) keys.push('w');
  return keys;
}

/**
 * Shopping list for the PREP phase, in priority order.
 * Returns at most `limit` actions — the server caps shop actions per tick, so the
 * harness spreads a longer list over several ticks.
 */
export function decideShopping(view: BotView, cfg: BotConfig, limit: number): PlayerAction[] {
  const actions: PlayerAction[] = [];
  const push = (a: PlayerAction): void => { if (actions.length < limit) actions.push(a); };

  // Ammo first. The server caps shop actions per tick, so priority order is what
  // actually gets bought — and a bot that spends everything on upgrades ends the
  // wave holding an empty gun, knifing stragglers one at a time. That is not a
  // measurement of the difficulty curve, it is a measurement of the bot.
  //
  // The condition must NOT read the active weapon alone. When a gun runs dry the
  // bot falls back to the knife (see `decideInput`), and `isMelee` then gated this
  // branch off for the rest of the run — a one-way door. Wave 19 on extreme
  // stalled exactly there: knife active, all four slots at 0 ammo, 31 714 unspent
  // currency, and not one ammo purchase in the whole PREP phase (#614).
  //
  // The threshold is also capped by what the weapon can physically hold. Five
  // magazine upgrades take the mg from 50 to 137 rounds but leave its reserve cap at
  // 250, so a refill tops the reserve out at 250 - 137 = 113 while "four magazines"
  // asks for 548. Uncapped, the condition can never be satisfied and the bot re-buys
  // a refill that adds nothing on every PREP tick — six `ammo:ammoRefill` in one prep
  // phase at wave 25, measured. Same shape as the #195 phantom weapon purchase.
  const rangedSlots = view.slots.filter((s): s is SlotView => s !== null && !s.isMelee);
  const anyRangedDry = rangedSlots.some((s) => s.ammo <= 0);
  const reserveCeiling = Math.max(0, view.maxReserveAmmo - view.magazineSize);
  const activeRangedLow =
    !view.isMelee &&
    view.reserveAmmo < Math.min(view.magazineSize * cfg.refillAmmoBelowMags, reserveCeiling);
  if (rangedSlots.length > 0 && (anyRangedDry || activeRangedLow)) {
    push({ type: 'shopPurchase', category: 'ammo', itemId: 'ammoRefill' });
  }

  if (view.hp / view.maxHp < cfg.healBelowHpFraction) {
    push({ type: 'shopPurchase', category: 'health', itemId: 'healthPack' });
  }

  // First ranged weapon we can afford, in a fixed order — but only while a slot is
  // actually free. Buying into a full inventory silently fails (#195), and the bot
  // re-issued the same impossible purchase every PREP tick: measured six
  // `weapon:sniper` attempts in one prep phase, each one eating a slot of the
  // per-tick shop budget that ammo needed.
  const hasFreeSlot = view.slots.some((s) => s === null);
  const missing = WEAPON_PRIORITY.filter((w) => !view.ownedWeapons.includes(w));
  const nextWeapon = missing[0];
  if (hasFreeSlot && nextWeapon !== undefined) {
    push({ type: 'shopPurchase', category: 'weapon', itemId: nextWeapon });
  }

  // Then sink leftover money into damage, the upgrade that always applies.
  push({ type: 'shopUpgrade', weaponType: view.weaponType, stat: 'damage' });

  return actions;
}

/**
 * Where the bot wants to stand this tick, in world coordinates.
 * Null means "hold position" — the current spot is already the right one.
 */
export function decideDestination(view: BotView, cfg: BotConfig): { x: number; y: number } | null {
  const nearest = view.zombies[0];
  const target = pickTarget(view);
  if (!nearest || !target) return null;

  if (view.isMelee) {
    // Melee must close the gap. Kiting with a knife means never landing a hit
    // and the wave simply never ends.
    return target.dist > view.range * 0.6 ? { x: target.x, y: target.y } : null;
  }

  if (view.pressure) {
    // Stalled — close the distance instead of holding position.
    return target.dist > view.range * 0.4 ? { x: target.x, y: target.y } : null;
  }

  // Retreat keys off whatever is CLOSEST, not the target: backing away from a boss
  // while an add is already in contact range is how a measurement becomes a death.
  if (nearest.dist < cfg.kiteDistance) {
    // Retreat: a point one kite-distance further along the threat axis. Handing
    // the navigator a *point* rather than a direction lets it route the retreat
    // around a wall instead of backing into one.
    const ax = view.x - nearest.x;
    const ay = view.y - nearest.y;
    const len = Math.hypot(ax, ay);
    if (len < 1e-6) return null;
    return {
      x: view.x + (ax / len) * cfg.kiteDistance,
      y: view.y + (ay / len) * cfg.kiteDistance,
    };
  }

  if (target.dist > view.range * 0.9) {
    // Out of weapon range — advance so the wave can actually be cleared.
    return { x: target.x, y: target.y };
  }

  return null;
}

/** Decide this tick's input. Pure — same view and steer always yield the same message. */
export function decideInput(
  view: BotView,
  cfg: BotConfig,
  seq: number,
  steer: SteerFn,
): InputMessage {
  const target = pickTarget(view);
  const fireTarget = pickFireTarget(view);

  // Aim at whatever is actually being shot at; fall back to the strategic target
  // while closing on it, so the angle stays stable instead of snapping to zero.
  const aim = fireTarget ?? target;
  const mouseAngle = aim ? Math.atan2(aim.y - view.y, aim.x - view.x) : 0;

  const destination = decideDestination(view, cfg);
  const dir = destination
    ? steer(view.x, view.y, destination.x, destination.y, view.stuckMs)
    : null;
  const keys = dir ? directionKeys(dir.dx, dir.dy) : [];

  const actions: PlayerAction[] = [];
  const magEmpty = !view.isMelee && view.ammoInMag <= 0;
  if (magEmpty && !view.isReloading && view.reserveAmmo > 0) {
    actions.push({ type: 'reload' });
  }

  // Weapon switching, all three directions.
  //
  // Blade against plate: `shielded` absorbs 75 % of ranged damage inside a 120°
  // frontal arc, and the arc is measured against the zombie's facing — which is
  // the direction it walks, i.e. straight at the shooter. Every shot the bot fires
  // therefore lands in the arc, while melee bypasses the plate entirely. That is
  // the designed counter (knife 90 dps, katana 112 dps, both unreduced), and
  // without it the instrument reports "unkillable" for something the game does let
  // you kill: two shielded zombies held a wave for the full 300 s watchdog while
  // the bot fed them magazines at quarter damage (#614).
  //
  // Down: an empty gun deals no damage, so fall back — to another loaded gun if
  // there is one, to the knife otherwise. Without this the bot stands there
  // holding an empty gun and the wave never ends.
  //
  // Up: the melee fallback used to be a ONE-WAY door. `outOfAmmo` was gated on
  // `!isMelee`, so once the knife was active nothing could ever switch back, and
  // the rest of the run was a knife run at 48 px reach even after the shop had
  // refilled every magazine. Reach beats melee whenever no plate is near.
  const meleeSlot = findOtherSlot(view, (s) => s.isMelee);
  const gun = bestGunSlot(view);
  const gunWorthIt = gun.slot >= 0 && gun.ammo >= MIN_SWITCHBACK_AMMO;
  // A boss outranks the plate counter: bosses carry no frontal plate, and dropping
  // to 48 px of reach mid-boss-fight would measure the blade instead of the boss.
  const bossAlive = view.zombies.some((z) => z.isBoss);
  const plateNearby =
    !bossAlive && view.zombies.some((z) => z.frontShield && z.dist <= MELEE_COUNTER_RANGE);

  if (plateNearby && !view.isMelee && meleeSlot >= 0) {
    actions.push({ type: 'weaponSwitch', slot: meleeSlot });
  } else if (view.isMelee && !plateNearby) {
    if (gunWorthIt) actions.push({ type: 'weaponSwitch', slot: gun.slot });
  } else if (!view.isMelee && view.ammoInMag <= 0 && view.reserveAmmo <= 0) {
    const fallback = gunWorthIt ? gun.slot : meleeSlot;
    if (fallback >= 0) actions.push({ type: 'weaponSwitch', slot: fallback });
  }

  const canFire = view.isMelee || (view.ammoInMag > 0 && !view.isReloading);

  // Semi-automatic weapons (pistol, shotgun, sniper…) fire on the press edge the
  // server derives from mouseDown. Holding the button down therefore produces
  // exactly ONE shot for the whole wave — release every other tick so the bot
  // keeps pulling the trigger.
  const holdTrigger = view.automatic || seq % 2 === 0;

  return {
    seq,
    keys,
    mouseAngle,
    mouseDown: fireTarget !== undefined && canFire && holdTrigger,
    actions,
  };
}
