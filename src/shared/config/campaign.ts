/**
 * Campaign mode configuration.
 * Defines missions, objectives, and story elements.
 */

// ── Objective types ──

export type ObjectiveType =
  | 'survive'       // Survive N waves
  | 'collect'       // Collect N items during waves
  | 'protect'       // Survive N waves without all barricades destroyed
  | 'killQuota'     // Kill N zombies within wave limit
  | 'boss'          // Defeat the boss
  ;

export interface MissionObjective {
  type: ObjectiveType;
  /** Number of waves to survive (survive, protect, killQuota). */
  waves?: number;
  /** Target count (items to collect, zombies to kill). */
  target?: number;
  /** Boss type to defeat (brute, necromancer). */
  bossType?: string;
}

// ── Bonus objective ──

export interface BonusObjective {
  /**
   * `'headshots'` was removed with the Phase-6 overhaul: there is no
   * hit-location mechanic anywhere in the game, so the variant could never be
   * satisfied — and no mission ever used it.
   */
  type: 'kill_type' | 'no_damage_wave' | 'speed_clear';
  /** Number of kills required (kill_type). */
  target?: number;
  /** Zombie type to kill (for kill_type). */
  zombieType?: string;
  /** Currency reward for completing the bonus objective. */
  reward: number;
  /** i18n key for the description. */
  descKey: string;
}

// ── Mission definition ──

export interface CampaignMission {
  id: string;
  /** Wave to display in briefing (1-indexed). */
  number: number;
  /** Difficulty multipliers for this mission. */
  zombieHpMultiplier: number;
  zombieCountMultiplier: number;
  zombieSpeedMultiplier: number;
  lootMultiplier: number;
  startingCurrency: number;
  ammoMultiplier: number;
  /** Mission objective. */
  objective: MissionObjective;
  /** Override map seed for deterministic layout. */
  mapSeed?: string;
  /** Recommended player class for this mission. */
  recommendedClass?: string;
  /** i18n key for the atmospheric story/flavour text shown in briefing. */
  storyKey?: string;
  /** Optional bonus objective for extra currency reward. */
  bonusObjective?: BonusObjective;
  /**
   * Which act this mission belongs to (1–3). Drives the mission-select framing;
   * the story is told in three movements rather than as a flat list of six.
   */
  act: 1 | 2 | 3;
}

/** The three acts, in order. Each entry is an i18n key prefix. */
export const CAMPAIGN_ACTS = [
  { act: 1 as const, titleKey: 'campaign.act1.title', subtitleKey: 'campaign.act1.subtitle' },
  { act: 2 as const, titleKey: 'campaign.act2.title', subtitleKey: 'campaign.act2.subtitle' },
  { act: 3 as const, titleKey: 'campaign.act3.title', subtitleKey: 'campaign.act3.subtitle' },
] as const;

// ── Campaign data ──

