import { describe, expect, it } from 'vitest';

import { spritesConfig, zombiesConfig, isBossType } from './index';

/**
 * Sprite manifest contract. The manifest is the generation contract for
 * Phase-7 asset drops — entries must stay in sync with the entity roster
 * even while no PNG exists yet (missing files fall back procedurally).
 */
describe('sprites.json', () => {
  it('references only /sprites/ paths', () => {
    const all = [...Object.values(spritesConfig.entities), ...Object.values(spritesConfig.walls)];
    for (const entry of all) {
      expect(entry.file.startsWith('/sprites/')).toBe(true);
      for (const file of entry.files ?? []) {
        expect(file.startsWith('/sprites/')).toBe(true);
      }
    }
  });

  it('keeps overhang in a sane band (1.0 - 1.5)', () => {
    for (const entry of Object.values(spritesConfig.entities)) {
      const overhang = entry.overhang ?? 1;
      expect(overhang).toBeGreaterThanOrEqual(1);
      expect(overhang).toBeLessThanOrEqual(1.5);
    }
  });

  it('has a manifest slot for every zombie and boss type', () => {
    for (const type of Object.keys(zombiesConfig)) {
      const expectedId = isBossType(type) ? `boss_${type}` : `zombie_${type}`;
      expect(
        spritesConfig.entities[expectedId],
        `zombies.json type "${type}" has no sprite manifest entry "${expectedId}"`,
      ).toBeDefined();
    }
  });

  it('has a wall texture slot for every map theme', () => {
    for (const wallId of ['wall_bunker', 'wall_lab', 'wall_hive']) {
      expect(spritesConfig.walls[wallId]).toBeDefined();
    }
  });
});
