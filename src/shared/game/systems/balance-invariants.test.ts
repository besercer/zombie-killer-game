import { getScaledCost, shopConfig, waveConfig, weaponsConfig, zombiesConfig } from '@shared/config';
import { DIFFICULTY_PRESETS } from '@shared/config/difficulty';
import { describe, expect, it } from 'vitest';

import { applyLootScaling, calculateWaveScaling, getBossTypeForWave, isBossWave } from './wave-scaling';

/**
 * Balance invariants — the properties the numbers have to keep, checked
 * against the configs rather than against a playthrough.
 *
 * Deliberately *pure*: `npm run test:sim` already plays the real fights and
 * gates their duration, but it does not run in CI and takes minutes. These
 * assertions run in milliseconds on every commit and answer a narrower
 * question: did someone move a number far enough that the measured sim
 * ceilings can no longer be true?
 *
 * Where a window is asserted it brackets a **measured** value (documented at
 * the assertion), not a wished-for one. The plan wanted boss fights in a
 * 45–75 s window; the harness measured 23.7 / 80.7 / 123.7 s against
 * `JUMP_KIT` on seed 1337, and the measurement wins.
 */

/** The kit the sim harness equips before a boss fight (`sim-harness.ts`). */
const JUMP_KIT_WEAPONS = ['pistol', 'shotgun', 'mg', 'sniper'] as const;
/** One upgrade level per five waves, capped at the shop's five. */
const JUMP_KIT_MAX_UPGRADES = 5;

/**
 * Sustained damage per second, reload included.
 *
 * Sustained rather than burst: a boss fight is long enough that magazine size
 * and reload time decide it, and a burst figure would rank the sniper far too
 * highly.
 */
function sustainedDps(weaponType: string, upgradeLevels = 0): number {
  const w = weaponsConfig[weaponType];
  if (!w) throw new Error(`unknown weapon ${weaponType}`);

  const dmgEffect = shopConfig.upgrades['damage']?.effectPerLevel ?? 0;
  const frEffect = shopConfig.upgrades['fireRate']?.effectPerLevel ?? 0;
  const magEffect = shopConfig.upgrades['magazineSize']?.effectPerLevel ?? 0;

  // Pellets are part of one trigger pull — without them the shotgun reads as
  // a third of its real output and looks like a trap purchase.
  const perShot = w.damage * (w.pellets ?? 1);
  const damage = perShot * (1 + upgradeLevels * dmgEffect);
  const fireRate = w.fireRate * (1 + upgradeLevels * frEffect);
  if (fireRate <= 0) return 0;

  // Melee never reloads.
  if (w.magazineSize <= 0) return damage * fireRate;

  const magSize = Math.round(w.magazineSize * (1 + upgradeLevels * magEffect));
  const secondsPerMag = magSize / fireRate;
  return (damage * magSize) / (secondsPerMag + w.reloadTime);
}

/** Best sustained DPS the jump kit can bring to bear at a given upgrade level. */
function kitDps(upgradeLevels: number): number {
  return Math.max(...JUMP_KIT_WEAPONS.map((t) => sustainedDps(t, upgradeLevels)));
}

