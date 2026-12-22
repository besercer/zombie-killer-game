import { z } from 'zod';

import { CHARACTER_CLASS_IDS, WEAPON_CATEGORIES } from './enums';

export type { CharacterClassId, WeaponCategory } from './enums';

// ── Weapon Config ──

export const WeaponConfigSchema = z.object({
  /** Hold stance; omitted → derived (isMelee → melee, else rifle). */
  category: z.enum(WEAPON_CATEGORIES).optional(),
  damage: z.number().nonnegative(),
  fireRate: z.number().positive(),
  magazineSize: z.number().int().nonnegative(),
  maxReserveAmmo: z.number().int().nonnegative(),
  reloadTime: z.number().nonnegative(),
  projectileSpeed: z.number().nonnegative(),
  spread: z.number().min(0),
  range: z.number().nonnegative(),
  automatic: z.boolean(),
  pellets: z.number().int().positive().optional(),
  isMelee: z.boolean().optional(),
  meleeRange: z.number().positive().optional(),
  /**
   * Swing arc in degrees. Lets a heavy melee weapon cleave a group instead of
   * hitting one target — the difference between katana and knife.
   */
  meleeArc: z.number().positive().optional(),
  /**
   * Movement speed while this weapon is held. Composed at read time with the
   * base speed and any buffs; nothing ever writes the base stat.
   */
  moveSpeedMultiplier: z.number().positive().optional(),
  isPiercing: z.boolean().optional(),
  isExplosive: z.boolean().optional(),
  explosionRadius: z.number().positive().optional(),
  explosionDamage: z.number().positive().optional(),
  isDeployable: z.boolean().optional(),
  deployableType: z.string().optional(),
  deployTrigger: z.enum(['proximity', 'timer']).optional(),
  deployRadius: z.number().positive().optional(),
  deployDuration: z.number().nonnegative().optional(),
  deployDamage: z.number().nonnegative().optional(),
});

export const WeaponsConfigSchema = z.record(z.string(), WeaponConfigSchema);

export type WeaponConfig = z.infer<typeof WeaponConfigSchema>;

// ── Zombie Config ──

export const ZombieConfigSchema = z.object({
  hp: z.number().positive(),
  speed: z.number().positive(),
  damage: z.number().positive(),
  attackCooldown: z.number().positive(),
  size: z.number().positive(),
  lootValue: z.number().int().nonnegative(),
  explosionRadius: z.number().positive().optional(),
  explosionDamage: z.number().positive().optional(),
  // Boss-specific fields
  isBoss: z.boolean().optional(),
  slamRadius: z.number().positive().optional(),
  slamDamage: z.number().positive().optional(),
  slamCooldown: z.number().positive().optional(),
  slamWindup: z.number().positive().optional(),
  chargeCooldown: z.number().positive().optional(),
  chargeWindup: z.number().positive().optional(),
  chargeSpeedMultiplier: z.number().positive().optional(),
  chargeDamage: z.number().positive().optional(),
  chargeHpThreshold: z.number().min(0).max(1).optional(),
  enrageHpThreshold: z.number().min(0).max(1).optional(),
  enrageSpeedMultiplier: z.number().positive().optional(),
  summonCooldown: z.number().positive().optional(),
  summonCount: z.number().int().positive().optional(),
  maxSummons: z.number().int().positive().optional(),
  // New-type mechanics (DD2 Phase 5)
  /** Zombie type spawned when this zombie dies (splitter → spawnling). */
  splitInto: z.string().optional(),
  splitCount: z.number().int().positive().optional(),
  screamCooldown: z.number().positive().optional(),
  screamRadius: z.number().positive().optional(),
  /** Speed multiplier applied to zombies in scream radius (e.g. 1.35 = +35 %). */
  screamSpeedBuff: z.number().positive().optional(),
  screamBuffDuration: z.number().positive().optional(),
  /** Damage reduction for hits from the front (0.75 = 75 % less). */
  frontalDamageReduction: z.number().min(0).max(1).optional(),
  frontalArcDeg: z.number().positive().optional(),
  /** Fraction of knockback resisted (0.7 = only 30 % applies). */
  knockbackResistance: z.number().min(0).max(1).optional(),
  boltCooldown: z.number().positive().optional(),
  boltSpeed: z.number().positive().optional(),
  boltDamage: z.number().positive().optional(),
  boltRange: z.number().positive().optional(),
  fleeDistance: z.number().positive().optional(),
  preferredDistance: z.number().positive().optional(),
  phaseShiftHpThreshold: z.number().min(0).max(1).optional(),
  phaseShiftDistance: z.number().positive().optional(),
  // Hive Mind fields
  shockwaveRadius: z.number().positive().optional(),
  shockwaveDamage: z.number().positive().optional(),
  shockwaveCooldown: z.number().positive().optional(),
  shockwaveWindup: z.number().positive().optional(),
  tentacleCount: z.number().int().positive().optional(),
  tentacleCooldown: z.number().positive().optional(),
  tentacleRadius: z.number().positive().optional(),
  tentacleDamage: z.number().positive().optional(),
  tentacleDuration: z.number().positive().optional(),
  tentacleWindup: z.number().positive().optional(),
  phase2HpThreshold: z.number().min(0).max(1).optional(),
  phase3HpThreshold: z.number().min(0).max(1).optional(),
  teleportCooldown: z.number().positive().optional(),
  teleportDistance: z.number().positive().optional(),
  poisonRadius: z.number().positive().optional(),
  poisonDamage: z.number().positive().optional(),
  poisonDuration: z.number().positive().optional(),
  miniZombieCount: z.number().int().positive().optional(),
  miniZombieCooldown: z.number().positive().optional(),
  /** 0–1 probability that this zombie drops an item on death. */
  dropChance: z.number().min(0).max(1).optional().default(0),
  /** Item types that can be dropped (one chosen at random). */
  dropTable: z.array(z.string()).optional().default([]),
});