export const CAMPAIGN_MISSIONS: readonly CampaignMission[] = [
  {
    id: 'ground_zero',
    number: 1,
    act: 1,
    zombieHpMultiplier: 0.8,
    zombieCountMultiplier: 0.7,
    zombieSpeedMultiplier: 0.9,
    lootMultiplier: 1.5,
    startingCurrency: 200,
    ammoMultiplier: 1.5,
    objective: { type: 'survive', waves: 3 },
    mapSeed: 'CAMP01',
    recommendedClass: 'soldier',
    storyKey: 'campaign.ground_zero.story',
    bonusObjective: {
      type: 'kill_type',
      zombieType: 'standard',
      target: 20,
      reward: 150,
      descKey: 'campaign.bonus.kill_standard',
    },
  },
  {
    id: 'supply_run',
    number: 2,
    act: 1,
    zombieHpMultiplier: 1.0,
    zombieCountMultiplier: 0.8,
    zombieSpeedMultiplier: 1.0,
    lootMultiplier: 1.2,
    startingCurrency: 150,
    ammoMultiplier: 1.2,
    objective: { type: 'collect', waves: 4, target: 5 },
    mapSeed: 'CAMP02',
    recommendedClass: 'scout',
    storyKey: 'campaign.supply_run.story',
    bonusObjective: {
      type: 'speed_clear',
      reward: 200,
      descKey: 'campaign.bonus.speed_clear',
    },
  },
  {
    id: 'the_barricade',
    number: 3,
    act: 2,
    zombieHpMultiplier: 1.0,
    zombieCountMultiplier: 1.0,
    zombieSpeedMultiplier: 1.0,
    lootMultiplier: 1.0,
    startingCurrency: 300,
    ammoMultiplier: 1.0,
    objective: { type: 'protect', waves: 5 },
    mapSeed: 'CAMP03',
    recommendedClass: 'engineer',
    storyKey: 'campaign.the_barricade.story',
    bonusObjective: {
      type: 'no_damage_wave',
      reward: 250,
      descKey: 'campaign.bonus.no_damage_wave',
    },
  },
  {
    id: 'clear_the_path',
    number: 4,
    act: 2,
    zombieHpMultiplier: 0.7,
    zombieCountMultiplier: 1.5,
    zombieSpeedMultiplier: 1.1,
    lootMultiplier: 0.8,
    startingCurrency: 100,
    ammoMultiplier: 0.8,
    objective: { type: 'killQuota', waves: 4, target: 100 },
    mapSeed: 'CAMP04',
    recommendedClass: 'demolitions',
    storyKey: 'campaign.clear_the_path.story',
    bonusObjective: {
      type: 'kill_type',
      zombieType: 'tank',
      target: 3,
      reward: 300,
      descKey: 'campaign.bonus.kill_tanks',
    },
  },
  {
    id: 'the_hive',
    number: 5,
    act: 3,
    zombieHpMultiplier: 1.3,
    zombieCountMultiplier: 1.0,
    zombieSpeedMultiplier: 1.0,
    lootMultiplier: 1.0,
    startingCurrency: 500,
    ammoMultiplier: 1.0,
    objective: { type: 'boss', waves: 5, bossType: 'necromancer' },
    mapSeed: 'CAMP05',
    recommendedClass: 'soldier',
    storyKey: 'campaign.the_hive.story',
    bonusObjective: {
      type: 'no_damage_wave',
      reward: 300,
      descKey: 'campaign.bonus.no_damage_wave',
    },
  },
  {
    id: 'last_stand',
    number: 6,
    act: 3,
    zombieHpMultiplier: 1.5,
    zombieCountMultiplier: 1.3,
    zombieSpeedMultiplier: 1.2,
    lootMultiplier: 0.7,
    startingCurrency: 200,
    ammoMultiplier: 0.7,
    objective: { type: 'survive', waves: 7 },
    mapSeed: 'CAMP06',
    recommendedClass: 'medic',
    storyKey: 'campaign.last_stand.story',
    bonusObjective: {
      type: 'speed_clear',
      reward: 350,
      descKey: 'campaign.bonus.speed_clear',
    },
  },
  {
    // The finale. The necromancer of mission 5 is re-framed as a guardian at the
    // edge of the nest; this is the nest itself.
    id: 'the_swarm',
    number: 7,
    act: 3,
    zombieHpMultiplier: 1.4,
    zombieCountMultiplier: 1.2,
    zombieSpeedMultiplier: 1.1,
    lootMultiplier: 1.0,
    startingCurrency: 600,
    ammoMultiplier: 1.2,
    objective: { type: 'boss', waves: 6, bossType: 'hivemind' },
    mapSeed: 'CAMP07',
    recommendedClass: 'demolitions',
    storyKey: 'campaign.the_swarm.story',
    bonusObjective: {
      // Hive Mind phase 3 spawns fast minions, so this falls out of the fight
      // organically instead of asking for a detour.
      type: 'kill_type',
      zombieType: 'fast',
      target: 15,
      reward: 400,
      descKey: 'campaign.bonus.kill_fast',
    },
  },
] as const;

/** Get mission by ID. */
export function getMission(id: string): CampaignMission | undefined {
  return CAMPAIGN_MISSIONS.find((m) => m.id === id);
}

/** Get mission by 1-indexed number. */
export function getMissionByNumber(num: number): CampaignMission | undefined {
  return CAMPAIGN_MISSIONS.find((m) => m.number === num);
}
