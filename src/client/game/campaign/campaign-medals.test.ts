// @vitest-environment jsdom
import { getMission, getMissionByNumber } from '@shared/config';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignState, type Medal } from './campaign-state';

/**
 * Medals + the v1→v2 migration (Phase 6).
 *
 * The migration is the risky half: v1 persisted `{ completed: string[] }` with
 * no version field. Treating a missing `version` as corrupt data would wipe the
 * campaign of every player who finished it before medals existed.
 */

const STORAGE_KEY = 'zk-campaign';

/** A mission with a kill_type bonus (mission 1: 20 × standard). */
const M1 = getMission('ground_zero');
/** A mission with a no_damage_wave bonus (mission 3). */
const M3 = getMission('the_barricade');
/** A mission with a speed_clear bonus (mission 2). */
const M2 = getMission('supply_run');

describe('campaign medals', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('awards bronze when the bonus objective is not met', () => {
    const state = new CampaignState();
    if (!M1) throw new Error('mission fixture missing');
    state.startMission(M1);

    expect(state.earnedMedal()).toBe('bronze');
  });

  it('awards silver when the bonus objective is met but damage was taken', () => {
    const state = new CampaignState();
    if (!M1) throw new Error('mission fixture missing');
    state.startMission(M1);

    for (let i = 0; i < (M1.bonusObjective?.target ?? 0); i++) state.notifyKill('standard');
    state.notifyDamageTaken();

    expect(state.isBonusObjectiveMet()).toBe(true);
    expect(state.earnedMedal()).toBe('silver');
  });

  it('awards gold for bonus objective met with no damage taken', () => {
    const state = new CampaignState();
    if (!M1) throw new Error('mission fixture missing');
    state.startMission(M1);

    for (let i = 0; i < (M1.bonusObjective?.target ?? 0); i++) state.notifyKill('standard');

    expect(state.earnedMedal()).toBe('gold');
  });

  it('counts only the requested zombie type toward kill_type', () => {
    const state = new CampaignState();
    if (!M1) throw new Error('mission fixture missing');
    state.startMission(M1);

    for (let i = 0; i < 50; i++) state.notifyKill('fast');

    expect(state.isBonusObjectiveMet()).toBe(false);
    expect(state.earnedMedal()).toBe('bronze');
  });

  it('resolves no_damage_wave from a perfect wave', () => {
    const state = new CampaignState();
    if (!M3) throw new Error('mission fixture missing');
    state.startMission(M3);
    expect(state.isBonusObjectiveMet()).toBe(false);

    state.notifyPerfectWave();

    expect(state.isBonusObjectiveMet()).toBe(true);
  });

  it('resolves speed_clear only once notified', () => {
    const state = new CampaignState();
    if (!M2) throw new Error('mission fixture missing');
    state.startMission(M2);
    expect(state.isBonusObjectiveMet()).toBe(false);

    state.notifySpeedClear();

    expect(state.isBonusObjectiveMet()).toBe(true);
  });

  it('caps a mission without a bonus objective at bronze', () => {
    const state = new CampaignState();
    // Every mission has a bonus after Phase 6, so synthesise one without.
    const noBonus = { ...(M1 as NonNullable<typeof M1>) };
    delete (noBonus as { bonusObjective?: unknown }).bonusObjective;
    state.startMission(noBonus);

    expect(state.isBonusObjectiveMet()).toBe(false);
    expect(state.earnedMedal()).toBe('bronze');
  });

  it('returns null outside a mission', () => {
    expect(new CampaignState().earnedMedal()).toBeNull();
  });

  it('clears all trackers on startMission', () => {
    const state = new CampaignState();
    if (!M1) throw new Error('mission fixture missing');
    state.startMission(M1);
    for (let i = 0; i < (M1.bonusObjective?.target ?? 0); i++) state.notifyKill('standard');
    state.notifyDamageTaken();
    expect(state.earnedMedal()).toBe('silver');

    state.startMission(M1);

    expect(state.hasTakenDamage).toBe(false);
    expect(state.isBonusObjectiveMet()).toBe(false);
    expect(state.earnedMedal()).toBe('bronze');
  });
});