export const ZombiesConfigSchema = z.record(z.string(), ZombieConfigSchema);

export type ZombieConfig = z.infer<typeof ZombieConfigSchema>;
export type ZombiesConfig = z.infer<typeof ZombiesConfigSchema>;

// ── Wave Config ──

const BossWaveEntrySchema = z.object({
  wave: z.number().int().positive(),
  bossType: z.string(),
});

/** Mid-wave surge: a short warning, then a burst of extra pressure. */
const HordeEventSchema = z.object({
  enabled: z.boolean(),
  /** Earliest wave that may roll a horde. */
  minWave: z.number().int().positive(),
  /** Probability of the single roll made per eligible wave. */
  chance: z.number().min(0).max(1),
  /** Fraction of the wave's spawn budget that must be spawned before the roll. */
  triggerAtProgress: z.number().min(0).max(1),
  /** Warning window (siren + banner) before the surge starts. */
  warningSec: z.number().positive(),
  /** How long the surge lasts. */
  durationSec: z.number().positive(),
  /** Spawn interval multiplier while the surge runs (< 1 = faster). */
  spawnIntervalMult: z.number().positive(),
  /** Extra zombies added to the wave budget, as a fraction of its total. */
  bonusCountFraction: z.number().nonnegative(),
});

export const WaveConfigSchema = z.object({
  baseZombieCount: z.number().int().positive(),
  zombieCountGrowth: z.number().positive(),
  /**
   * Wave at which zombie count stops growing exponentially and switches to a
   * flat increment. Unbounded exponential growth runs past the concurrent cap
   * and turns late waves into a slideshow rather than a challenge.
   */
  taperStartWave: z.number().int().positive().optional(),
  /** Flat zombies added per wave beyond `taperStartWave`. */
  postTaperZombiesPerWave: z.number().nonnegative().optional(),
  /** Ceiling on difficulty x modifier HP scaling (extreme x fortified was 6x). */
  maxCombinedHpMultiplier: z.number().positive().optional(),
  /** Ceiling on difficulty x modifier count scaling. */
  maxCombinedCountMultiplier: z.number().positive().optional(),
  baseHpMultiplier: z.number().positive(),
  hpGrowthPerWave: z.number().nonnegative(),
  spawnIntervalBase: z.number().positive(),
  spawnIntervalDecay: z.number().positive().max(1),
  spawnIntervalMin: z.number().positive(),
  soloScaleFactor: z.number().positive(),
  prepDuration: z.number().positive(),
  startPrepDuration: z.number().positive(),
  completeDelay: z.number().nonnegative(),
  typeUnlocks: z.record(z.string(), z.number().int().positive()),
  typeWeights: z.record(z.string(), z.number().nonnegative()),
  maxConcurrentZombies: z.number().int().positive(),
  lootGrowthPerWave: z.number().nonnegative().optional().default(0),
  bossWaves: z.array(BossWaveEntrySchema).optional(),
  /** Mid-wave horde surge (see WaveSystem). Absent = feature off. */
  hordeEvent: HordeEventSchema.optional(),
  bossWaveZombieReduction: z.number().min(0).max(1).optional(),
  bossSpawnDelay: z.number().nonnegative().optional(),
  bossWavePrepBonus: z.number().nonnegative().optional(),
});

