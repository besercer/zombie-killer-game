import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CLASS_COLORS, classColor, CLASS_COLOR_FALLBACK } from './class-colors';
import { CHARACTER_CLASS_IDS } from './enums';


/**
 * The class palette used to live in four places — OKLCH in the HUD, hex in the
 * character select, hex again on the landing page, and a `--class-color`
 * variable in `global.css` that `tokens.css` never declared. Nothing compared
 * them, so three of the four were quietly different.
 *
 * These assertions compare the two that still have to exist separately: the TS
 * source of truth and its CSS mirror. A stylesheet cannot import a TS const, so
 * the duplication is unavoidable — being *unnoticed* is not.
 */

const tokensCss = readFileSync(
  join(process.cwd(), 'src/client/ui/styles/tokens.css'),
  'utf-8',
);

function cssVar(name: string): string | undefined {
  const m = new RegExp(`--class-color-${name}:\\s*([^;]+);`).exec(tokensCss);
  return m?.[1]?.trim();
}

describe('class colours', () => {
  it('defines a colour for every character class', () => {
    for (const id of CHARACTER_CLASS_IDS) {
      expect(CLASS_COLORS[id], `no colour for class ${id}`).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(Object.keys(CLASS_COLORS).sort()).toEqual([...CHARACTER_CLASS_IDS].sort());
  });

  it('tokens.css mirrors every colour exactly', () => {
    for (const id of CHARACTER_CLASS_IDS) {
      expect(cssVar(id), `--class-color-${id} missing from tokens.css`).toBeDefined();
      expect(cssVar(id)?.toLowerCase()).toBe(CLASS_COLORS[id].toLowerCase());
    }
  });

  it('falls back instead of rendering undefined', () => {
    // The landing page interpolates these straight into style attributes, so an
    // undefined here reaches the DOM as the literal string "undefined44".
    expect(classColor(undefined)).toBe(CLASS_COLOR_FALLBACK);
    expect(classColor('not_a_class')).toBe(CLASS_COLOR_FALLBACK);
    expect(classColor('medic')).toBe(CLASS_COLORS.medic);
  });

  it('gives every class a visually distinct colour', () => {
    // Two classes sharing a colour makes the HUD badge useless.
    const values = Object.values(CLASS_COLORS).map((c) => c.toLowerCase());
    expect(new Set(values).size).toBe(values.length);
  });
});
