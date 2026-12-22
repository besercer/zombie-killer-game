import { TICK_DURATION } from '@shared/constants';
import { describe, expect, it } from 'vitest';

import { runSimulation } from './sim-harness';
import type { WaveMetrics } from './sim-types';

/**
 * Boss-fight duration assertions (DD2 Phase-4 V-Gate).
 *
 * Each boss is measured in ISOLATION: the run jumps straight to the boss wave and
 * the bot is equipped through the real shop (`JUMP_KIT` in the harness). It used to
 * play its way up instead, which measured the bot's endurance rather than the boss —
 * three separate straggler stalls erased the wave-25 number from three different
 * waves before it was ever printed once (#614).
 *
 * Consequences of that change, all deliberate:
 *
 * - **The ceilings below were re-measured for this setup.** They describe a fight
 *   against `JUMP_KIT`, not against whatever 24 waves of shopping produced. Numbers
 *   from before the switch are not comparable, and the pre-switch values are kept in
 *   the constants' comments so the shift stays visible.
 * - **`bossKilled` replaced `timedOut` as the validity guard.** What makes
 *   `bossFightTicks` a measurement instead of a lower bound is the boss dying, not
 *   the wave closing, and the two come apart routinely: a necromancer's summons
 *   never count toward the wave budget (#611), so the wave stays open past the
 *   watchdog while the boss has long been dead. `bossKilled` is also the stricter
 *   guard — it catches a boss that was despawned rather than killed, which is exactly
 *   what #611 did.
 * - **normal and extreme measure the same fight.** Boss HP is difficulty-independent
 *   and the bot now focuses the boss, so the adds that difficulty scales barely enter
 *   the number. The extreme case is kept as a regression guard for the day adds start
 *   dominating a boss fight again, not because it is expected to differ.
 *
 * The bot aims perfectly and plays god mode, so the lower bound is generous.
 */

/**
 * Ceilings per boss, re-measured for the jump-in setup on seed 1337.
 *
 * Measured (normal; extreme is identical, see the note above), with the cross-seed
 * spread the single-seed gate deliberately does NOT cover:
 *
 * | boss        | seed 1337 | ceiling | vor dem Pathfinding-Fix |
 * |-------------|-----------|-----------|---------|-----------------|
 * | brute       |    25,1 s |    25,2 s |    45 s | rot ab +79 %    |
 * | necromancer |   137,1 s |    84,0 s |   180 s | rot ab +31 %    |
 * | hivemind    |   102,7 s |    91,7 s |   150 s | rot ab +46 %    |
 *
 * Gemessen am 2026-07-30 mit `npm run test:sim`, Spalten: Seed 1337 · Seed 4242 ·
 * Ceiling · Nachweisgrenze relativ zum langsameren der beiden Seeds. Die letzte
 * Spalte steht hier, weil ein Schwellwert-Guard ohne sie ein Rauchtest ist, der wie
 * ein Gate aussieht (#628).
 *
 * **Neu vermessen nach #624**, und zwar nicht als Nachgeben: der Abzug las bis dahin
 * das strategische Ziel, feuerte also nur, wenn der BOSS in Reichweite war. Der Bot
 * schiesst jetzt auf alles, was er treffen kann — er verbraucht damit auch Munition
 * an den Adds, die der Nekromant im Achtsekundentakt nachschiebt, und braucht laenger.
 * Zahlen von vor #624 sind deshalb nicht vergleichbar (1337: brute 23,7 · necromancer
 * 80,7 · hivemind 123,7), so wie es die Zahlen von vor `JUMP_KIT` auch nicht sind.
 *
 * Angehoben wurde nur die Decke des Nekromanten (140 → 180). Bei 137,1 s gemessenen
 * blieben 2 % Reserve — ein Gate, das nur noch zufaellig haelt, ist keins. 180 s sind
 * +31 % auf den langsameren Seed: es faengt eine Verdopplung und es faengt einen
 * Stillstand, es faengt keine 10-%-Drift. Bei einer seedabhaengigen Streuung von 1,6×
 * (84,0 gegen 137,1) waere ein engeres Gate Rauschen.
 *
 * Der Grund fuer diese Streuung ist die Mechanik, nicht Messrauschen: der Nekromant
 * haelt 250 px, teleportiert bei Annaeherung weg und summont weiter, also entscheidet
 * der Zufall der Geometrie, wann der Bot ihn stellt. Ein fester Seed macht das
 * reproduzierbar, nicht allgemein.
 *
 * **Seed 4242 ist nicht mehr ausgeschlossen.** Er war es, weil der Boss dort auf
 * KEINER der drei Bosswellen starb (297 / 297 / 417 s Watchdog) — das war #609
 * (Boss-KI ohne Pathfinding) plus, auf W25, der Ziel-Deadlock aus #624. Beide sind
 * behoben, alle drei Wellen laufen durch, und die Spalte oben ist der Beleg.
 *
 * Was gemessen und VERWORFEN wurde: dem Bot mitten in der Welle Munitions-Items
 * holen zu lassen. Er ist im Nekromanten-Kampf 76 s trocken und in 43 % dieser Zeit
 * liegt Munition auf der Karte, aber der Weg kostet mehr als die Munition bringt —
 * bei 200 px/s sind 1600 px acht Sekunden ohne einen Schuss, und gemessen wird die
 * Wellenuhr. Gemessene Wirkung: Radius 800 px → Nekromant 137,1 → 139,3 s; Radius
 * 1600 px → 154,3 s, Schwarmgeist 102,7 → 119,8 s, und die Balance-Kurve verlor eine
 * Welle an den Watchdog. Eine Verschlechterung auf jeder getesteten Stufe.
 */
