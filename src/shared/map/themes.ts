/**
 * Map themes — the "descent" from bunker to lab to hive.
 *
 * A theme only changes how a map *looks and feels*: wall and floor palette,
 * light colour and reliability, fog. It deliberately does **not** touch layout,
 * so a seed produces the same rooms and corridors in every theme and the
 * generator stays deterministic.
 *
 * `bunker` reproduces today's constants exactly. That is the point: waves 1–9
 * must render pixel-identically to before this system existed, which makes the
 * whole theme layer a safe addition rather than a visual regression.
 */

export type MapThemeId = 'bunker' | 'lab' | 'hive';

/** Environmental hazard a sector carries; wiring beyond lighting lands with Phase 5. */
export type SectorHazard = 'none' | 'blackout' | 'spores';

/**
 * Visual/gameplay identity of one map sector. Everything here is baked at
 * generation time (light colors/radii) or carried as static map data (tint,
 * loot bias) — the fog and light renderers need no sector knowledge.
 */
export interface SectorProfile {
  id: string;
  /** Batched floor tint drawn over the sector's rooms. */
  floorTint: { color: number; alpha: number };
  /** Overrides the room/theme light colour (precedence: sector > theme > base). */
  lightColorOverride?: number;
  /** Scales the baked light radius (blackout sectors shrink their lights). */
  lightRadiusScale?: number;
  /** Multiplied into the room loot bias per item type (spawn channel only). */
  lootBiasMultiplier: Record<string, number>;
  hazard: SectorHazard;
}

export interface WallPalette {
  base: number;
  highlight: number;
  shadow: number;
  crack: number;
  moss: number;
  graffiti: number;
}

export interface MapTheme {
  id: MapThemeId;
  /** Sprite id for the tiling wall texture; falls back to flat colour when absent. */
  wallTextureId: string;
  wallPalette: WallPalette;
  floorBaseColor: number;
  /** Replaces a room type's light colour, e.g. the lab's cold blue. */
  lightColorOverrides: Partial<Record<string, number>>;
  /** Added to every room profile's broken-light chance. */
  lightBrokenChanceDelta: number;
  /** Extra flicker added to every light. */
  lightFlickerDelta: number;
  fogDarkness: number;
  fogTint: number;
  ambientLoopId: string;
  /**
   * Optional room-tone bed layered *under* the music for this theme.
   *
   * The bunker deliberately has none — it is the baseline the other two are
   * heard against, and a bed everywhere is a bed nowhere.
   */
  envLoopId?: string;
  /** Pool the sector partition draws from (distinct profiles per sector). */
  sectorProfiles: SectorProfile[];
}

/** Today's renderer constants, so `bunker` is a byte-for-byte no-op. */
const BUNKER: MapTheme = {
  id: 'bunker',
  wallTextureId: 'wall_bunker',
  wallPalette: {
    base: 0x3a4a42,
    highlight: 0x506050,
    shadow: 0x283832,
    crack: 0x2e382e,
    moss: 0x304030,
    graffiti: 0x584040,
  },
  floorBaseColor: 0x555565,
  lightColorOverrides: {},
  lightBrokenChanceDelta: 0,
  lightFlickerDelta: 0,
  fogDarkness: 0.62,
  fogTint: 0x000000,
  ambientLoopId: 'ambient_wave',
  sectorProfiles: [
    {
      id: 'secure',
      floorTint: { color: 0x8a6a30, alpha: 0.05 },
      lootBiasMultiplier: { ammo: 1.4 },
      hazard: 'none',
    },
    {
      id: 'overrun',
      floorTint: { color: 0x6a2a20, alpha: 0.08 },
      lootBiasMultiplier: { medkit: 1.5 },
      hazard: 'none',
    },
    {
      id: 'blackout',
      floorTint: { color: 0x101830, alpha: 0.1 },
      lightRadiusScale: 0.55,
      lootBiasMultiplier: { speed: 1.5 },
      hazard: 'blackout',
    },
  ],
};

