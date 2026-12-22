import { describe, it, expect } from 'vitest';

import { makeBossState } from '../components/boss-state-fixture';

import {
  buildBossVisual,
  CHARGE_MAX_DISTANCE,
  SUMMON_PAUSE_MS,
  SUMMON_RING_RADIUS,
  TELEPORT_WINDUP_MS,
} from './boss-visual-state';

const POS = { x: 100, y: 200 };
const SIZE = 40;

describe('buildBossVisual', () => {
  it('carries entity id, boss type, ai phase and enrage flag', () => {
    const boss = makeBossState({ enraged: true });
    const visual = buildBossVisual(7, 'brute', boss, POS, SIZE);

    expect(visual.entityId).toBe(7);
    expect(visual.bossType).toBe('brute');
    expect(visual.aiPhase).toBe('PURSUE');
    expect(visual.enraged).toBe(true);
  });

  it('has no telegraph in PURSUE/CHARGE/RECOVER', () => {
    for (const aiPhase of ['PURSUE', 'CHARGE', 'RECOVER'] as const) {
      const visual = buildBossVisual(1, 'brute', makeBossState({ aiPhase }), POS, SIZE);
      expect(visual.telegraph).toBeNull();
    }
  });

  it('includes hivemindPhase only for the hivemind', () => {
    const boss = makeBossState({ hivemindPhase: 2 });
    expect(buildBossVisual(1, 'hivemind', boss, POS, SIZE).hivemindPhase).toBe(2);
    expect(buildBossVisual(1, 'brute', boss, POS, SIZE).hivemindPhase).toBeUndefined();
  });

  it('maps SLAM_WINDUP to a slam telegraph with countdown progress', () => {
    // phaseTimer counts DOWN: 250ms left of 1000ms windup → progress 0.75
    const boss = makeBossState({ aiPhase: 'SLAM_WINDUP', phaseTimer: 250 });
    const telegraph = buildBossVisual(1, 'brute', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('slam');
    expect(telegraph?.progress).toBeCloseTo(0.75, 5);
    expect(telegraph?.radius).toBe(120);
    expect(telegraph?.x).toBe(100);
    expect(telegraph?.y).toBe(200);
  });

  it('maps SHOCKWAVE_WINDUP to a shockwave telegraph with the shockwave radius', () => {
    const boss = makeBossState({ aiPhase: 'SHOCKWAVE_WINDUP', phaseTimer: 400 });
    const telegraph = buildBossVisual(1, 'hivemind', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('shockwave');
    expect(telegraph?.progress).toBeCloseTo(0.5, 5); // 400 of 800ms left
    expect(telegraph?.radius).toBe(140);
  });

  it('maps CHARGE_WINDUP to a charge lane with locked direction', () => {
    const boss = makeBossState({
      aiPhase: 'CHARGE_WINDUP',
      phaseTimer: 200,
      chargeVx: 0.6,
      chargeVy: 0.8,
    });
    const telegraph = buildBossVisual(1, 'brute', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('charge');
    expect(telegraph?.progress).toBeCloseTo(0.75, 5); // 200 of 800ms left
    expect(telegraph?.dirX).toBeCloseTo(0.6, 5);
    expect(telegraph?.dirY).toBeCloseTo(0.8, 5);
    expect(telegraph?.length).toBe(CHARGE_MAX_DISTANCE);
    expect(telegraph?.width).toBe(2 * (SIZE + 8));
  });

  it('maps TENTACLE_WINDUP to a tentacle telegraph with the pending points', () => {
    const boss = makeBossState({
      aiPhase: 'TENTACLE_WINDUP',
      phaseTimer: 750,
      pendingTentacles: [
        { x: 10, y: 20, radius: 80 },
        { x: 30, y: 40, radius: 80 },
      ],
    });
    const telegraph = buildBossVisual(1, 'hivemind', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('tentacle');
    expect(telegraph?.progress).toBeCloseTo(0.5, 5); // 750 of 1500ms left
    expect(telegraph?.points).toEqual([
      { x: 10, y: 20, radius: 80 },
      { x: 30, y: 40, radius: 80 },
    ]);
  });

  it('copies pending points so later AI mutation does not leak into the descriptor', () => {
    const pending = [{ x: 10, y: 20, radius: 80 }];
    const boss = makeBossState({ aiPhase: 'TENTACLE_WINDUP', phaseTimer: 750, pendingTentacles: pending });
    const telegraph = buildBossVisual(1, 'hivemind', boss, POS, SIZE).telegraph;

    const firstPending = pending[0];
    if (firstPending) firstPending.x = 999;
    expect(telegraph?.points?.[0]?.x).toBe(10);
  });

  it('maps SUMMON to a summon ring telegraph', () => {
    const boss = makeBossState({ aiPhase: 'SUMMON', phaseTimer: SUMMON_PAUSE_MS / 2 });
    const telegraph = buildBossVisual(1, 'necromancer', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('summon');
    expect(telegraph?.progress).toBeCloseTo(0.5, 5);
    expect(telegraph?.radius).toBe(SUMMON_RING_RADIUS);
  });

  it('maps TELEPORT to a teleport telegraph with the poison radius', () => {
    const boss = makeBossState({ aiPhase: 'TELEPORT', phaseTimer: TELEPORT_WINDUP_MS });
    const telegraph = buildBossVisual(1, 'hivemind', boss, POS, SIZE).telegraph;

    expect(telegraph?.kind).toBe('teleport');
    expect(telegraph?.progress).toBeCloseTo(0, 5); // Windup just started
    expect(telegraph?.radius).toBe(120); // poisonRadius
  });

  it('exposes phaseShiftProgress during PHASE_SHIFT (drives invuln transparency)', () => {
    const boss = makeBossState({ aiPhase: 'PHASE_SHIFT', phaseTimer: 250 }); // 250 of 500ms left
    const visual = buildBossVisual(1, 'necromancer', boss, POS, SIZE);

    expect(visual.phaseShiftProgress).toBeCloseTo(0.5, 5);
    expect(visual.telegraph).toBeNull(); // Phase shift has no ground telegraph
  });

  it('has no phaseShiftProgress outside PHASE_SHIFT', () => {
    const visual = buildBossVisual(1, 'necromancer', makeBossState(), POS, SIZE);
    expect(visual.phaseShiftProgress).toBeUndefined();
  });

  it('clamps progress to [0, 1] even with out-of-range timers', () => {
    const overshoot = makeBossState({ aiPhase: 'SLAM_WINDUP', phaseTimer: -50 });
    expect(buildBossVisual(1, 'brute', overshoot, POS, SIZE).telegraph?.progress).toBe(1);

    const preStart = makeBossState({ aiPhase: 'SLAM_WINDUP', phaseTimer: 5000 });
    expect(buildBossVisual(1, 'brute', preStart, POS, SIZE).telegraph?.progress).toBe(0);
  });

  it('converts tentacle and poison zones to hazards with remaining lifetime fraction', () => {
    const boss = makeBossState({
      tentacles: [{ x: 1, y: 2, radius: 80, damageTimer: 0, lifetime: 2500 }],
      poisonClouds: [{ x: 3, y: 4, radius: 120, damageTimer: 0, lifetime: 1000 }],
    });
    const { hazards } = buildBossVisual(1, 'hivemind', boss, POS, SIZE);

    expect(hazards).toHaveLength(2);
    const tentacle = hazards.find((h) => h.kind === 'tentacle');
    const poison = hazards.find((h) => h.kind === 'poison');
    expect(tentacle?.remaining).toBeCloseTo(0.5, 5); // 2500 of 5000ms
    expect(tentacle?.radius).toBe(80);
    expect(poison?.remaining).toBeCloseTo(0.25, 5); // 1000 of 4000ms
    expect(poison?.x).toBe(3);
  });

  it('returns an empty hazards array when no zones are active', () => {
    const { hazards } = buildBossVisual(1, 'brute', makeBossState(), POS, SIZE);
    expect(hazards).toEqual([]);
  });
});
