import { describe, expect, it } from 'vitest';

import { decideDestination, decideInput, decideShopping } from './bot-policy';
import type { BotView } from './sim-types';
import { DEFAULT_BOT_CONFIG } from './sim-types';

/**
 * The bot policy is the measuring instrument for the whole balance curve, so a
 * bug in here silently rewrites every number the sim reports. It had no tests at
 * all until #614, where three of them showed up at once in one watchdog abort:
 * wave 19 on extreme ended with the knife active, all four slots at 0 ammo and
 * 31 714 unspent currency, after six failed attempts to buy a fifth weapon.
 */

/** Slot with ammo, as the bot sees it. */
const gun = (weaponType: string, ammo: number): NonNullable<BotView['slots'][number]> => ({
  weaponType,
  ammo,
  isMelee: false,
});
const knife = (): NonNullable<BotView['slots'][number]> => ({
  weaponType: 'knife',
  ammo: 0,
  isMelee: true,
});

function makeView(overrides: Partial<BotView> = {}): BotView {
  return {
    playerEntity: 1,
    x: 100,
    y: 100,
    hp: 100,
    maxHp: 100,
    currency: 5000,
    weaponType: 'mg',
    ammoInMag: 30,
    reserveAmmo: 200,
    maxReserveAmmo: 250,
    magazineSize: 30,
    isReloading: false,
    range: 400,
    isMelee: false,
    automatic: true,
    zombies: [{ x: 200, y: 100, dist: 100, isBoss: false, frontShield: false }],
    pressure: false,
    stuckMs: 0,
    wavePrep: true,
    waveNumber: 19,
    ownedWeapons: ['knife', 'pistol', 'shotgun', 'mg'],
    slots: [knife(), gun('pistol', 0), gun('shotgun', 0), gun('mg', 0)],
    activeSlot: 0,
    ...overrides,
  };
}

/** The bot never actually moves in these tests — geometry is the navigator's job. */
const noSteer = (): null => null;

function ammoPurchases(actions: ReturnType<typeof decideShopping>): number {
  return actions.filter((a) => a.type === 'shopPurchase' && a.category === 'ammo').length;
}
function weaponPurchases(actions: ReturnType<typeof decideShopping>): string[] {
  return actions
    .filter((a): a is Extract<typeof a, { type: 'shopPurchase' }> => a.type === 'shopPurchase')
    .filter((a) => a.category === 'weapon')
    .map((a) => a.itemId);
}
function switchTargets(msg: ReturnType<typeof decideInput>): number[] {
  return msg.actions
    .filter((a): a is Extract<typeof a, { type: 'weaponSwitch' }> => a.type === 'weaponSwitch')
    .map((a) => a.slot);
}

