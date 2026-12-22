/* eslint-disable @typescript-eslint/unbound-method */
import { TILE_SIZE } from '@shared/constants';
import { describe, expect, it, vi } from 'vitest';

import type { AudioManager } from './audio-manager';
import { RoomAmbientManager } from './room-ambient-manager';

function mockAudio(): AudioManager {
  return { play: vi.fn() } as unknown as AudioManager;
}

function mockTileMap(roomType?: string) {
  return {
    getRoomAt: vi.fn().mockReturnValue(roomType ? { roomType } : undefined),
  } as never;
}

describe('RoomAmbientManager', () => {
  it('plays ambient sound after entering a room', () => {
    const audio = mockAudio();
    const ram = new RoomAmbientManager(audio, mockTileMap('storage'));

    // Simulate enough time for check interval + first sound delay
    const px = TILE_SIZE * 5 + 10; // somewhere inside a room
    const py = TILE_SIZE * 5 + 10;

    // First 500ms: room check fires
    ram.update(px, py, 500);
    // Advance enough for the first ambient sound (~40% of 3000ms min ≈ 1200ms)
    for (let i = 0; i < 100; i++) {
      ram.update(px, py, 50);
    }

    expect(audio.play).toHaveBeenCalledWith('ambient_drip');
  });

  it('switches sound when entering a different room type', () => {
    const audio = mockAudio();
    const tileMap = mockTileMap('lab');
    const ram = new RoomAmbientManager(audio, tileMap);

    const px = TILE_SIZE * 5 + 10;
    const py = TILE_SIZE * 5 + 10;

    // Enter lab
    ram.update(px, py, 500);
    for (let i = 0; i < 100; i++) {
      ram.update(px, py, 50);
    }
    expect(audio.play).toHaveBeenCalledWith('ambient_hum');

    // Switch to medbay
    (tileMap as { getRoomAt: ReturnType<typeof vi.fn> }).getRoomAt.mockReturnValue({ roomType: 'medbay' });
    vi.mocked(audio.play).mockClear();
    ram.update(px, py, 500);
    for (let i = 0; i < 50; i++) {
      ram.update(px, py, 50);
    }
    expect(audio.play).toHaveBeenCalledWith('ambient_drip');
  });

  it('plays wind in hallways (no room)', () => {
    const audio = mockAudio();
    const ram = new RoomAmbientManager(audio, mockTileMap(undefined));

    const px = TILE_SIZE * 2;
    const py = TILE_SIZE * 2;

    ram.update(px, py, 500);
    for (let i = 0; i < 200; i++) {
      ram.update(px, py, 50);
    }

    expect(audio.play).toHaveBeenCalledWith('ambient_wind');
  });

  it('does nothing when disabled', () => {
    const audio = mockAudio();
    const ram = new RoomAmbientManager(audio, mockTileMap('lab'));
    ram.setEnabled(false);

    ram.update(100, 100, 10000);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('reset clears room state', () => {
    const audio = mockAudio();
    const ram = new RoomAmbientManager(audio, mockTileMap('lab'));

    ram.update(100, 100, 500);
    ram.reset();

    // After reset, no current room type — needs another check cycle
    expect(audio.play).not.toHaveBeenCalled();
  });
});
