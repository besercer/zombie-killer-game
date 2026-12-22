import type { GameMapData } from '@shared/map/game-map-data';
import { generateMap } from '@shared/map/map-generator';
import { generateSeedCode, seedFromCode } from '@shared/map/mulberry32';
import { deriveSetSeed, setIndexForWave, themeForWave } from '@shared/map/themes';
import { TileMap } from '@shared/map/tile-map';

/**
 * The map for a given wave — the single definition of that mapping.
 *
 * Server, host and late joiners all call this and must agree, so map rotation
 * needs no map payload on the wire: everyone derives the same layout from
 * (seed code, wave). Anything that computes a map some other way will drift
 * out of sync, which is exactly the bug this exists to prevent.
 */
export function mapDataForWave(seedCode: string, wave: number): GameMapData {
  const baseSeed = seedFromCode(seedCode);
  const setSeed = deriveSetSeed(baseSeed, setIndexForWave(wave));
  return generateMap(setSeed, themeForWave(wave));
}

/** Create a procedurally generated TileMap from a seed code. */
export function createProceduralMap(seedCode: string): TileMap {
  const seed = seedFromCode(seedCode);
  const mapData = generateMap(seed);
  return new TileMap(mapData);
}

export { generateSeedCode };