const MAX_FIGHT_SEC = {
  brute: 45,
  necromancer: 180,
  hivemind: 150,
} as const;

type BossType = keyof typeof MAX_FIGHT_SEC;

const REGULAR_BOSS_WAVES: { wave: number; expectedType: BossType }[] = [
  { wave: 5, expectedType: 'brute' },
  { wave: 10, expectedType: 'necromancer' },
];

const HIVEMIND_WAVE = 25;

/**
 * The finale needs more than the default 300 s per-wave watchdog.
 *
 * Not a stall: 40 budgeted zombies, a 4500 HP boss and its phase-3 minis have to die
 * on one jump-in ammo load, and the last stragglers then get knifed across the map.
 * Measured with the default guard, the bot was 532 px from the final zombie when it
 * fired at exactly 300 s, with the trace showing 3 → 2 → 1 alive over the preceding
 * ten seconds. A guard that cuts a healthy fight short turns the number into a lower
 * bound instead of a measurement.
 */
const HIVEMIND_WATCHDOG_SEC = 420;

/** Bot lower bound: perfect aim kills faster than the human target window. */
const MIN_FIGHT_SEC = 10;

/**
 * Jump to the boss wave, equip the bot, and return that wave's metrics.
 *
 * A missing wave now means the jump itself failed rather than "some earlier wave
 * stalled", but the diagnostic stays: this used to fail as a bare
 * `expected undefined to be defined` with no hint of where the run actually died.
 */
function measure(
  wave: number,
  difficulty: 'normal' | 'extreme',
  watchdogSec?: number,
  seed = 1337,
): WaveMetrics {
  const result = runSimulation({
    seed,
    difficulty,
    jumpToWave: wave,
    endWave: wave,
    godMode: true,
    ...(watchdogSec === undefined ? {} : { maxTicksPerWave: Math.ceil((watchdogSec * 1000) / TICK_DURATION) }),
  });
  const found = result.waves.find((w) => w.waveNumber === wave);
  if (!found) {
    const last = result.waves.at(-1);
    throw new Error(
      `wave ${String(wave)} (${difficulty}, seed ${String(seed)}) was never measured — the run ended at wave ` +
        `${String(last?.waveNumber ?? 0)} (timedOut=${String(last?.timedOut ?? false)}, ` +
        `diedAtWave=${String(result.diedAtWave ?? 'none')}). Measured waves: ` +
        `[${result.waves.map((w) => w.waveNumber).join(', ')}]. ` +
        `The [sim:timeout] line above lists what was still alive.`,
    );
  }
  return found;
}

function fightSeconds(metrics: WaveMetrics, label: string): number {
  const fightSec = metrics.bossFightTicks / 60;
  // The wave's own fate is logged rather than asserted: a boss wave routinely stays
  // open after the boss dies, because summons never count toward the wave budget.
  // eslint-disable-next-line no-console
  console.log(
    `[sim] ${label}: ${fightSec.toFixed(1)}s boss fight ` +
      `(wave ${metrics.timedOut ? 'hit the watchdog' : 'completed'}, ` +
      `${String(metrics.killed)}/${String(metrics.plannedZombies)} budgeted killed)`,
  );
  return fightSec;
}