export type WaveConfig = z.infer<typeof WaveConfigSchema>;

// ── Game Config ──

export const GameConfigSchema = z.object({
  player: z.object({
    speed: z.number().positive(),
    maxHp: z.number().positive(),
    iFrameDuration: z.number().nonnegative(),
    damageFlashDuration: z.number().nonnegative(),
    size: z.number().positive(),
  }),
  camera: z.object({
    lerpFactor: z.number().positive().max(1),
    lookAheadFactor: z.number().nonnegative().max(1),
  }),
  barricade: z.object({
    maxHp: z.number().positive(),
    repairRate: z.number().positive(),
    interactionRange: z.number().positive(),
  }),
  door: z.object({
    maxHp: z.number().positive(),
    interactionRange: z.number().positive(),
  }),
  explosiveBarrel: z.object({
    maxHp: z.number().positive(),
    explosionRadius: z.number().positive(),
    explosionDamage: z.number().positive(),
    /** Chance an anchor barrel grows into a cluster instead of staying solo. */
    clusterChance: z.number().min(0).max(1),
    /** Minimum barrels (including the anchor) in a cluster. */
    clusterMin: z.number().int().positive(),
    /** Maximum barrels (including the anchor) in a cluster. */
    clusterMax: z.number().int().positive(),
  }),
  brokenLight: z.object({
    /** Damage dealt to each player/zombie caught in the spark radius. */
    sparkDamage: z.number().positive(),
    /** Spark damage radius (px) around a broken light. */
    sparkRadius: z.number().positive(),
    /** Time between sparks while a wave is active (ms). */
    sparkIntervalMs: z.number().positive(),
  }),
  poisonPuddle: z.object({
    /** Damage per second applied to a player standing inside a puddle. */
    dps: z.number().positive(),
    /** Cadence between damage ticks (ms) — see HazardSystem. */
    tickIntervalMs: z.number().positive(),
  }),
  grenade: z.object({
    maxDamage: z.number().positive(),
    radius: z.number().positive(),
    fuseTime: z.number().positive(),
    throwSpeed: z.number().positive(),
    throwRange: z.number().positive(),
    cooldown: z.number().positive(),
    startCount: z.number().int().nonnegative(),
    maxCount: z.number().int().positive(),
  }),
  map: z.object({
    tileSize: z.number().int().positive(),
    spawnSafeDistance: z.number().positive(),
  }),
  pathfinding: z.object({
    budgetPerTick: z.number().int().positive(),
    recalcInterval: z.number().positive(),
  }),
});

// ── Shop Config ──

const ShopWeaponEntrySchema = z.object({
  price: z.number().int().nonnegative(),
  unlockWave: z.number().int().nonnegative(),
});

const UpgradeTypeSchema = z.object({
  levels: z.number().int().positive(),
  baseCost: z.number().int().positive(),
  costMultiplier: z.number().positive(),
  effectPerLevel: z.number().positive(),
});

const WaveCostTierSchema = z.object({
  fromWave: z.number().int().positive(),
  multiplier: z.number().positive(),
});

export const ShopConfigSchema = z.object({
  weapons: z.record(z.string(), ShopWeaponEntrySchema),
  upgrades: z.record(z.string(), UpgradeTypeSchema),
  ammoRefill: z.object({
    cost: z.number().int().positive(),
  }),
  grenadeRefill: z.object({
    cost: z.number().int().positive(),
    count: z.number().int().positive(),
  }),
  healthPack: z.object({
    cost: z.number().int().positive(),
    healAmount: z.number().int().positive(),
  }),
  barricadeRepair: z.object({
    costPerBarricade: z.number().int().positive(),
    repairAllCost: z.number().int().positive(),
  }),
  costScaling: z.object({
    waveMultiplier: z.number().nonnegative(),
    maxMultiplier: z.number().positive(),
    waveCostTiers: z.array(WaveCostTierSchema).optional().default([]),
  }),
  startingCurrency: z.number().int().nonnegative(),
});

// ── Item Config ──