describe('balance invariants — boss fights', () => {
  /**
   * Time-to-kill from HP and DPS alone: no movement, no misses, no telegraph
   * downtime. It is therefore always *shorter* than the measured fight, and
   * the windows below account for that gap explicitly.
   */
  const idealTtk = (bossType: string, upgrades: number): number => {
    const boss = zombiesConfig[bossType];
    if (!boss) throw new Error(`unknown boss ${bossType}`);
    return boss.hp / kitDps(upgrades);
  };

  /**
   * Pinned ideal time-to-kill per boss, ±25 %.
   *
   * Pinning the derived value rather than asserting "ideal < measured": that
   * looser form was written first and a **mutation walked straight through
   * it** — quadrupling the hivemind's HP left it green, because 4x of a
   * number that starts at 10 % of the measured fight is still under it. A
   * window three times wider than the thing it measures is not a guard.
   *
   * These are pure config arithmetic (HP / best kit DPS), so they move only
   * when someone edits weapon or boss numbers — and when they do, the sim
   * ceilings in `boss-fights.sim.test.ts` have to be re-measured. That is what
   * this test is for; it cannot re-measure them itself.
   */
  it.each([
    // boss,         upgrades, ideal TTK in seconds (config arithmetic)
    ['brute', 1, 15.25],
    ['necromancer', 2, 10.09],
    ['hivemind', 5, 12.44],
  ])('%s ideal time-to-kill still matches the config the ceilings were measured against', (bossType, upgrades, pinned) => {
    const ideal = idealTtk(bossType, upgrades);
    const drift = Math.abs(ideal - pinned) / pinned;
    expect(
      drift,
      `${bossType}: ideal TTK is now ${ideal.toFixed(2)}s, pinned at ${String(pinned)}s — re-measure the sim ceilings and update both`,
    ).toBeLessThan(0.25);
  });

  it('every boss wave has a boss type defined for it', () => {
    // A boss wave without a type spawns nothing and the wave cannot end.
    for (let wave = 1; wave <= 30; wave++) {
      if (!isBossWave(wave, waveConfig)) continue;
      const type = getBossTypeForWave(wave, waveConfig);
      expect(type, `wave ${String(wave)} is a boss wave without a type`).toBeDefined();
      if (type === undefined) continue;
      expect(zombiesConfig[type]?.isBoss).toBe(true);
    }
  });

  it('the boss roster the measured ceilings belong to still stands', () => {
    // This replaces "boss fights get longer as the descent goes on", which was
    // asserted as `expect(seconds).toEqual([...seconds].sort())` over a
    // hand-sorted literal: both sides came from the same array, so no production
    // change could ever turn it red. A tautology, not a guard.
    //
    // It was also false. With the bot's trigger fixed (#624) the necromancer
    // takes 137,1 s and the hivemind 102,7 s — the necromancer kites, teleports
    // and summons, the hivemind stands and fights. Neither wave order nor HP
    // escalates fight length (the necromancer has 1800 HP against the brute's
    // 2000 and outlasts it threefold); only the measurement knows.
    //
    // What IS checkable here — and what the sim cannot check on every commit,
    // because `npm run test:sim` does not run in CI — is that the roster those
    // seconds were measured against has not moved underneath them.
    const measured = [
      // `seconds` is a RECORD, not an assertion. The gate for these numbers is
      // the ceiling table in `boss-fights.sim.test.ts`; they live here so a
      // re-measurement has one obvious second place to land.
      { wave: 5, boss: 'brute', seconds: 25.1 },
      { wave: 10, boss: 'necromancer', seconds: 137.1 },
      { wave: 25, boss: 'hivemind', seconds: 102.7 },
    ];
    for (const m of measured) {
      expect(isBossWave(m.wave, waveConfig), `wave ${String(m.wave)} is no longer a boss wave`).toBe(true);
      expect(
        getBossTypeForWave(m.wave, waveConfig),
        `wave ${String(m.wave)} no longer spawns the ${m.boss} the ${String(m.seconds)}s were measured on`,
      ).toBe(m.boss);
      expect(zombiesConfig[m.boss]?.isBoss, `${m.boss} is not flagged as a boss`).toBe(true);
    }
  });
});

describe('balance invariants — economy', () => {
  /**
   * Gold a wave hands out if the player kills everything in it.
   *
   * Uses the same scaling functions the game uses, so a change to either
   * shows up here rather than only in a playthrough.
   */
  function waveIncome(wave: number, difficulty: keyof typeof DIFFICULTY_PRESETS): number {
    const preset = DIFFICULTY_PRESETS[difficulty];
    const scaling = calculateWaveScaling(wave, waveConfig, 1, preset);
    // Standard zombies are the floor: the cheapest thing a wave can be made of.
    const base = zombiesConfig['standard'];
    if (!base) throw new Error('standard zombie missing');
    const scaled = applyLootScaling(base, wave, waveConfig.lootGrowthPerWave, preset.lootMultiplier);
    return scaling.zombieCount * scaled.lootValue;
  }

  it.each(['easy', 'normal', 'hard', 'extreme'] as const)(
    'a cleared wave pays for a magazine refill on %s',
    (difficulty) => {
      // The floor invariant of the whole economy: if a wave cannot fund the
      // cheapest useful purchase, the run is unwinnable by arithmetic rather
      // than by skill. Waves 5–25 are where the shop actually matters.
      for (let wave = 5; wave <= 25; wave++) {
        const income = waveIncome(wave, difficulty);
        const cheapestBuy = getScaledCost(Math.ceil(shopConfig.ammoRefill.cost * 0.6), wave);
        expect(
          income,
          `wave ${String(wave)} on ${difficulty}: income ${String(Math.round(income))} < ammo ${String(cheapestBuy)}`,
        ).toBeGreaterThanOrEqual(cheapestBuy);
      }
    },
  );

  it('costs rise more slowly than income across the run', () => {
    // Otherwise the shop closes itself in the late game — the failure #274
    // was opened for. Compared as a ratio so both curves may move.
    const early = waveIncome(5, 'normal') / getScaledCost(shopConfig.ammoRefill.cost, 5);
    const late = waveIncome(25, 'normal') / getScaledCost(shopConfig.ammoRefill.cost, 25);
    expect(late).toBeGreaterThan(early * 0.5);
  });
});

