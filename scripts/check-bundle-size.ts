/**
 * Checks that JS bundle sizes stay within budget after a production build.
 *
 * Three budgets, because they answer different questions:
 *
 * - **Per chunk** — keeps a single chunk from becoming a god-bundle.
 * - **INITIAL per page** — what the browser must download before the page is
 *   interactive: the entry script plus every `modulepreload` Vite emits for it
 *   (i.e. the static import graph). This is the number a player feels, and the
 *   one that must ratchet downwards.
 * - **TOTAL** — every emitted chunk, lazy ones included. A guard against the
 *   app growing without bound, *not* a load-time metric.
 *
 * The distinction matters: code-splitting moves bytes from INITIAL into lazy
 * chunks and leaves TOTAL almost exactly where it was (measured: making both
 * locales lazy cut 53 kB off every page's initial load and changed TOTAL by
 * 0 kB). Judging a split by TOTAL therefore reports "no improvement" for the
 * single most effective thing you can do — which is how #599 came to be
 * written as "reduce the total via dynamic imports", something imports cannot
 * do. Reduce TOTAL by deleting code or dependencies; reduce INITIAL by
 * deferring it.
 *
 * Usage: npm run build && npx tsx scripts/check-bundle-size.ts
 */
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const DIST_DIR = resolve(import.meta.dirname ?? __dirname, '..', 'dist', 'client');
const ASSETS_DIR = resolve(DIST_DIR, 'assets');

/** Budget per chunk pattern (raw bytes, NOT gzipped — easier to measure without zlib). */
const BUDGETS: Array<{ pattern: RegExp; maxKB: number; label: string }> = [
  // 450 -> 530 in Sprint 70 (see TOTAL_JS_BUDGET_KB note + #599)
  { pattern: /^game-.*\.js$/, maxKB: 530, label: 'game' },
  { pattern: /^pixi-.*\.js$/, maxKB: 550, label: 'pixi' },
  { pattern: /^socket-io-.*\.js$/, maxKB: 60, label: 'socket-io' },
  { pattern: /^landing-.*\.js$/, maxKB: 40, label: 'landing' },
];

/**
 * Initial-load budget per HTML entry (raw bytes): entry script + every chunk
 * Vite marks `modulepreload` for it.
 *
 * Measured 2026-07-30 (`npm run build && npm run check:bundle`):
 *   before #599   game 1169 kB · landing 70 kB
 *   after  #599   game 1116 kB · landing 18 kB   (locales lazy, preload helper split)
 *   after  #622   game 1052 kB · landing 18 kB   (zod out of the client)
 *
 * What is left on the game page is pixi (501 kB) and the game code itself
 * (500 kB). The next lever would be deferring the menu-only overlays
 * (leaderboard, campaign, profile, feedback, achievements) — worth ~35 kB, and
 * the reason it was not done here is that several are read synchronously from
 * ESC handlers, so it needs nullable holders rather than a mechanical swap.
 *
 * **Nachweisgrenze (Stand 2026-07-30, `npm run check:bundle`): rot ab +2,8 %.**
 * `index.html` steht bei 1070 von 1100 kB, also 30 kB Luft — weniger als ein
 * mittelgrosses Feature. Das ist absichtlich streng (Ladezeit ist das, was der
 * Spieler merkt), heisst aber auch: dieses Gate schlaegt beim naechsten Feature an,
 * nicht bei der naechsten Entgleisung. Als faelliges Issue erfasst (#630), weil ein
 * Budget mit unter 5 % Reserve nur noch zufaellig haelt.
 */
const INITIAL_BUDGETS: Record<string, number> = {
  'index.html': 1100,
  'landing.html': 30,
  'admin.html': 30,
};

