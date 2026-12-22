import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignState } from './campaign-state';

// Mock localStorage
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => { store.set(key, val); },
  removeItem: (key: string) => { store.delete(key); },
});

beforeEach(() => {
  store.clear();
});

describe('CampaignState', () => {
  describe('initial state', () => {
    it('has no completed missions initially', () => {
      const state = new CampaignState();
      expect(state.completedMissions).toEqual([]);
    });

    it('is not active initially', () => {
      const state = new CampaignState();
      expect(state.isActive).toBe(false);
    });

    it('has no active mission', () => {
      const state = new CampaignState();
      expect(state.mission).toBeNull();
    });
  });

  describe('mission unlocking', () => {
    it('first mission is always unlocked', () => {
      const state = new CampaignState();
      expect(state.isUnlocked('ground_zero')).toBe(true);
    });

    it('second mission is locked until first is completed', () => {
      const state = new CampaignState();
      expect(state.isUnlocked('supply_run')).toBe(false);
      state.completeMission('ground_zero');
      expect(state.isUnlocked('supply_run')).toBe(true);
    });

    it('returns false for unknown mission ID', () => {
      const state = new CampaignState();
      expect(state.isUnlocked('nonexistent')).toBe(false);
    });
  });

  describe('mission completion', () => {
    it('marks mission as completed', () => {
      const state = new CampaignState();
      state.completeMission('ground_zero');
      expect(state.isCompleted('ground_zero')).toBe(true);
    });

    it('does not duplicate completed missions', () => {
      const state = new CampaignState();
      state.completeMission('ground_zero');
      state.completeMission('ground_zero');
      expect(state.completedMissions).toEqual(['ground_zero']);
    });

    it('persists to localStorage', () => {
      const state = new CampaignState();
      state.completeMission('ground_zero');
      // Create new instance — should load from localStorage
      const state2 = new CampaignState();
      expect(state2.isCompleted('ground_zero')).toBe(true);
    });

    it('detects full campaign completion', () => {
      const state = new CampaignState();
      expect(state.isCampaignComplete).toBe(false);
      state.completeMission('ground_zero');
      state.completeMission('supply_run');
      state.completeMission('the_barricade');
      state.completeMission('clear_the_path');
      state.completeMission('the_hive');
      state.completeMission('last_stand');
      state.completeMission('the_swarm');
      expect(state.isCampaignComplete).toBe(true);
    });
  });

  describe('active mission', () => {
    it('starts a mission', () => {
      const state = new CampaignState();
      const mission = { id: 'ground_zero', number: 1, objective: { type: 'survive' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isActive).toBe(true);
      expect(state.mission?.id).toBe('ground_zero');
    });

    it('clears active mission', () => {
      const state = new CampaignState();
      const mission = { id: 'ground_zero', number: 1, objective: { type: 'survive' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      state.clearMission();
      expect(state.isActive).toBe(false);
      expect(state.mission).toBeNull();
    });
  });

  describe('survive objective', () => {
    it('is not met before enough waves', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'survive' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(3)).toBe(false);
    });

    it('is met after all waves survived', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'survive' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(4)).toBe(true);
    });
  });

  describe('killQuota objective', () => {
    it('tracks kill count', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'killQuota' as const, waves: 4, target: 5 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(1)).toBe(false);
      for (let i = 0; i < 5; i++) {
        state.notifyKill();
      }
      expect(state.isObjectiveMet(1)).toBe(true);
    });

    it('reports progress', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'killQuota' as const, waves: 4, target: 10 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      state.notifyKill();
      state.notifyKill();
      state.notifyKill();
      expect(state.getProgress()).toBeCloseTo(0.3);
    });
  });

  describe('collect objective', () => {
    it('tracks item collection', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'collect' as const, waves: 4, target: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(1)).toBe(false);
      state.notifyItemCollected();
      state.notifyItemCollected();
      state.notifyItemCollected();
      expect(state.isObjectiveMet(1)).toBe(true);
    });
  });

  describe('boss objective', () => {
    it('tracks boss defeat', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'boss' as const, waves: 5 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(1)).toBe(false);
      state.notifyBossDefeated();
      expect(state.isObjectiveMet(1)).toBe(true);
    });
  });

  describe('protect objective', () => {
    it('passes if waves survived without all barricades destroyed', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'protect' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.isObjectiveMet(4)).toBe(true);
    });

    it('fails if all barricades destroyed', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'protect' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      state.notifyAllBarricadesDestroyed();
      expect(state.isObjectiveFailed()).toBe(true);
      expect(state.isObjectiveMet(4)).toBe(false);
    });
  });

  describe('objective status', () => {
    it('returns null for survive objectives', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'survive' as const, waves: 3 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      expect(state.getObjectiveStatus()).toBeNull();
    });

    it('returns status for killQuota objectives', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'killQuota' as const, waves: 4, target: 50 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      state.notifyKill();
      const status = state.getObjectiveStatus();
      expect(status).toEqual({ label: 'kills', current: 1, target: 50 });
    });

    it('returns status for collect objectives', () => {
      const state = new CampaignState();
      const mission = { id: 'test', number: 1, objective: { type: 'collect' as const, waves: 4, target: 5 } } as Parameters<typeof state.startMission>[0];
      state.startMission(mission);
      state.notifyItemCollected();
      state.notifyItemCollected();
      const status = state.getObjectiveStatus();
      expect(status).toEqual({ label: 'collect', current: 2, target: 5 });
    });
  });
});
