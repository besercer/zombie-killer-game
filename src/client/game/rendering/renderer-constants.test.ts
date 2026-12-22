import { describe, expect, it } from 'vitest';

import { lightenColor } from './renderer-constants';

describe('lightenColor', () => {
  it('returns original color when amount is 0', () => {
    expect(lightenColor(0x336699, 0)).toBe(0x336699);
  });

  it('lightens a dark color', () => {
    const result = lightenColor(0x000000, 0.5);
    // Each channel: 0 + 255*0.5 = 127 (0x7f)
    expect(result).toBe(0x7f7f7f);
  });

  it('clamps to 255 when lightening would overflow', () => {
    const result = lightenColor(0xffffff, 0.5);
    expect(result).toBe(0xffffff);
  });

  it('handles partial lightening', () => {
    // R=100, G=50, B=0 + 255*0.1 ≈ R=125, G=75, B=25
    const result = lightenColor((100 << 16) | (50 << 8) | 0, 0.1);
    const r = (result >> 16) & 0xff;
    const g = (result >> 8) & 0xff;
    const b = result & 0xff;
    expect(r).toBe(125);
    expect(g).toBe(75);
    expect(b).toBe(25);
  });

  it('clamps negative results to 0', () => {
    // Negative amount would reduce below 0
    const result = lightenColor(0x000000, -0.1);
    expect(result).toBe(0x000000);
  });
});
