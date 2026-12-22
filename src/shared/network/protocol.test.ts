import { describe, expect, it } from 'vitest';

import {
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_QUEUED_INPUTS,
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  ROOM_CODE_LENGTH,
  SNAPSHOT_INTERVAL,
} from './protocol';

describe('Network protocol constants', () => {
  it('SNAPSHOT_INTERVAL is 50ms (20Hz)', () => {
    expect(SNAPSHOT_INTERVAL).toBe(50);
  });

  it('MAX_PLAYERS is 4', () => {
    expect(MAX_PLAYERS).toBe(4);
  });

  it('ROOM_CODE_LENGTH is 6', () => {
    expect(ROOM_CODE_LENGTH).toBe(6);
  });

  it('NICKNAME_MIN_LENGTH is reasonable', () => {
    expect(NICKNAME_MIN_LENGTH).toBeGreaterThanOrEqual(1);
    expect(NICKNAME_MIN_LENGTH).toBeLessThanOrEqual(5);
  });

  it('NICKNAME_MAX_LENGTH allows meaningful names', () => {
    expect(NICKNAME_MAX_LENGTH).toBeGreaterThanOrEqual(10);
    expect(NICKNAME_MAX_LENGTH).toBeLessThanOrEqual(30);
  });

  it('DISCONNECT_GRACE_MS gives time to reconnect', () => {
    expect(DISCONNECT_GRACE_MS).toBeGreaterThanOrEqual(3000);
    expect(DISCONNECT_GRACE_MS).toBeLessThanOrEqual(10000);
  });

  it('MAX_QUEUED_INPUTS prevents flooding', () => {
    expect(MAX_QUEUED_INPUTS).toBeGreaterThan(0);
    expect(MAX_QUEUED_INPUTS).toBeLessThanOrEqual(20);
  });
});