/**
 * Total JS budget (raw, not gzipped) across every emitted chunk.
 *
 * Raised 1100 -> 1200 in Sprint 70 (four gameplay systems at once), then
 * 1200 -> 1320 in #599. The second raise is a re-definition, not a concession:
 * splitting turns eager bytes into lazy bytes without deleting any, so a total
 * that has no room for lazy chunks forbids splitting outright. Load time is now
 * guarded by INITIAL_BUDGETS above, which is strict; this stays as a ceiling on
 * the app as a whole.
 *
 * Back down to 1250 after #622 actually deleted bytes (zod, 1200 -> 1136 kB).
 *
 * **Nachweisgrenze (Stand 2026-07-30): rot ab +7,7 %** — 1161 von 1250 kB. Lockerer
 * als das Initial-Budget, und das ist die Absicht: lazy Bytes sollen hier Platz haben,
 * sonst verbietet dieses Gate das Splitten, das das andere verlangt.
 */
const TOTAL_JS_BUDGET_KB = 1250;

let files: string[];
try {
  files = readdirSync(ASSETS_DIR);
} catch {
  console.error(`Build output not found at ${ASSETS_DIR}. Run "npm run build" first.`);
  process.exit(1);
}

const jsFiles = files.filter((f) => f.endsWith('.js'));
let totalSizeKB = 0;
let hasErrors = false;

console.log('Bundle size report:');
console.log('─'.repeat(50));

for (const file of jsFiles) {
  const filePath = resolve(ASSETS_DIR, file);
  const sizeBytes = statSync(filePath).size;
  const sizeKB = Math.round(sizeBytes / 1024);
  totalSizeKB += sizeKB;

  const budget = BUDGETS.find((b) => b.pattern.test(file));
  if (budget) {
    const status = sizeKB <= budget.maxKB ? 'OK' : 'OVER';
    const icon = status === 'OK' ? 'v' : 'X';
    console.log(`  [${icon}] ${budget.label}: ${sizeKB} kB / ${budget.maxKB} kB`);
    if (status === 'OVER') {
      hasErrors = true;
    }
  } else {
    console.log(`      ${file}: ${sizeKB} kB (no budget)`);
  }
}

// ── Initial load per HTML entry ──
console.log('─'.repeat(50));
console.log('Initial load (entry script + modulepreload):');

/** Chunk hrefs the browser fetches before the page is interactive. */
function initialChunks(html: string): string[] {
  const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  const preloads = [...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*\shref="([^"]+)"/g)]
    .map((m) => m[1]);
  return [...scripts, ...preloads].filter((h): h is string => typeof h === 'string');
}

for (const [page, budgetKB] of Object.entries(INITIAL_BUDGETS)) {
  let html: string;
  try {
    html = readFileSync(resolve(DIST_DIR, page), 'utf8');
  } catch {
    console.error(`  [X] ${page}: not found in build output`);
    hasErrors = true;
    continue;
  }

  let pageKB = 0;
  for (const href of initialChunks(html)) {
    if (!href.endsWith('.js')) continue;
    const file = resolve(DIST_DIR, href.replace(/^\//, ''));
    try {
      pageKB += Math.round(statSync(file).size / 1024);
    } catch {
      console.error(`  [X] ${page}: references missing chunk ${href}`);
      hasErrors = true;
    }
  }

  const over = pageKB > budgetKB;
  console.log(`  [${over ? 'X' : 'v'}] ${page}: ${pageKB} kB / ${budgetKB} kB`);
  if (over) hasErrors = true;
}

console.log('─'.repeat(50));
const totalStatus = totalSizeKB <= TOTAL_JS_BUDGET_KB ? 'OK' : 'OVER';
const totalIcon = totalStatus === 'OK' ? 'v' : 'X';
console.log(`  [${totalIcon}] TOTAL JS: ${totalSizeKB} kB / ${TOTAL_JS_BUDGET_KB} kB`);

if (hasErrors || totalStatus === 'OVER') {
  console.error('\nBundle size check FAILED — budget exceeded.');
  process.exit(1);
} else {
  console.log('\nBundle size check PASSED.');
}