describe('medal persistence — only upgrades', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const UPGRADES: [Medal, Medal, Medal][] = [
    // [stored, awarded, expected]
    ['bronze', 'silver', 'silver'],
    ['bronze', 'gold', 'gold'],
    ['silver', 'gold', 'gold'],
    ['silver', 'bronze', 'silver'],
    ['gold', 'bronze', 'gold'],
    ['gold', 'silver', 'gold'],
    ['bronze', 'bronze', 'bronze'],
    ['gold', 'gold', 'gold'],
  ];

  it.each(UPGRADES)('stored %s + awarded %s → %s', (stored, awarded, expected) => {
    const state = new CampaignState();
    state.awardMedal('ground_zero', stored);
    state.awardMedal('ground_zero', awarded);

    expect(state.getMedal('ground_zero')).toBe(expected);
  });

  it('returns null for a mission with no medal', () => {
    expect(new CampaignState().getMedal('ground_zero')).toBeNull();
  });

  it('survives a reload', () => {
    new CampaignState().awardMedal('ground_zero', 'gold');

    expect(new CampaignState().getMedal('ground_zero')).toBe('gold');
  });
});

describe('v1 → v2 migration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps completions from a real v1 payload and starts with no medals', () => {
    // Exactly what v1 wrote: no version, no medals.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      completed: ['ground_zero', 'supply_run', 'the_barricade'],
    }));

    const state = new CampaignState();

    expect(state.completedMissions).toEqual(['ground_zero', 'supply_run', 'the_barricade']);
    expect(state.getMedal('ground_zero')).toBeNull();
    expect(state.isCompleted('the_barricade')).toBe(true);
    // Unlocks still follow from completions — the migration must not lock a
    // returning player out of mission 4.
    expect(state.isUnlocked('clear_the_path')).toBe(true);
  });

  it('writes the version back so the next load is v2', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ completed: ['ground_zero'] }));

    const first = new CampaignState();
    first.awardMedal('ground_zero', 'silver');

    const raw = localStorage.getItem(STORAGE_KEY) ?? '{}';
    expect((JSON.parse(raw) as { version?: number }).version).toBe(2);
    expect(new CampaignState().getMedal('ground_zero')).toBe('silver');
  });

  it('drops medal values that are not a known medal', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 2,
      completed: ['ground_zero'],
      medals: { ground_zero: 'platinum', supply_run: 'gold', the_barricade: 42 },
    }));

    const state = new CampaignState();

    expect(state.getMedal('ground_zero')).toBeNull();
    expect(state.getMedal('supply_run')).toBe('gold');
    expect(state.getMedal('the_barricade')).toBeNull();
  });

  it('starts fresh on corrupted JSON without throwing', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');

    const state = new CampaignState();

    expect(state.completedMissions).toEqual([]);
  });

  it('starts fresh when completed is not an array', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, completed: 'nope' }));

    expect(new CampaignState().completedMissions).toEqual([]);
  });

  it('tolerates a v2 payload with no medals key', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, completed: ['ground_zero'] }));

    const state = new CampaignState();

    expect(state.completedMissions).toEqual(['ground_zero']);
    expect(state.getMedal('ground_zero')).toBeNull();
  });
});

describe('mission 7 (the_swarm)', () => {
  it('exists as the finale with a hivemind boss objective', () => {
    const m7 = getMissionByNumber(7);

    expect(m7?.id).toBe('the_swarm');
    expect(m7?.objective.type).toBe('boss');
    expect(m7?.objective.bossType).toBe('hivemind');
    expect(m7?.act).toBe(3);
    expect(m7?.mapSeed).toBe('CAMP07');
  });

  it('is only unlocked once mission 6 is done', () => {
    localStorage.clear();
    const state = new CampaignState();
    expect(state.isUnlocked('the_swarm')).toBe(false);

    state.completeMission('last_stand');

    expect(state.isUnlocked('the_swarm')).toBe(true);
  });

  it('makes the campaign incomplete until mission 7 is done', () => {
    localStorage.clear();
    const state = new CampaignState();
    for (const id of ['ground_zero', 'supply_run', 'the_barricade', 'clear_the_path', 'the_hive', 'last_stand']) {
      state.completeMission(id);
    }

    expect(state.isCampaignComplete).toBe(false);

    state.completeMission('the_swarm');

    expect(state.isCampaignComplete).toBe(true);
  });
});
