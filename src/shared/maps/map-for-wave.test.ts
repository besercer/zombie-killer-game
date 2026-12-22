import { generateMap } from '@shared/map/map-generator';
import { seedFromCode } from '@shared/map/mulberry32';
import { describe, expect, it } from 'vitest';

import { mapDataForWave } from './index';

/**
 * Map rotation ships no map data over the wire — every client derives the
 * layout from (seed code, wave). These tests are that contract: if two callers
 * can disagree, players end up walking through different walls.
 */

const SEED = 'ABC123';

describe('mapDataForWave', () => {
  it('is deterministic for the same seed and wave', () => {
    const a = mapDataForWave(SEED, 14);
    const b = mapDataForWave(SEED, 14);

    expect(a.terrain).toEqual(b.terrain);
    expect(a.playerSpawn).toEqual(b.playerSpawn);
    expect(a.spawnPoints).toEqual(b.spawnPoints);
    expect(a.doors).toEqual(b.doors);
    expect(a.barricades).toEqual(b.barricades);
    expect(a.lightSources).toEqual(b.lightSources);
  });

  it('keeps one layout for every wave within a theme', () => {
    // The world only changes at a boundary, never mid-theme.
    const first = mapDataForWave(SEED, 1);
    for (const wave of [2, 5, 9]) {
      expect(mapDataForWave(SEED, wave).terrain).toEqual(first.terrain);
    }
  });

  it('changes the layout at each theme boundary', () => {
    const bunker = mapDataForWave(SEED, 5);
    const lab = mapDataForWave(SEED, 12);
    const hive = mapDataForWave(SEED, 22);

    expect(lab.terrain).not.toEqual(bunker.terrain);
    expect(hive.terrain).not.toEqual(lab.terrain);
  });

  it('tags each map with the theme its wave belongs to', () => {
    expect(mapDataForWave(SEED, 9).theme).toBe('bunker');
    expect(mapDataForWave(SEED, 10).theme).toBe('lab');
    expect(mapDataForWave(SEED, 20).theme).toBe('hive');
    expect(mapDataForWave(SEED, 47).theme).toBe('hive');
  });

  it('reproduces the pre-rotation map for the first set', () => {
    // An existing seed code must still open the map it always did, otherwise
    // every shared seed and campaign mission silently changes.
    const legacy = generateMap(seedFromCode(SEED));
    const rotated = mapDataForWave(SEED, 1);

    expect(rotated.terrain).toEqual(legacy.terrain);
    expect(rotated.playerSpawn).toEqual(legacy.playerSpawn);
    expect(rotated.lightSources).toEqual(legacy.lightSources);
  });

  it('gives different seed codes different maps', () => {
    expect(mapDataForWave('AAAAAA', 1).terrain).not.toEqual(mapDataForWave('ZZZZZZ', 1).terrain);
  });

  it('keeps the layout identical across themes for the same set seed', () => {
    // Theme must not touch geometry — only light and palette. Otherwise the
    // "derive it from the seed" contract would depend on render-side state.
    const labWave = mapDataForWave(SEED, 12);
    // Set index 1, generated as bunker instead of lab.
    const sameSeedBunker = generateMap(seedFromCode(SEED) ^ Math.imul(1, 0x9e3779b9), 'bunker');

    expect(labWave.terrain).toEqual(sameSeedBunker.terrain);
    expect(labWave.lightSources.length).toBe(sameSeedBunker.lightSources.length);
  });
});
