import { gameConfig } from '@shared/config';
import { TICK_DURATION } from '@shared/constants';
import { BuffsStore } from '@shared/game/components/buffs';
import { CurrencyStore } from '@shared/game/components/currency';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import { findPath } from '@shared/game/pathfinding/astar';
import { buyAmmoRefill, buyGrenades, buyWeapon, upgradeWeapon } from '@shared/game/shop/shop-actions';
import { generateMap } from '@shared/map/map-generator';

import { ServerGameInstance } from '../../src/server/game/server-game-instance';

import { BotNavigator } from './bot-navigator';
import { decideInput, decideShopping } from './bot-policy';
import type { BotView, SimOptions, SimResult, WaveMetrics } from './sim-types';
import { DEFAULT_BOT_CONFIG } from './sim-types';

/**
 * Headless balance simulation.
 *
 * Drives the real `ServerGameInstance` — the same ECS, systems and configs the
 * game ships — with a scripted bot instead of a socket. `tickOnce()` advances by a
 * fixed `TICK_DURATION`, never wall-clock, so a run is deterministic and executes
 * as fast as the CPU allows.
 *
 * The point is a Before/After number for balance changes, not a verdict on
 * whether the game is "fun".
 */

/**
 * `SIM_TRACE=1` logs the surviving zombies once a wave has thinned out.
 *
 * Every stalled wave so far had a different cause — no pathfinding, a body
 * clipping its lane, a boss ratcheted off the map — and each one was found by
 * looking at *where the last zombie actually was*. Keeping that switch around
 * beats rewriting a throwaway probe every time.
 */
const TRACE = process.env['SIM_TRACE'] === '1';
/** Only interesting once the wave is nearly over. */
const TRACE_MAX_ZOMBIES = 3;
/** Roughly every 5s of game time. */
const TRACE_EVERY_TICKS = 300;

/** Server caps shop actions per tick; stay under it. */
const MAX_SHOP_ACTIONS_PER_TICK = 4;

/**
 * What a jumped-in bot is holding (`jumpToWave`).
 *
 * A wave jump without equipment measures a scenario no player ever reaches, so the
 * kit is part of the affordance rather than an afterthought. It is bought through
 * the real shop functions on purpose: the resulting stats are then exactly what a
 * player could own at that wave, computed by the same code, instead of hand-written
 * component values that drift the moment weapon config changes.
 *
 * The numbers are a documented convention, not a measurement — change them and the
 * boss-fight ceilings have to be re-measured, because they describe a fight against
 * *this* loadout.
 */
const JUMP_KIT = {
  /**
   * Tried in order. The shop gates weapons by wave on its own, so a jump to wave 5
   * simply cannot buy what a wave-5 player could not buy either — no extra rule
   * needed here, and `jumpAndEquip` reports back what actually went through.
   */
  weapons: ['pistol', 'shotgun', 'mg', 'sniper'],
  /**
   * Upgrade levels per weapon and stat: one per five waves, capped at the shop's five.
   *
   * A single fixed number cannot be right for both ends — it would be far more than a
   * wave-5 player owns and far less than a wave-25 player would have bought.
   */
  upgradesPerWaves: 5,
  maxUpgrades: 5,
  /**
   * All three shop stats, not just damage. A wave-25 player who only ever bought
   * damage is not the player the ceilings should describe, and under-equipping the
   * bot inflates every boss number.
   */
  upgradeStats: ['damage', 'fireRate', 'magazineSize'],
  /** Granted before shopping, then reset — the kit must not also hand out a wallet. */
  budget: 1_000_000,
  /** Currency the bot actually starts the jumped-in wave with. */
  startingCurrency: 500,
} as const;

/**
 * Jump to `wave` and equip the bot as if it had played its way there.
 *
 * Order matters: weapons first (they claim the four slots), then the upgrades, and
 * the ammo refill LAST — `upgradeWeapon` recomputes a weapon's stats from the base
 * config, so a refill before it would be undone again.
 */
