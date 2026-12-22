import { describe, expect, it } from 'vitest';

import { getWeaponSilhouette } from './weapon-silhouettes';

describe('getWeaponSilhouette', () => {
  const KNOWN_WEAPONS = [
    'knife', 'katana', 'pistol', 'throwing_stars', 'shotgun',
    'crossbow', 'mg', 'sniper', 'rocket_launcher',
    'banana_peel', 'mine', 'firecracker',
  ];

  it.each(KNOWN_WEAPONS)('returns SVG markup for %s', (weapon) => {
    const svg = getWeaponSilhouette(weapon);
    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    expect(svg).toContain('viewBox');
  });

  it('returns empty string for unknown weapon type', () => {
    expect(getWeaponSilhouette('unknown_weapon')).toBe('');
  });

  it('returns empty string for empty string', () => {
    expect(getWeaponSilhouette('')).toBe('');
  });

  it('all silhouettes have consistent viewBox dimensions', () => {
    for (const weapon of KNOWN_WEAPONS) {
      const svg = getWeaponSilhouette(weapon);
      expect(svg).toContain('viewBox="0 0 40 16"');
    }
  });
});