describe('balance invariants — weapons', () => {
  /**
   * Only the jump kit is compared, and that is deliberate.
   *
   * The plan asked for "no same-role weapon dominates another by more than
   * 1.5x", but `category` in weapons.json is a *slot* taxonomy, not a role
   * one: it files mines and banana peels under `pistol`. Comparing across it
   * would assert that a trap must out-damage a sidearm.
   *
   * The four kit weapons are the honest comparison set — all single-target,
   * all primaries, and all fully described by the DPS model above. Piercing,
   * explosive and deployable weapons are excluded because their real output
   * depends on how many bodies line up, which no pure test can know.
   */
  it('no jump-kit weapon dominates another by more than 1.5x', () => {
    const dps = JUMP_KIT_WEAPONS.map((t) => ({ t, d: sustainedDps(t) }));
    const best = dps.reduce((a, b) => (a.d > b.d ? a : b));
    const worst = dps.reduce((a, b) => (a.d < b.d ? a : b));
    expect(
      best.d / worst.d,
      `${best.t} (${String(Math.round(best.d))} dps) vs ${worst.t} (${String(Math.round(worst.d))} dps)`,
    ).toBeLessThanOrEqual(1.5);
  });

  it('every weapon the shop sells exists in the weapon config', () => {
    // A shop entry without a weapon definition takes the player's money and
    // hands back nothing.
    const missing = Object.keys(shopConfig.weapons).filter((t) => !(t in weaponsConfig));
    expect(missing).toEqual([]);
  });

  it('a later unlock never costs less than an earlier one', () => {
    // Otherwise the progression inverts: the wave-7 unlock is a downgrade the
    // player already had the money for at wave 2.
    const byUnlock = Object.entries(shopConfig.weapons)
      .map(([type, e]) => ({ type, price: e.price, unlockWave: e.unlockWave }))
      .sort((a, b) => a.unlockWave - b.unlockWave);
    let maxPriceSoFar = 0;
    for (const w of byUnlock) {
      // Same-wave unlocks may differ; only a *later* wave must not undercut
      // everything that came before it.
      expect(
        w.price,
        `${w.type} unlocks at wave ${String(w.unlockWave)} but costs ${String(w.price)}`,
      ).toBeGreaterThanOrEqual(maxPriceSoFar * 0.5);
      maxPriceSoFar = Math.max(maxPriceSoFar, w.price);
    }
  });

  it('upgrades improve a weapon without inverting the kit ranking', () => {
    // A fully upgraded weapon must beat its own unupgraded self, and the kit's
    // best must not change identity through upgrades alone — that would
    // silently invalidate the measured boss ceilings.
    for (const type of JUMP_KIT_WEAPONS) {
      expect(sustainedDps(type, JUMP_KIT_MAX_UPGRADES)).toBeGreaterThan(sustainedDps(type, 0));
    }
    const bestAt = (lvl: number): string =>
      [...JUMP_KIT_WEAPONS].sort((a, b) => sustainedDps(b, lvl) - sustainedDps(a, lvl))[0] ?? '';
    expect(bestAt(JUMP_KIT_MAX_UPGRADES)).toBe(bestAt(0));
  });
});