function jumpAndEquip(instance: ServerGameInstance, entity: number, wave: number): string[] {
  const currency = CurrencyStore.get(entity);
  if (currency) currency.amount = JUMP_KIT.budget;

  const granted: string[] = [];
  for (const weaponType of JUMP_KIT.weapons) {
    if (buyWeapon(instance.world, entity, weaponType, wave, 1)) granted.push(weaponType);
  }

  const upgrades = Math.min(
    JUMP_KIT.maxUpgrades,
    Math.max(1, Math.floor(wave / JUMP_KIT.upgradesPerWaves)),
  );
  // Upgrade every ranged weapon the bot OWNS, not just the ones bought above. The
  // bot starts with a pistol, so `buyWeapon('pistol')` fails as already-owned — and
  // upgrading only the new purchases left the starting weapon at base damage for the
  // whole measurement.
  const owned = WeaponInventoryStore.get(entity)?.slots ?? [];
  let appliedUpgrades = 0;
  const upgraded: string[] = [];
  for (const slot of owned) {
    if (slot === null || slot.isMelee) continue;
    upgraded.push(slot.weaponType);
    for (const stat of JUMP_KIT.upgradeStats) {
      for (let i = 0; i < upgrades; i++) {
        if (upgradeWeapon(instance.world, entity, slot.weaponType, stat, wave)) appliedUpgrades++;
      }
    }
  }
  buyGrenades(instance.world, entity, wave);
  buyAmmoRefill(instance.world, entity, wave);

  if (currency) currency.amount = JUMP_KIT.startingCurrency;
  instance.jumpToWave(wave);

  // The kit is what the measurement is *of* — a silent kit makes the number
  // uninterpretable, and a weapon the shop refused would otherwise go unnoticed.
  // eslint-disable-next-line no-console -- part of the measurement record
  console.log(
    `[sim:kit] W${String(wave)} — bought ${granted.join(',') || 'none'} · ` +
      `holding ${upgraded.join(',') || 'none'} · ` +
      `${String(upgrades)} level(s) of ${JUMP_KIT.upgradeStats.join('/')} each ` +
      `(${String(appliedUpgrades)} upgrades applied) · currency ${String(JUMP_KIT.startingCurrency)}`,
  );
  return granted;
}

/** Default watchdog: 300s of game time per wave. */
const DEFAULT_MAX_TICKS_PER_WAVE = Math.ceil((300 * 1000) / TICK_DURATION);
/** How often to pull a snapshot for wave state (every 6 ticks = 10 Hz). */
const SNAPSHOT_EVERY = 6;
/** How often to test whether the boss is routable (~2 Hz) — findPath is not free. */
const BOSS_REACH_SAMPLE_TICKS = 30;

const PLAYER_ID = 'bot-0';

function buildBotView(entity: number, waveNumber: number, prep: boolean, pressure: boolean, stuckMs: number): BotView | null {
  const t = TransformStore.get(entity);
  const h = HealthStore.get(entity);
  if (!t || !h) return null;
  const w = WeaponStore.get(entity);
  const inv = WeaponInventoryStore.get(entity);

  const zombies: BotView['zombies'] = [];
  for (const [zEntity, tag] of ZombieTagStore.entries()) {
    const zt = TransformStore.get(zEntity);
    if (!zt) continue;
    zombies.push({
      x: zt.x, y: zt.y,
      dist: Math.hypot(zt.x - t.x, zt.y - t.y),
      isBoss: tag.isBoss,
      frontShield: tag.frontalDamageReduction !== undefined,
    });
  }
  zombies.sort((a, b) => a.dist - b.dist);

  return {
    playerEntity: entity,
    x: t.x, y: t.y,
    hp: h.current, maxHp: h.max,
    currency: CurrencyStore.get(entity)?.amount ?? 0,
    weaponType: w?.weaponType ?? 'knife',
    ammoInMag: w?.ammoInMag ?? 0,
    reserveAmmo: w?.reserveAmmo ?? 0,
    maxReserveAmmo: w?.maxReserveAmmo ?? 0,
    magazineSize: w?.magazineSize ?? 1,
    isReloading: (w?.reloadTimer ?? 0) > 0,
    range: w?.isMelee === true ? (w.meleeRange || 48) : (w?.range ?? 400),
    isMelee: w?.isMelee ?? false,
    automatic: w?.automatic ?? false,
    zombies,
    pressure,
    stuckMs,
    wavePrep: prep,
    waveNumber,
    ownedWeapons: (inv?.slots ?? [])
      .filter((slot) => slot !== null)
      .map((slot) => slot.weaponType),
    slots: (inv?.slots ?? []).map((slot, i) =>
      slot === null
        ? null
        : {
            weaponType: slot.weaponType,
            // The inventory entry for the *held* weapon lags reality: live ammo
            // lives in `WeaponStore` until a switch writes it back to the slot.
            // Measured mid-wave: the active shotgun slot still claimed 30 rounds
            // while the weapon itself was down to 3. The bot read the stale 30,
            // switched off the knife, fired three shells, switched back — and
            // spent the watchdog flipping weapons instead of closing (#614).
            ammo:
              i === (inv?.activeSlot ?? 0)
                ? (w?.ammoInMag ?? 0) + (w?.reserveAmmo ?? 0)
                : slot.ammoInMag + slot.reserveAmmo,
            isMelee: slot.isMelee,
          },
    ),
    activeSlot: inv?.activeSlot ?? 0,
  };
}

