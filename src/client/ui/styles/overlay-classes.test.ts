import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Guard for full-screen effect overlays.
 *
 * Several effects work by appending a bare `<div>` with a class name and letting
 * CSS do the rest (boss enrage, boss phase change, wave complete, nuke blast,
 * horde warning). Nothing links the string literal in the handler to the rule in
 * global.css — a renamed or dropped rule leaves the effect silently invisible,
 * which is exactly how the Phase-0 border regression went unnoticed.
 *
 * So: every `className = '…-flash'` literal in the client must have a matching
 * rule in global.css.
 */

const CLIENT_DIR = join(process.cwd(), 'src', 'client');
const GLOBAL_CSS = join(CLIENT_DIR, 'ui', 'styles', 'global.css');

function collectTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectTsFiles(full, out);
    } else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

describe('effect overlay classes', () => {
  const css = readFileSync(GLOBAL_CSS, 'utf-8');
  const files = collectTsFiles(CLIENT_DIR);

  /** Every `className = 'x-flash'` assignment found in client source. */
  const used = new Map<string, string>();
  for (const file of files) {
    const source = readFileSync(file, 'utf-8');
    for (const match of source.matchAll(/className\s*=\s*'([a-z0-9-]*-flash)'/g)) {
      const name = match[1];
      if (name !== undefined) used.set(name, file);
    }
  }

  it('finds the overlay classes the effects insert', () => {
    // Sanity check on the scan itself — a broken regex must not make this suite
    // pass by finding nothing at all.
    expect(used.size).toBeGreaterThanOrEqual(4);
  });

  it('every inserted overlay class has a rule in global.css', () => {
    // The name must end at a selector boundary — a plain substring check would
    // happily accept `.horde-warning-flashXX` for `horde-warning-flash`.
    const hasRule = (name: string): boolean =>
      new RegExp('\\.' + name + '(?![A-Za-z0-9_-])').test(css);

    const missing = [...used.entries()]
      .filter(([name]) => !hasRule(name))
      .map(([name, file]) => `${name} (inserted in ${file})`);

    expect(missing).toEqual([]);
  });

  it('includes the horde warning overlay', () => {
    expect(used.has('horde-warning-flash')).toBe(true);
    expect(css).toContain('horde-warning-pulse');
  });
});