describe('decideShopping — ammo', () => {
  it('buys ammo while the knife is active and the guns are dry (#614)', () => {
    // The exact state the wave-19 abort was captured in: melee fallback active,
    // every ranged slot empty. Gating the branch on `!isMelee` made this
    // unreachable, so the bot knifed on with a full wallet.
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      ammoInMag: 0,
      reserveAmmo: 0,
      magazineSize: 1,
      range: 48,
      activeSlot: 0,
      currency: 31_714,
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(1);
  });

  it('still buys ammo for a low-but-not-empty active gun', () => {
    const view = makeView({
      activeSlot: 3,
      reserveAmmo: 30, // < magazineSize (30) * refillAmmoBelowMags (4)
      slots: [knife(), gun('pistol', 40), gun('shotgun', 20), gun('mg', 60)],
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(1);
  });

  it('does not buy ammo when every gun is well stocked', () => {
    const view = makeView({
      activeSlot: 3,
      reserveAmmo: 250,
      slots: [knife(), gun('pistol', 120), gun('shotgun', 80), gun('mg', 250)],
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(0);
  });

  it('stops buying once the reserve is as full as the weapon can physically hold (#624)', () => {
    // Five magazine upgrades take the mg's magazine from 50 to 137, but NOT its
    // reserve cap, which stays at 250. A refill therefore tops the reserve out at
    // 250 - 137 = 113 rounds, while "four magazines" asks for 548 — so the
    // condition could never be satisfied and the bot re-bought a refill that could
    // not add a single round, on every PREP tick. Measured at wave 25: six
    // `ammo:ammoRefill` in one prep phase.
    const view = makeView({
      weaponType: 'mg',
      activeSlot: 3,
      magazineSize: 137,
      ammoInMag: 137,
      reserveAmmo: 113,
      maxReserveAmmo: 250,
      slots: [knife(), gun('pistol', 102), gun('shotgun', 36), gun('mg', 250)],
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(0);
  });

  it('still buys when a refill would actually add rounds to that same weapon', () => {
    // Same upgraded mg, reserve half gone — the cap is not the reason to hold back.
    const view = makeView({
      weaponType: 'mg',
      activeSlot: 3,
      magazineSize: 137,
      ammoInMag: 137,
      reserveAmmo: 60,
      maxReserveAmmo: 250,
      slots: [knife(), gun('pistol', 102), gun('shotgun', 36), gun('mg', 197)],
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(1);
  });

  it('does not buy ammo when the bot owns no ranged weapon at all', () => {
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      ammoInMag: 0,
      reserveAmmo: 0,
      ownedWeapons: ['knife'],
      slots: [knife(), null, null, null],
      activeSlot: 0,
    });
    expect(ammoPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 3))).toBe(0);
  });
});

describe('decideShopping — weapons', () => {
  it('does not attempt a fifth weapon when all four slots are occupied (#195)', () => {
    // `sniper` is missing from a full inventory, so the old code re-issued the
    // purchase every PREP tick. It always failed and crowded ammo out of the
    // per-tick shop budget.
    const view = makeView({
      ownedWeapons: ['knife', 'pistol', 'shotgun', 'mg'],
      slots: [knife(), gun('pistol', 40), gun('shotgun', 20), gun('mg', 60)],
    });
    expect(weaponPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 4))).toEqual([]);
  });

  it('buys the next missing weapon while a slot is still free', () => {
    const view = makeView({
      ownedWeapons: ['knife', 'pistol'],
      slots: [knife(), gun('pistol', 40), null, null],
    });
    expect(weaponPurchases(decideShopping(view, DEFAULT_BOT_CONFIG, 4))).toEqual(['shotgun']);
  });
});

describe('target selection — the boss outranks proximity (#614)', () => {
  /** Nearest-first, as the harness sorts it: an add in front, the boss further out. */
  const addThenBoss = (bossDist: number, addDist: number): BotView['zombies'] => [
    { x: 100, y: 100 + addDist, dist: addDist, isBoss: false, frontShield: false },
    { x: 100 + bossDist, y: 100, dist: bossDist, isBoss: true, frontShield: false },
  ];

  it('aims at the boss even when an add is closer', () => {
    const msg = decideInput(makeView({ zombies: addThenBoss(300, 100) }), DEFAULT_BOT_CONFIG, 0, noSteer);
    // Boss lies straight along +x from the player at (100,100) → angle 0.
    expect(msg.mouseAngle).toBeCloseTo(0, 5);
  });

  it('advances toward the boss, not the add, when out of range', () => {
    const view = makeView({ range: 400, zombies: addThenBoss(500, 200) });
    expect(decideDestination(view, DEFAULT_BOT_CONFIG)).toEqual({ x: 600, y: 100 });
  });

  it('still retreats from whatever is closest rather than from the boss', () => {
    // Add inside kite distance, boss far away: self-preservation keys off the add.
    const view = makeView({ range: 400, zombies: addThenBoss(500, 100) });
    const dest = decideDestination(view, DEFAULT_BOT_CONFIG);
    // Away from the add means away from +y, i.e. upward.
    expect(dest).not.toBeNull();
    expect(dest && dest.y).toBeLessThan(100);
  });

  it('does not draw the blade for a plated add while a boss is alive', () => {
    // Boss fights are measured at weapon range; 48 px of reach would measure the knife.
    const view = makeView({
      activeSlot: 3,
      zombies: [
        { x: 100, y: 200, dist: 100, isBoss: false, frontShield: true },
        { x: 400, y: 100, dist: 300, isBoss: true, frontShield: false },
      ],
      slots: [knife(), gun('pistol', 90), gun('shotgun', 20), gun('mg', 250)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([]);
  });

  it('draws the blade for the same plated add once the boss is gone', () => {
    const view = makeView({
      activeSlot: 3,
      zombies: [{ x: 100, y: 200, dist: 100, isBoss: false, frontShield: true }],
      slots: [knife(), gun('pistol', 90), gun('shotgun', 20), gun('mg', 250)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([0]);
  });
});

describe('firing — the trigger keys off what is in range, not off the boss (#624)', () => {
  /**
   * The stall this describes, measured on seed 4242 wave 25 before the fix
   * (temporary per-tick probe over the whole wave, `npm run test:sim`):
   *
   * | measurement                                        | W5    | W10   | W25        |
   * |----------------------------------------------------|-------|-------|------------|
   * | ticks the trigger was held                         | 47 %  | 44 %  | **2,5 %**  |
   * | ticks retreating                                   | 28 %  | 62 %  | **98,8 %** |
   * | ticks silent *with a zombie inside weapon range*   | —     | —     | **24 536** |
   *
   * Mechanism: `pickTarget` prefers the boss so that `bossFightTicks` measures the
   * boss and not its adds (#614) — but the trigger read the *same* target. With the
   * hivemind 554 px out (mg reaches 400) and an add in contact at 3 px, the bot
   * retreated from the add, aimed at the boss and fired at neither, for the full
   * 417 s watchdog. Nothing died after tick ~1000; the empty mg reserve the issue
   * opened on was a consequence of the 17 seconds it *did* shoot, not the cause.
   */
  const addThenBoss = (bossDist: number, addDist: number): BotView['zombies'] => [
    { x: 100, y: 100 + addDist, dist: addDist, isBoss: false, frontShield: false },
    { x: 100 + bossDist, y: 100, dist: bossDist, isBoss: true, frontShield: false },
  ];

  it('fires at an add in range while the boss is out of range', () => {
    const view = makeView({ range: 400, zombies: addThenBoss(554, 3) });
    expect(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer).mouseDown).toBe(true);
  });

  it('aims at that add rather than at the unreachable boss', () => {
    const view = makeView({ range: 400, zombies: addThenBoss(554, 3) });
    // The add sits straight along +y from the player at (100,100) → angle π/2.
    expect(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer).mouseAngle).toBeCloseTo(Math.PI / 2, 5);
  });

  it('still prefers the boss once the boss itself is in range', () => {
    // The #614 behaviour must survive: a boss in range outranks a closer add.
    const view = makeView({ range: 400, zombies: addThenBoss(300, 100) });
    const msg = decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer);
    expect(msg.mouseAngle).toBeCloseTo(0, 5);
    expect(msg.mouseDown).toBe(true);
  });

  it('holds fire when nothing at all is in range, still facing the boss', () => {
    const view = makeView({ range: 400, zombies: addThenBoss(600, 500) });
    const msg = decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer);
    expect(msg.mouseDown).toBe(false);
    expect(msg.mouseAngle).toBeCloseTo(0, 5);
  });
});

describe('decideInput — weapon switching', () => {
  it('switches from the knife back to a reloaded gun (#614)', () => {
    // The melee fallback must not be a one-way door: after the shop refills, 48 px
    // of reach is strictly worse than a loaded gun.
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      ammoInMag: 0,
      reserveAmmo: 0,
      magazineSize: 1,
      range: 48,
      activeSlot: 0,
      slots: [knife(), gun('pistol', 0), gun('shotgun', 0), gun('mg', 150)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([3]);
  });

  it('stays on the knife while no gun has ammo', () => {
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      ammoInMag: 0,
      reserveAmmo: 0,
      magazineSize: 1,
      range: 48,
      activeSlot: 0,
      slots: [knife(), gun('pistol', 0), gun('shotgun', 0), gun('mg', 0)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([]);
  });

  it('prefers a loaded gun over the knife when the active gun runs dry', () => {
    const view = makeView({
      weaponType: 'mg',
      activeSlot: 3,
      ammoInMag: 0,
      reserveAmmo: 0,
      slots: [knife(), gun('pistol', 0), gun('shotgun', 24), gun('mg', 0)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([2]);
  });

  it('falls back to the knife when the active gun is dry and no gun has ammo', () => {
    const view = makeView({
      weaponType: 'mg',
      activeSlot: 3,
      ammoInMag: 0,
      reserveAmmo: 0,
      slots: [knife(), gun('pistol', 0), gun('shotgun', 0), gun('mg', 0)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([0]);
  });

  it('draws the blade against a shielded zombie (#614)', () => {
    // Melee is the designed counter — the frontal plate eats 75 % of ranged damage
    // and the bot always shoots straight into the arc.
    const view = makeView({
      activeSlot: 3,
      zombies: [{ x: 250, y: 100, dist: 150, isBoss: false, frontShield: true }],
      slots: [knife(), gun('pistol', 90), gun('shotgun', 20), gun('mg', 250)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([0]);
  });

  it('keeps the blade out while the plate is still closing, without swapping back', () => {
    // Anti-thrash: a mixed crowd must not make the bot swap weapon every tick just
    // because the nearest target alternates.
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      range: 48,
      activeSlot: 0,
      zombies: [
        { x: 140, y: 100, dist: 40, isBoss: false, frontShield: false },
        { x: 400, y: 100, dist: 300, isBoss: false, frontShield: true },
      ],
      slots: [knife(), gun('pistol', 90), gun('shotgun', 20), gun('mg', 250)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([]);
  });

  it('goes back to the gun once no plate is within melee-counter range', () => {
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      range: 48,
      activeSlot: 0,
      zombies: [{ x: 900, y: 100, dist: 800, isBoss: false, frontShield: true }],
      slots: [knife(), gun('pistol', 90), gun('shotgun', 20), gun('mg', 250)],
    });
    // The fullest gun, not merely the first one with rounds in it.
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([3]);
  });

  it('stays on the blade rather than switching to a nearly empty gun (#614)', () => {
    // Three shells is not worth a switch: fire them, run dry, switch back — the bot
    // flip-flops for the whole watchdog and never closes on the stragglers.
    const view = makeView({
      weaponType: 'knife',
      isMelee: true,
      range: 48,
      activeSlot: 0,
      zombies: [{ x: 500, y: 100, dist: 400, isBoss: false, frontShield: false }],
      slots: [knife(), gun('pistol', 0), gun('shotgun', 3), gun('mg', 0)],
    });
    expect(switchTargets(decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer))).toEqual([]);
  });

  it('does not switch while the active gun can still fire', () => {
    const msg = decideInput(makeView({ activeSlot: 3 }), DEFAULT_BOT_CONFIG, 0, noSteer);
    expect(switchTargets(msg)).toEqual([]);
  });

  it('reloads instead of switching while the reserve still holds rounds', () => {
    const view = makeView({
      activeSlot: 3,
      ammoInMag: 0,
      reserveAmmo: 90,
      slots: [knife(), gun('pistol', 0), gun('shotgun', 0), gun('mg', 90)],
    });
    const msg = decideInput(view, DEFAULT_BOT_CONFIG, 0, noSteer);
    expect(msg.actions.some((a) => a.type === 'reload')).toBe(true);
    expect(switchTargets(msg)).toEqual([]);
  });
});