const ItemTypeSchema = z.object({
  weight: z.number().nonnegative(),
  ammoPercent: z.number().nonnegative().optional(),
  grenadeCount: z.number().int().nonnegative().optional(),
  healAmount: z.number().nonnegative().optional(),
  speedMultiplier: z.number().positive().optional(),
  durationMs: z.number().positive().optional(),
  color: z.string(),
  /** Currency (coins) granted on pickup. */
  currencyAmount: z.number().nonnegative().optional(),
  /** Temporary damage-absorbing shield amount granted on pickup. */
  shieldAmount: z.number().nonnegative().optional(),
  /** Cap for the shield pool this item feeds (pickups never exceed it). */
  shieldMax: z.number().positive().optional(),
  /** Multiplier applied to outgoing damage while the buff is active. */
  damageMultiplier: z.number().positive().optional(),
  /** Area damage dealt to nearby zombies on pickup (nuke-style item). */
  nukeDamage: z.number().nonnegative().optional(),
  /** Radius in px of the nuke's area damage. */
  nukeRadius: z.number().positive().optional(),
  /** Earliest wave this item type may spawn or kill-drop. Omitted = always eligible. */
  minWave: z.number().int().positive().optional(),
});

export const ItemConfigSchema = z.object({
  spawnInterval: z.number().positive(),
  maxOnMap: z.number().int().positive(),
  pickupRadius: z.number().positive(),
  despawnTime: z.number().positive(),
  /** Wave interval that grants +1 to the concurrent item cap (see ItemSpawnSystem). */
  capWavesPerBonus: z.number().int().positive(),
  /** Extra concurrent-item allowance for kill drops, on top of the wave-scaled cap. */
  killDropCapBonus: z.number().int().nonnegative(),
  types: z.record(z.string(), ItemTypeSchema),
});

export type ItemConfig = z.infer<typeof ItemConfigSchema>;

// ── Audio Config ──

const SoundEntrySchema = z.object({
  volume: z.number().min(0).max(1),
  cooldownMs: z.number().nonnegative(),
  /** Optional audio file URL (relative to server root). Falls back to SYNTH_BANK when missing or not yet loaded. */
  file: z.string().optional(),
  /** Optional round-robin variant files (anti-fatigue). Takes precedence over `file`. */
  files: z.array(z.string()).min(1).optional(),
  /** Marks a file entry as a seamless loop (used by playLoop). */
  loop: z.boolean().optional(),
});

export const AudioConfigSchema = z.object({
  masterVolume: z.number().min(0).max(1),
  sounds: z.record(z.string(), SoundEntrySchema),
});

export type SoundEntry = z.infer<typeof SoundEntrySchema>;

// ── Sprites Config ──

const SpriteEntrySchema = z.object({
  /** Primary sprite file. */
  file: z.string(),
  /** Optional variant files (engine picks per entity-id hash). Reserved for v2. */
  files: z.array(z.string()).min(1).optional(),
  /**
   * Draw scale relative to the entity's gameplay size — sprites overhang
   * their hitbox slightly so bodies do not look vacuum-sealed.
   */
  overhang: z.number().positive().optional(),
});

export const SpritesConfigSchema = z.object({
  /** Entity sprites keyed by sprite id (zombie_standard, boss_brute, …). */
  entities: z.record(z.string(), SpriteEntrySchema),
  /** Tiling wall textures keyed by theme wall id (wall_bunker, …). */
  walls: z.record(z.string(), SpriteEntrySchema),
});

export type SpriteEntry = z.infer<typeof SpriteEntrySchema>;
export type SpritesConfig = z.infer<typeof SpritesConfigSchema>;

// ── Particle Config ──

const ParticleEffectSchema = z.object({
  count: z.number().int().positive(),
  lifetime: z.number().positive(),
  speed: z.number().nonnegative(),
  size: z.number().positive(),
  color: z.string(),
  fadeOut: z.boolean(),
});

export const ParticleConfigSchema = z.object({
  poolSize: z.number().int().positive(),
  maxPoolSize: z.number().int().positive(),
  effects: z.record(z.string(), ParticleEffectSchema),
});

export type ParticleEffect = z.infer<typeof ParticleEffectSchema>;

// ── Weather Config ──

