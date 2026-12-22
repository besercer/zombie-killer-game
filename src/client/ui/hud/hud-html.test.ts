import { describe, expect, it } from 'vitest';

import { buildShieldPips, SHIELD_PER_PIP } from './hud-html';

describe('buildShieldPips', () => {
  it('renders nothing without a shield', () => {
    expect(buildShieldPips(0, 50)).toBe('');
    expect(buildShieldPips(25, 0)).toBe('');
  });

  it('renders one pip per SHIELD_PER_PIP points of capacity', () => {
    const html = buildShieldPips(50, 50);
    expect(html.match(/hud-shield-pip"/g)).toHaveLength(50 / SHIELD_PER_PIP);
  });

  it('fills the pips it has and leaves the rest empty', () => {
    const html = buildShieldPips(SHIELD_PER_PIP, SHIELD_PER_PIP * 2);
    const fills = [...html.matchAll(/scaleX\(([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(fills).toEqual([1, 0]);
  });

  it('partially fills the pip that is currently draining', () => {
    const html = buildShieldPips(SHIELD_PER_PIP + SHIELD_PER_PIP / 2, SHIELD_PER_PIP * 2);
    const fills = [...html.matchAll(/scaleX\(([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(fills).toEqual([1, 0.5]);
  });

  it('never scales a pip past full', () => {
    const html = buildShieldPips(999, SHIELD_PER_PIP);
    const fills = [...html.matchAll(/scaleX\(([\d.]+)\)/g)].map((m) => Number(m[1]));
    expect(fills).toEqual([1]);
  });
});
