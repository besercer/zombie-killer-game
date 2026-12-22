import { describe, expect, it } from 'vitest';

import { getDamageStage } from './barricade-renderer';

describe('getDamageStage', () => {
  const maxHp = 100;

  it('returns intact at full HP', () => {
    expect(getDamageStage(100, maxHp)).toBe('intact');
  });

  it('returns intact at 66% HP', () => {
    expect(getDamageStage(66, maxHp)).toBe('intact');
  });

  it('returns damaged at 65% HP', () => {
    expect(getDamageStage(65, maxHp)).toBe('damaged');
  });

  it('returns damaged at 33% HP', () => {
    expect(getDamageStage(33, maxHp)).toBe('damaged');
  });

  it('returns critical at 32% HP', () => {
    expect(getDamageStage(32, maxHp)).toBe('critical');
  });

  it('returns critical at 1% HP', () => {
    expect(getDamageStage(1, maxHp)).toBe('critical');
  });

  it('returns destroyed at 0 HP', () => {
    expect(getDamageStage(0, maxHp)).toBe('destroyed');
  });

  it('returns destroyed at negative HP', () => {
    expect(getDamageStage(-5, maxHp)).toBe('destroyed');
  });

  it('works with different maxHp values', () => {
    expect(getDamageStage(200, 200)).toBe('intact');
    expect(getDamageStage(100, 200)).toBe('damaged');
    expect(getDamageStage(50, 200)).toBe('critical');
    expect(getDamageStage(0, 200)).toBe('destroyed');
  });
});