const WeatherLightningSchema = z.object({
  /** Minimum time between lightning flashes (ms). */
  minIntervalMs: z.number().positive(),
  /** Maximum time between lightning flashes (ms). */
  maxIntervalMs: z.number().positive(),
  /** Duration of the white screen flash (ms). */
  flashDurationMs: z.number().positive(),
  /** Duration of the full-sight window during a flash (ms). */
  fullSightMs: z.number().positive(),
});

export const WeatherConfigSchema = z.object({
  rain: z.object({
    /** Number of rain streak particles rendered around the viewer. */
    particleDensity: z.number().int().positive(),
    /** Multiplier applied to the ambient visibility radius during rain. */
    ambientRadiusFactor: z.number().positive().max(1),
    /** Audio loop ID (key in audio.json) played during rain. */
    soundLoop: z.string(),
  }),
  storm: z.object({
    /** Audio loop ID (key in audio.json) played during storms. */
    windLoop: z.string(),
    /** One-shot sound ID played (delayed) after each lightning flash. */
    thunderSound: z.string(),
    lightning: WeatherLightningSchema,
  }),
  blackout: z.object({
    /** Light cone radius while blackout is active (px). */
    lightRadiusOverride: z.number().positive(),
    /** First wave at which blackout can be selected. */
    minWave: z.number().int().positive(),
    /** Chance a burst (deeper darkness pulse) triggers during an active blackout wave. */
    burstChance: z.number().min(0).max(1),
    /** Duration of a burst's deeper-darkness window (seconds). */
    burstDurationSec: z.number().positive(),
    /** First wave at which a burst can trigger (subset of blackout-eligible waves). */
    burstMinWave: z.number().int().positive(),
  }),
});

export type WeatherConfig = z.infer<typeof WeatherConfigSchema>;

// ── Character Class Config ──

const CharacterPassivesSchema = z.object({
  reloadSpeedMultiplier: z.number().positive().optional(),
  accuracyBonus: z.number().min(0).max(1).optional(),
  medkitEffectivenessMultiplier: z.number().positive().optional(),
  hpRegenPerSec: z.number().nonnegative().optional(),
  movementSpeedMultiplier: z.number().positive().optional(),
  visibilityRadiusMultiplier: z.number().positive().optional(),
  barricadeHpMultiplier: z.number().positive().optional(),
  repairSpeedMultiplier: z.number().positive().optional(),
  explosionRadiusMultiplier: z.number().positive().optional(),
  startGrenades: z.number().int().nonnegative().optional(),
});

export const CharacterClassSchema = z.object({
  id: z.enum(CHARACTER_CLASS_IDS),
  startWeapon: z.string(),
  passives: CharacterPassivesSchema,
});

export const CharactersConfigSchema = z.record(
  z.enum(CHARACTER_CLASS_IDS),
  CharacterClassSchema,
);

export type CharacterPassives = z.infer<typeof CharacterPassivesSchema>;
export type CharacterClass = z.infer<typeof CharacterClassSchema>;
export type CharactersConfig = z.infer<typeof CharactersConfigSchema>;

// ── Progression Config (Prestige-Rang Meta-Progression) ──

const ProgressionUnlockSchema = z.object({
  type: z.literal('color'),
  /** Player color palette index (see PLAYER_COLORS). */
  id: z.number().int().nonnegative(),
});

const ProgressionRankSchema = z.object({
  id: z.string().min(1),
  xpRequired: z.number().int().nonnegative(),
  unlocks: z.array(ProgressionUnlockSchema),
});

export const ProgressionConfigSchema = z
  .object({
    xpRules: z.object({
      perWave: z.number().nonnegative(),
      perKill: z.number().nonnegative(),
      perBossKill: z.number().nonnegative(),
      perChallengeCompletion: z.number().nonnegative(),
      difficultyMultipliers: z.record(z.string(), z.number().positive()),
      mpBonusMultiplier: z.number().positive(),
      maxXpPerRun: z.number().int().positive(),
    }),
    ranks: z.array(ProgressionRankSchema).min(1),
  })
  .refine(
    (cfg) =>
      cfg.ranks.every((rank, i) =>
        i === 0 ? rank.xpRequired === 0 : rank.xpRequired > (cfg.ranks[i - 1]?.xpRequired ?? 0),
      ),
    { message: 'ranks must start at 0 XP and be strictly ascending' },
  );

export type ProgressionUnlock = z.infer<typeof ProgressionUnlockSchema>;
export type ProgressionRank = z.infer<typeof ProgressionRankSchema>;
export type ProgressionConfig = z.infer<typeof ProgressionConfigSchema>;
