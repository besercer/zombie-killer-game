import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { describe, expect, it } from 'vitest';

import { runSimulation } from './sim-harness';
import { renderReport, toJson } from './sim-report';
import type { SimResult } from './sim-types';

/**
 * Balance baseline run. Slow by design — excluded from `npm test`, run via
 * `npm run test:sim`.
 *
 * God mode is on: the goal is to measure the *curve* (wave length, income,
 * incoming damage) across many waves. Without it the run just ends when the bot
 * dies, and there is nothing to compare a balance change against.
 */

/**
 * Report output goes to a gitignored scratch path (#605). The pre-DD2 baseline
 * in `docs/performance/sim-baseline-pre-dd2.*` is the committed *reference* to
 * compare against — a sim run must never overwrite it, or the Before/After
 * comparison silently compares a run against itself.
 */
const OUT_MD = 'docs/performance/reports/sim-latest.md';
const OUT_JSON = 'docs/performance/reports/sim-latest.json';

/** Small default matrix; the full sweep is opt-in via SIM_FULL=1. */
const FULL = process.env['SIM_FULL'] === '1';
const SEEDS = FULL ? [1337, 4242, 9001] : [1337];
const DIFFICULTIES = FULL ? (['normal', 'hard', 'extreme'] as const) : (['normal'] as const);
const END_WAVE = FULL ? 30 : 12;

describe('balance baseline simulation', () => {
  it(
    `plays waves 1-${String(END_WAVE)} and writes a baseline report`,
    () => {
      const results: SimResult[] = [];

      for (const difficulty of DIFFICULTIES) {
        for (const seed of SEEDS) {
          results.push(
            runSimulation({
              seed,
              difficulty,
              endWave: END_WAVE,
              godMode: true,
            }),
          );
        }
      }

      const md = renderReport(results, 'Sim-Baseline vor Dark Descent II');
      mkdirSync(dirname(OUT_MD), { recursive: true });
      writeFileSync(OUT_MD, md, 'utf8');
      writeFileSync(OUT_JSON, toJson(results), 'utf8');

      // The run has to actually produce waves — an empty report would silently
      // "pass" and make the baseline worthless.
      for (const r of results) {
        expect(r.waves.length).toBeGreaterThan(0);
      }
      expect(results[0]?.waves[0]?.waveNumber).toBe(1);

      // Surface how much of the run is real data vs. watchdog aborts. This must
      // never be silent: a report full of aborted waves looks like a fast, healthy
      // curve if you only read the duration column.
      const all = results.flatMap((r) => r.waves);
      const aborted = all.filter((w) => w.timedOut).length;
      // eslint-disable-next-line no-console -- the ratio is the point of the run
      console.log(`[sim] ${String(all.length - aborted)}/${String(all.length)} Wellen sauber beendet, ${String(aborted)} per Watchdog abgebrochen`);
    },
    FULL ? 30 * 60_000 : 10 * 60_000,
  );

  it('is deterministic — the same seed yields the same wave lengths', () => {
    const opts = {
      seed: 555,
      difficulty: 'normal' as const,
      endWave: 3,
      godMode: true,
    };
    const a = runSimulation(opts);
    const b = runSimulation(opts);

    expect(a.waves.map((w) => w.durationTicks)).toEqual(b.waves.map((w) => w.durationTicks));
    expect(a.waves.map((w) => w.plannedZombies)).toEqual(b.waves.map((w) => w.plannedZombies));
  }, 5 * 60_000);
});