/**
 * Dump what was still alive when the watchdog cut a wave short.
 *
 * Unconditional on purpose: a timeout means the run is broken, and the previous
 * failure mode was a bare `expected undefined to be defined` three waves later —
 * the abort itself left no trace at all. `SIM_TRACE` only fires below
 * `TRACE_MAX_ZOMBIES`, so a wave stalling with 40 zombies alive printed nothing.
 */
function reportTimeout(
  instance: ServerGameInstance,
  view: BotView,
  wave: number,
  s: { wave: { zombiesTotal: number; zombiesRemaining: number } },
  purchases: readonly string[],
): void {
  const byType = new Map<string, { n: number; hp: number; shielded: number }>();
  const perZombie: string[] = [];
  let reachable = 0;
  let inWall = 0;
  const bot = instance.navGrid.worldToTile(view.x, view.y);

  for (const [entity, tag] of ZombieTagStore.entries()) {
    const key = tag.isBoss ? `${tag.zombieType} (boss)` : tag.zombieType;
    const slot = byType.get(key) ?? { n: 0, hp: 0, shielded: 0 };
    slot.n++;
    slot.hp += HealthStore.get(entity)?.current ?? 0;
    if (tag.frontalDamageReduction !== undefined) slot.shielded++;
    byType.set(key, slot);

    const zt = TransformStore.get(entity);
    if (!zt) continue;
    const tile = instance.navGrid.worldToTile(zt.x, zt.y);
    const solid = instance.tileMap.isSolid(tile.x, tile.y);
    const routed = !solid && findPath(instance.navGrid, bot.x, bot.y, tile.x, tile.y, 8000).found;
    if (solid) inWall++;
    else if (routed) reachable++;
    perZombie.push(
      `    ${tag.zombieType}${tag.isBoss ? '(boss)' : ''} @(${zt.x.toFixed(0)},${zt.y.toFixed(0)}) ` +
        `tile(${String(tile.x)},${String(tile.y)}) hp=${String(Math.round(HealthStore.get(entity)?.current ?? 0))} ` +
        `dist=${Math.hypot(zt.x - view.x, zt.y - view.y).toFixed(0)} ` +
        `inWall=${String(solid)} routable=${String(routed)} ` +
        `budgeted=${String(tag.countsTowardWave !== false)}`,
    );
  }

  const inventory = view.slots
    .map((s, i) => (s === null ? null : `${i === view.activeSlot ? '*' : ''}${s.weaponType}:${String(s.ammo)}`))
    .filter((s): s is string => s !== null)
    .join(' ');

  const breakdown = [...byType.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([type, v]) =>
      `${type}×${String(v.n)}(hp ${String(Math.round(v.hp))}${v.shielded > 0 ? `, ${String(v.shielded)} frontshield` : ''})`,
    )
    .join(' · ');

  // eslint-disable-next-line no-console -- a watchdog abort must never be silent
  console.log(
    `[sim:timeout] W${String(wave)} — budget ${String(s.wave.zombiesTotal)}, ` +
      `remaining ${String(s.wave.zombiesRemaining)}, alive ${String(ZombieTagStore.size)} ` +
      `(reachable ${String(reachable)}, inWall ${String(inWall)})\n` +
      `              alive by type: ${breakdown || '—'}\n` +
      `              bot hp=${String(Math.round(view.hp))} weapon=${view.weaponType} ` +
      `mag=${String(view.ammoInMag)} reserve=${String(view.reserveAmmo)} currency=${String(view.currency)}\n` +
      `              inventory (slot:ammo, * = active): ${inventory || '—'}\n` +
      `              purchases this wave: ${purchases.length > 0 ? purchases.join(', ') : '—'}\n` +
      perZombie.join('\n'),
  );
}