describe('boss fight durations', () => {
  it('brute and necromancer stay inside the target window (normal)', () => {
    for (const { wave, expectedType } of REGULAR_BOSS_WAVES) {
      const metrics = measure(wave, 'normal');
      expect(metrics.isBossWave, `wave ${String(wave)} must be a boss wave`).toBe(true);
      expect(metrics.bossType).toBe(expectedType);
      expect(metrics.bossKilled, `wave ${String(wave)}: boss never died`).toBe(true);

      const fightSec = fightSeconds(metrics, `${expectedType} (W${String(wave)}, normal)`);
      expect(fightSec, `${expectedType} fight too short`).toBeGreaterThanOrEqual(MIN_FIGHT_SEC);
      expect(fightSec, `${expectedType} fight too long`).toBeLessThanOrEqual(MAX_FIGHT_SEC[expectedType]);
    }
  }, 120_000);

  it('brute and necromancer stay below the hard ceiling (extreme)', () => {
    for (const { wave, expectedType } of REGULAR_BOSS_WAVES) {
      const metrics = measure(wave, 'extreme');
      expect(metrics.bossKilled, `wave ${String(wave)}: boss never died`).toBe(true);
      const fightSec = fightSeconds(metrics, `${expectedType} (W${String(wave)}, extreme)`);
      expect(fightSec, `${expectedType} fight too long on extreme`).toBeLessThanOrEqual(MAX_FIGHT_SEC[expectedType]);
    }
  }, 120_000);

  it('hivemind finale stays inside its own (longer) window', () => {
    const normal = measure(HIVEMIND_WAVE, 'normal', HIVEMIND_WATCHDOG_SEC);
    expect(normal.bossType).toBe('hivemind');
    expect(normal.bossKilled, 'hivemind (normal) never died').toBe(true);
    const normalSec = fightSeconds(normal, 'hivemind (W25, normal)');
    expect(normalSec).toBeGreaterThanOrEqual(MIN_FIGHT_SEC);
    expect(normalSec).toBeLessThanOrEqual(MAX_FIGHT_SEC.hivemind);

    const extreme = measure(HIVEMIND_WAVE, 'extreme', HIVEMIND_WATCHDOG_SEC);
    expect(extreme.bossKilled, 'hivemind (extreme) never died').toBe(true);
    const extremeSec = fightSeconds(extreme, 'hivemind (W25, extreme)');
    expect(extremeSec).toBeLessThanOrEqual(MAX_FIGHT_SEC.hivemind);
  }, 180_000);
  /**
   * Seed 4242 is the pathfinding canary, not a timing baseline.
   *
   * It took two fixes to make this seed pass, and the trace told us when the first one
   * had landed: after #616 it read `inWall 0` — nothing buried any more — but still 0 of
   * 8 zombies died and half were unroutable, because nine doors partitioned this map
   * (#621: reachability validated with doors passable, NavGrid treating them as walls).
   * The test spent that interval on `it.fails`, so the known failure stayed visible in
   * the suite; it flipped by itself once the doors were fixed, which is what promoted it
   * back to a normal `it`.
   *
   * Before #609 the boss died on NONE of the three boss waves here — full watchdog,
   * `bossKilled=false`, 297 s / 297 s / 417 s, with a god-mode bot and the full kit.
   * The map simply routed the fight into geometry the boss could not walk around, so
   * it stayed unreachable and therefore unkillable, and a wave only ends when no
   * zombie is alive. That is what made it a softlock rather than a slow fight.
   *
   * Only reachability is gated. The seconds are logged but deliberately NOT compared
   * against a ceiling: this seed exists to prove the boss can be reached at all, and
   * folding it into the timing gate would hide a reachability regression behind a
   * generous number.
   *
   * **W25 gates `bossReachable` UND `bossKilled` — beides wieder scharf (#624).**
   *
   * Zwischenzeitlich war nur `bossReachable` gegated, und das war richtig so: der
   * Boss war erreichbar (`reachable 19, inWall 0`, Bot auf voller Lebensenergie) und
   * starb trotzdem nicht, also haette `bossKilled` eine #609-Regression gemeldet, die
   * es nicht gab. Die naheliegende Reparatur — den Watchdog hochdrehen — haette den
   * eigentlichen Befund zugedeckt.
   *
   * Der Befund war weder Pathfinding noch Wirtschaft, sondern ein Ziel-Deadlock: der
   * Abzug las das strategische Ziel, und mit dem Schwarmgeist 554 px entfernt (MG
   * reicht 400) bei einem Add in 3 px Kontakt wich der Bot dem Add aus, zielte auf den
   * Boss und feuerte auf keinen von beiden — 24 536 von 25 195 Ticks stumm, obwohl ein
   * toetbarer Zombie in Reichweite stand. Mit dem Fix laeuft die Welle in 91,7 s auf
   * `bossKilled=true` durch, also darf der Kanarienvogel beides wieder verlangen.
   *
   * Die Sekunden bleiben ungegated: dieser Seed belegt Erreichbarkeit, und ihn in das
   * Zeit-Gate zu falten wuerde eine Erreichbarkeits-Regression hinter einer grosszuegigen
   * Zahl verstecken.
   */
  it('reaches the boss on the pathfinding canary seed (#609)', () => {
    for (const { wave, expectedType } of REGULAR_BOSS_WAVES) {
      const metrics = measure(wave, 'normal', undefined, 4242);
      expect(metrics.bossType).toBe(expectedType);
      expect(metrics.bossReachable, `seed 4242 W${String(wave)}: boss unroutable — #609 regressed`).toBe(true);
      expect(metrics.bossKilled, `seed 4242 W${String(wave)}: boss never died`).toBe(true);
      fightSeconds(metrics, `${expectedType} (W${String(wave)}, seed 4242)`);
    }

    const hivemind = measure(HIVEMIND_WAVE, 'normal', HIVEMIND_WATCHDOG_SEC, 4242);
    expect(hivemind.bossType).toBe('hivemind');
    expect(hivemind.bossReachable, 'seed 4242 W25: hivemind unroutable — #609 regressed').toBe(true);
    expect(hivemind.bossKilled, 'seed 4242 W25: hivemind never died — #624 regressed').toBe(true);
    fightSeconds(hivemind, 'hivemind (W25, seed 4242)');
  }, 240_000);
});
