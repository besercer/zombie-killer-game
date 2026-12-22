/**
 * Build gate: the dev debug hook must NOT exist in production output.
 *
 * `window.__zk_debug` exposes game internals and test affordances (wave skip).
 * It is guarded by `import.meta.env.DEV`, which Vite statically replaces with
 * `false` in production so the branch and its dynamic import get dropped. This
 * script verifies that against the actual built files rather than trusting it.
 *
 * Usage: npm run check:debug-hook   (after npm run build)
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist/client';
const FORBIDDEN = ['__zk_debug', 'installDebugHook'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    // Source maps legitimately contain original identifiers; only shipped code counts.
    else if (/\.(js|html|css)$/.test(entry)) out.push(full);
  }
  return out;
}

let dist: string[];
try {
  dist = walk(DIST);
} catch {
  console.error(`✗ ${DIST} not found — run "npm run build" first.`);
  process.exit(1);
}

const hits: string[] = [];
for (const file of dist) {
  const content = readFileSync(file, 'utf8');
  for (const needle of FORBIDDEN) {
    if (content.includes(needle)) hits.push(`${file} contains "${needle}"`);
  }
}

if (hits.length > 0) {
  console.error('✗ Debug hook leaked into the production build:');
  for (const h of hits) console.error(`    ${h}`);
  process.exit(1);
}

console.log(`✓ No debug hook in production build (${dist.length} files scanned)`);