/** Dump where the last few zombies are, and whether the bot can reach them. */
function traceStragglers(
  instance: ServerGameInstance,
  view: BotView,
  wave: number,
  tick: number,
  stuckMs: number,
  keys: string[],
): void {
  const bot = instance.navGrid.worldToTile(view.x, view.y);
  const lines = view.zombies.map((z) => {
    const zt = instance.navGrid.worldToTile(z.x, z.y);
    const reachable = findPath(instance.navGrid, bot.x, bot.y, zt.x, zt.y, 8000).found;
    const inWall = instance.tileMap.isSolid(zt.x, zt.y);
    return `    zombie @(${z.x.toFixed(0)},${z.y.toFixed(0)}) tile(${String(zt.x)},${String(zt.y)}) dist=${z.dist.toFixed(0)} reachable=${String(reachable)} inWall=${String(inWall)} boss=${String(z.isBoss)}`;
  });
  // Walkability around the bot, from both sources. They are built from the same
  // tiles but maintained separately, so a desync shows up as "A* routes through
  // a tile the player physically cannot enter".
  const neighbourhood: string[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    let row = '     ';
    for (let dx = -2; dx <= 2; dx++) {
      const tx = bot.x + dx;
      const ty = bot.y + dy;
      const nav = instance.navGrid.isWalkable(tx, ty) ? 'o' : 'X';
      const map = instance.tileMap.isSolid(tx, ty) ? 'X' : 'o';
      row += `${nav}${map} `;
    }
    neighbourhood.push(row);
  }

  const tag = PlayerTagStore.get(view.playerEntity);
  const buffs = BuffsStore.get(view.playerEntity);
  const speedInfo =
    `baseSpeed=${String(tag?.speed ?? -1)} ` +
    `buffMult=${String(buffs?.speedMultiplier ?? 1)} buffTimer=${String(buffs?.speedTimerMs ?? 0)}`;

  // Every player entity the world actually knows about. If the harness is
  // holding a stale id, it has been steering an orphaned component all along.
  const players: string[] = [];
  for (const [pe] of PlayerTagStore.entries()) {
    const pt = TransformStore.get(pe);
    const ph = HealthStore.get(pe);
    players.push(
      `e${String(pe)}@(${pt?.x.toFixed(0) ?? '?'},${pt?.y.toFixed(0) ?? '?'}) hp=${String(ph?.current ?? '?')}`,
    );
  }
  const stunned = view.zombies.length > 0
    ? [...ZombieTagStore.entries()].filter(([, z]) => z.stunTimer > 0).length
    : 0;

  // eslint-disable-next-line no-console -- SIM_TRACE is an explicit debug switch
  console.log(
    `[trace] W${String(wave)} t=${String(tick)} bot@(${view.x.toFixed(0)},${view.y.toFixed(0)}) ` +
      `tile(${String(bot.x)},${String(bot.y)}) ${speedInfo} ` +
      `weapon=${view.weaponType} mag=${String(view.ammoInMag)} reserve=${String(view.reserveAmmo)} ` +
      `range=${String(view.range)} stuck=${String(Math.round(stuckMs))} keys=${keys.join('') || '-'}\n` +
      `    harness entity=${String(view.playerEntity)} | world players: ${players.join(', ')} | stunnedZombies=${String(stunned)}\n${lines.join('\n')}\n` +
      `    nav/map walkability (dx -2..+2, dy -1..+1):\n${neighbourhood.join('\n')}`,
  );
}

/**
 * Component stores are module-level singletons — wipe them between runs.
 *
 * All of them, via the registry: entity ids are recycled, so a store that gets
 * missed hands stale components to a fresh entity and two runs of the same seed
 * stop matching.
 */
function clearStores(): void {
  resetAllComponentStores();
}