/** Cold, clinical, failing power. */
const LAB: MapTheme = {
  id: 'lab',
  wallTextureId: 'wall_lab',
  wallPalette: {
    base: 0x3c4450,
    highlight: 0x566076,
    shadow: 0x262c38,
    crack: 0x2a3040,
    moss: 0x3a6058,
    graffiti: 0x4a5060,
  },
  floorBaseColor: 0x4e5560,
  lightColorOverrides: {
    lab: 0xdde6ff,
    office: 0xbdd2ff,
    armory: 0xdde6ff,
    medbay: 0xccddff,
    storage: 0xbdd2ff,
    hallway: 0xbdd2ff,
  },
  lightBrokenChanceDelta: 0.15,
  lightFlickerDelta: 0,
  fogDarkness: 0.58,
  fogTint: 0x0a1420,
  ambientLoopId: 'ambient_wave',
  envLoopId: 'env_lab',
  sectorProfiles: [
    {
      id: 'cleanroom',
      floorTint: { color: 0xbfd0e0, alpha: 0.05 },
      lootBiasMultiplier: {},
      hazard: 'none',
    },
    {
      id: 'containment_breach',
      floorTint: { color: 0x2a4a20, alpha: 0.08 },
      lootBiasMultiplier: { medkit: 1.4 },
      hazard: 'spores',
    },
    {
      id: 'server_wing',
      floorTint: { color: 0x203050, alpha: 0.08 },
      lightColorOverride: 0x8fb8ff,
      lootBiasMultiplier: { ammo: 1.3 },
      hazard: 'none',
    },
  ],
};

/** Organic, sickly, alive. */
const HIVE: MapTheme = {
  id: 'hive',
  wallTextureId: 'wall_hive',
  wallPalette: {
    base: 0x3d3038,
    highlight: 0x5a424c,
    shadow: 0x241a22,
    crack: 0x2a1e26,
    moss: 0x4a7040,
    graffiti: 0x5a3a44,
  },
  floorBaseColor: 0x4a4048,
  lightColorOverrides: {
    storage: 0x77dd77,
    lab: 0x99ee88,
    office: 0x77dd77,
    armory: 0x99ee88,
    medbay: 0x77dd77,
    hallway: 0x77dd77,
  },
  lightBrokenChanceDelta: 0,
  lightFlickerDelta: 0.2,
  fogDarkness: 0.68,
  fogTint: 0x081408,
  // The hive is the only theme with its own bed — the descent should sound
  // like it arrived somewhere, not like the wave music followed it down.
  ambientLoopId: 'ambient_hive',
  envLoopId: 'env_hive',
  sectorProfiles: [
    {
      id: 'nest',
      floorTint: { color: 0x3a5020, alpha: 0.09 },
      lootBiasMultiplier: { medkit: 1.2 },
      hazard: 'spores',
    },
    {
      id: 'digestive',
      floorTint: { color: 0x4a4020, alpha: 0.09 },
      lootBiasMultiplier: { medkit: 1.3 },
      hazard: 'none',
    },
    {
      id: 'broodmother_approach',
      floorTint: { color: 0x401828, alpha: 0.1 },
      lightRadiusScale: 0.8,
      lootBiasMultiplier: { grenade: 1.4, ammo: 1.2 },
      hazard: 'none',
    },
  ],
};

export const THEMES: Record<MapThemeId, MapTheme> = {
  bunker: BUNKER,
  lab: LAB,
  hive: HIVE,
};

/** Waves per theme before the world changes underneath the player. */
export const WAVES_PER_THEME = 10;

/**
 * Which world a wave takes place in. `hive` is terminal — the descent ends
 * there rather than looping back to the bunker, because going "back up" would
 * undercut the fiction.
 */
export function themeForWave(wave: number): MapThemeId {
  if (wave < WAVES_PER_THEME) return 'bunker';
  if (wave < WAVES_PER_THEME * 2) return 'lab';
  return 'hive';
}

/** Which map generation a wave belongs to (0 = waves 1–9, 1 = 10–19, …). */
export function setIndexForWave(wave: number): number {
  return Math.floor(wave / WAVES_PER_THEME);
}

/**
 * Seed for a map set, derived from the run's base seed.
 *
 * Set 0 returns the base seed unchanged, so an existing seed code still
 * produces exactly the map it always did. Later sets are decorrelated via the
 * golden-ratio constant, which spreads nearby seeds apart instead of yielding
 * suspiciously similar layouts.
 */
export function deriveSetSeed(baseSeed: number, setIdx: number): number {
  if (setIdx === 0) return baseSeed >>> 0;
  return (baseSeed ^ Math.imul(setIdx, 0x9e3779b9)) >>> 0;
}
