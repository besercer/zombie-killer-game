// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';

import { RoomManager } from './room-manager.js';

describe('RoomManager spectator support', () => {
  let rm: RoomManager;

  beforeEach(() => {
    rm = new RoomManager(60_000);
  });

  it('addSpectator adds to room', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    const result = rm.addSpectator(room.code, 'spec1', 'Viewer1');
    expect(result).not.toBeNull();
    expect(result?.spectators.size).toBe(1);
    expect(result?.spectators.get('spec1')).toBe('Viewer1');
  });

  it('addSpectator returns null for non-existent room', () => {
    const result = rm.addSpectator('ZZZZZZ', 'spec1', 'Viewer1');
    expect(result).toBeNull();
  });

  it('addSpectator enforces MAX_SPECTATORS=4 limit', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'A');
    rm.addSpectator(room.code, 'spec2', 'B');
    rm.addSpectator(room.code, 'spec3', 'C');
    rm.addSpectator(room.code, 'spec4', 'D');
    const result = rm.addSpectator(room.code, 'spec5', 'E');
    expect(result).toBeNull();
    expect(room.spectators.size).toBe(4);
  });

  it('removeSpectator removes from room', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'Viewer1');
    const result = rm.removeSpectator('spec1');
    expect(result).not.toBeNull();
    expect(room.spectators.size).toBe(0);
  });

  it('removeSpectator returns null for unknown spectator', () => {
    const result = rm.removeSpectator('unknown-id');
    expect(result).toBeNull();
  });

  it('isSpectator returns true for spectators', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'Viewer1');
    expect(rm.isSpectator('spec1')).toBe(true);
    expect(rm.isSpectator('host1')).toBe(false);
  });

  it('isSpectator returns false for unknown socket', () => {
    expect(rm.isSpectator('totally-unknown')).toBe(false);
  });

  it('getSpectatorRoom returns the room', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'Viewer1');
    const found = rm.getSpectatorRoom('spec1');
    expect(found).not.toBeNull();
    expect(found?.code).toBe(room.code);
  });

  it('getSpectatorRoom returns null for non-spectator', () => {
    expect(rm.getSpectatorRoom('random')).toBeNull();
  });

  it('toLobbyState includes spectatorCount', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'Viewer1');
    const state = rm.toLobbyState(room);
    expect(state.spectatorCount).toBe(1);
  });

  it('toLobbyState shows spectatorCount=0 when no spectators', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    const state = rm.toLobbyState(room);
    expect(state.spectatorCount).toBe(0);
  });

  it('new room initializes spectators as empty Map', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    expect(room.spectators).toBeInstanceOf(Map);
    expect(room.spectators.size).toBe(0);
  });

  it('multiple spectators can watch same room', () => {
    const room = rm.createRoom('host1', 'Host');
    expect(room).not.toBeNull();
    if (!room) return;
    rm.addSpectator(room.code, 'spec1', 'Alpha');
    rm.addSpectator(room.code, 'spec2', 'Beta');
    expect(room.spectators.size).toBe(2);
    expect(rm.isSpectator('spec1')).toBe(true);
    expect(rm.isSpectator('spec2')).toBe(true);
  });
});