export function runSimulation(opts: SimOptions): SimResult {
  const cfg = DEFAULT_BOT_CONFIG;
  const maxTicksPerWave = opts.maxTicksPerWave ?? DEFAULT_MAX_TICKS_PER_WAVE;

  clearStores();

  const mapData = generateMap(opts.seed);
  // Seed gameplay too, not just the map — spawn draws, wave modifiers, loot
  // rolls and weapon spread all used bare Math.random(), which made two runs of
  // the same seed diverge and any before/after comparison meaningless.
  const instance = new ServerGameInstance(mapData, opts.difficulty, opts.seed);
  const entity = instance.addPlayer(PLAYER_ID, 'Bot');
  // Same nav grid the zombies path on, so bot reachability matches theirs — and
  // the real collision radius, because a tile-wide body cannot walk every route
  // a point-sized A* is happy to return.
  const navigator = new BotNavigator(instance.navGrid, gameConfig.player.size);

  if (opts.godMode === true) {
    const h = HealthStore.get(entity);
    if (h) h.invulnerable = true;
  }

  if (opts.jumpToWave !== undefined) jumpAndEquip(instance, entity, opts.jumpToWave);

  const waves: WaveMetrics[] = [];
  let seq = 0;
  let totalTicks = 0;
  let diedAtWave: number | null = null;

  let snap = instance.getSnapshot();
  let currentWave = snap.wave.waveNumber;

  // Per-wave accumulators
  let waveStartTick = 0;
  let hpStart = HealthStore.get(entity)?.current ?? 0;
  let currencyStart = CurrencyStore.get(entity)?.amount ?? 0;
  let earned = 0;
  let spent = 0;
  let purchases: string[] = [];
  let bossSeenTick: number | null = null;
  let bossFightTicks = 0;
  let bossReachable: boolean | undefined;
  /** Whether a boss is alive right now — read at wave end to decide `bossKilled`. */
  let bossAliveNow = false;
  let prevCurrency = currencyStart;
  let lastKillTick = 0;
  let stuckMs = 0;
  let lastX = 0;
  let lastY = 0;
  let prevZombieCount = 0;
  /** After this long without a kill the bot pushes instead of kiting. */
  const PRESSURE_TICKS = Math.ceil(6000 / TICK_DURATION);

  /**
   * Wave counts must come from the last snapshot that still belonged to the
   * finished wave. Reading the post-transition snapshot reports the *next*
   * wave's totals, which showed up as every completed wave claiming 0 kills.
   */
  const finishWave = (wave: number, s: typeof snap, timedOut: boolean): void => {
    const h = HealthStore.get(entity);
    const c = CurrencyStore.get(entity);
    const ticks = totalTicks - waveStartTick;
    waves.push({
      waveNumber: wave,
      plannedZombies: s.wave.zombiesTotal,
      killed: Math.max(0, s.wave.zombiesTotal - s.wave.zombiesRemaining),
      durationTicks: ticks,
      durationSec: Math.round((ticks * TICK_DURATION) / 100) / 10,
      hpStart,
      hpEnd: h?.current ?? 0,
      damageTaken: Math.max(0, hpStart - (h?.current ?? 0)),
      currencyStart,
      currencyEnd: c?.amount ?? 0,
      earned,
      spent,
      purchases,
      isBossWave: s.wave.isBossWave,
      bossType: s.wave.bossType,
      modifier: s.wave.modifier,
      bossFightTicks,
      bossKilled: bossSeenTick !== null && !bossAliveNow,
      ...(bossReachable !== undefined ? { bossReachable } : {}),
      timedOut,
    });
    // reset accumulators
    waveStartTick = totalTicks;
    hpStart = h?.current ?? 0;
    currencyStart = c?.amount ?? 0;
    prevCurrency = currencyStart;
    lastKillTick = totalTicks;
    earned = 0; spent = 0; purchases = []; bossFightTicks = 0; bossSeenTick = null;
    bossReachable = undefined;
  };

  while (currentWave <= opts.endWave) {
    const prep = snap.wave.waveState === 'PREP';
    const pressure = totalTicks - lastKillTick > PRESSURE_TICKS;
    const view = buildBotView(entity, currentWave, prep, pressure, stuckMs);
    if (!view) break;

    if (view.hp <= 0) { diedAtWave = currentWave; break; }

    const input = decideInput(view, cfg, seq++, (fx, fy, tx, ty, stuck) =>
      navigator.steer(fx, fy, tx, ty, stuck),
    );

    if (prep) {
      // Shop, then signal ready (wave 2+ blocks on it forever otherwise).
      const shopping = decideShopping(view, cfg, MAX_SHOP_ACTIONS_PER_TICK - 1);
      for (const a of shopping) {
        input.actions.push(a);
        if (a.type === 'shopPurchase') purchases.push(`${a.category}:${a.itemId}`);
        else if (a.type === 'shopUpgrade') purchases.push(`upgrade:${a.weaponType}:${a.stat}`);
      }
      input.actions.push({ type: 'ready' });
    }

    if (
      TRACE &&
      totalTicks % TRACE_EVERY_TICKS === 0 &&
      view.zombies.length > 0 &&
      view.zombies.length <= TRACE_MAX_ZOMBIES
    ) {
      traceStragglers(instance, view, currentWave, totalTicks, stuckMs, input.keys);
    }

    instance.applyInput(PLAYER_ID, input);
    instance.tickOnce();
    totalTicks++;

    // Track currency deltas to split "earned" from "spent".
    const nowCurrency = CurrencyStore.get(entity)?.amount ?? 0;
    const delta = nowCurrency - prevCurrency;
    if (delta > 0) earned += delta; else spent += -delta;
    prevCurrency = nowCurrency;

    // Stuck detection: wanted to move but barely did.
    const pos = TransformStore.get(entity);
    if (pos) {
      const moved = Math.hypot(pos.x - lastX, pos.y - lastY);
      stuckMs = input.keys.length > 0 && moved < 0.5 ? stuckMs + TICK_DURATION : 0;
      lastX = pos.x; lastY = pos.y;
    }

    // Kill tracking feeds the pressure heuristic.
    const zombieCount = ZombieTagStore.size;
    if (zombieCount < prevZombieCount) lastKillTick = totalTicks;
    prevZombieCount = zombieCount;

    // Boss fight timing
    bossAliveNow = false;
    let bossEntity: EntityId | null = null;
    for (const [entityId, tag] of ZombieTagStore.entries()) {
      if (tag.isBoss) { bossAliveNow = true; bossEntity = entityId; break; }
    }
    if (bossAliveNow) {
      bossSeenTick ??= totalTicks;
      bossFightTicks = totalTicks - bossSeenTick;
      // Sample reachability rather than testing it every tick — findPath over a
      // whole map is not free, and one success is all the canary needs.
      if (bossReachable !== true && totalTicks % BOSS_REACH_SAMPLE_TICKS === 0 && bossEntity !== null) {
        const bt = TransformStore.get(bossEntity);
        const bot = instance.navGrid.worldToTile(view.x, view.y);
        if (bt) {
          const tile = instance.navGrid.worldToTile(bt.x, bt.y);
          bossReachable =
            !instance.tileMap.isSolid(tile.x, tile.y) &&
            findPath(instance.navGrid, bot.x, bot.y, tile.x, tile.y, 8000).found;
        }
      }
    }

    if (totalTicks % SNAPSHOT_EVERY === 0) {
      const next = instance.getSnapshot();
      if (next.wave.waveNumber !== currentWave) {
        // `snap` still holds the finished wave's counts; `next` already has the
        // new wave's.
        finishWave(currentWave, snap, false);
        snap = next;
        currentWave = next.wave.waveNumber;
        continue;
      }
      snap = next;
    }

    if (totalTicks - waveStartTick > maxTicksPerWave) {
      snap = instance.getSnapshot();
      reportTimeout(instance, view, currentWave, snap, purchases);
      finishWave(currentWave, snap, true);
      break;
    }
  }

  const endWeapon = WeaponStore.get(entity);
  const finalWeapon = endWeapon?.weaponType ?? 'none';
  const finalAmmo = (endWeapon?.ammoInMag ?? 0) + (endWeapon?.reserveAmmo ?? 0);

  instance.destroy();
  clearStores();

  return { options: opts, waves, diedAtWave, totalTicks, finalWeapon, finalAmmo };
}
