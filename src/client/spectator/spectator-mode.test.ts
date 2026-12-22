import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// SpectatorMode uses window events; stub window before importing
describe('SpectatorMode', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('isFreeCam defaults to false', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    expect(sm.isFreeCam).toBe(false);
  });

  it('watchedIndex defaults to 0', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    expect(sm.watchedIndex).toBe(0);
  });

  it('getCameraTarget returns player position when following', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    const snapshot = {
      players: [{ x: 100, y: 200, id: 'p1' }],
    } as never;
    const pos = sm.getCameraTarget(snapshot);
    expect(pos.x).toBe(100);
    expect(pos.y).toBe(200);
  });

  it('getCameraTarget returns free-cam position when isFreeCam=true', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    sm.isFreeCam = true;
    sm.cameraX = 300;
    sm.cameraY = 400;
    const pos = sm.getCameraTarget(null);
    expect(pos.x).toBe(300);
    expect(pos.y).toBe(400);
  });

  it('getCameraTarget returns free-cam pos when snapshot is null', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    const pos = sm.getCameraTarget(null);
    expect(pos.x).toBe(0);
    expect(pos.y).toBe(0);
  });

  it('getCameraTarget clamps index to available players', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    // Only 1 player, but watchedIndex is 0 — should clamp to player 0
    const snapshot = {
      players: [{ x: 50, y: 60 }],
    } as never;
    const pos = sm.getCameraTarget(snapshot);
    expect(pos.x).toBe(50);
    expect(pos.y).toBe(60);
  });

  it('destroy clears key set', async () => {
    const { SpectatorMode } = await import('./spectator-mode.js');
    const sm = new SpectatorMode();
    sm.destroy();
    // Verify removeEventListener was called twice (keydown + keyup)
    expect((window.removeEventListener as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });
});
