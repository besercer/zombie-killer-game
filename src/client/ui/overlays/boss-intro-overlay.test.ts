// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

import { BossIntroOverlay } from './boss-intro-overlay';

function stubMatchMedia(reducedMotion: boolean): void {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: reducedMotion })));
  window.matchMedia = vi.fn(() => ({ matches: reducedMotion })) as unknown as typeof window.matchMedia;
}

describe('BossIntroOverlay', () => {
  let overlay: BossIntroOverlay;
  let roarCount: number;

  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    stubMatchMedia(false);
    vi.useFakeTimers();
    roarCount = 0;
    overlay = new BossIntroOverlay(() => { roarCount += 1; });
  });

  afterEach(() => {
    overlay.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('isEnabled', () => {
    it('is enabled by default', () => {
      expect(BossIntroOverlay.isEnabled()).toBe(true);
    });

    it('is disabled via the zk-boss-cinematics setting', () => {
      localStorage.setItem('zk-boss-cinematics', 'false');
      expect(BossIntroOverlay.isEnabled()).toBe(false);
    });

    it('is disabled under prefers-reduced-motion', () => {
      stubMatchMedia(true);
      expect(BossIntroOverlay.isEnabled()).toBe(false);
    });
  });

  describe('preload', () => {
    it('marks the boss type as missing when the fetch fails', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));

      overlay.preload('brute');
      await vi.runAllTimersAsync();

      expect(overlay.willPlayVideo('brute')).toBe(false);
    });

    it('caches a blob URL on success', async () => {
      const blob = new Blob(['x'], { type: 'video/mp4' });
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }));
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: vi.fn(() => 'blob:mock-url'),
        revokeObjectURL: vi.fn(),
      });

      overlay.preload('brute');
      await vi.runAllTimersAsync();

      expect(overlay.willPlayVideo('brute')).toBe(true);
    });

    it('does not fetch when cinematics are disabled', () => {
      localStorage.setItem('zk-boss-cinematics', 'false');
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      overlay.preload('brute');

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('marks unknown boss types as missing without fetching', () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);

      overlay.preload('unknown-boss');

      expect(fetchMock).not.toHaveBeenCalled();
      expect(overlay.willPlayVideo('unknown-boss')).toBe(false);
    });
  });

  describe('play — fallback path (no video)', () => {
    it('fires onDone immediately and shows only a cosmetic letterbox pulse', () => {
      let done = false;
      overlay.play('brute', () => { done = true; });

      expect(done).toBe(true); // Wave start is NOT blocked
      expect(overlay.isPlaying).toBe(false);
      expect(document.querySelector('.boss-intro-root')).not.toBeNull();
      expect(document.querySelector('.boss-intro-video')).toBeNull();
      expect(roarCount).toBe(0); // No roar without a video

      // Pulse cleans itself up
      vi.advanceTimersByTime(2000);
      expect(document.querySelector('.boss-intro-root')).toBeNull();
    });
  });

  describe('play — video path', () => {
    beforeEach(async () => {
      const blob = new Blob(['x'], { type: 'video/mp4' });
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }));
      vi.stubGlobal('URL', {
        ...URL,
        createObjectURL: vi.fn(() => 'blob:mock-url'),
        revokeObjectURL: vi.fn(),
      });
      // jsdom has no real video playback — resolve play() so the video "runs"
      Object.defineProperty(HTMLMediaElement.prototype, 'play', {
        configurable: true,
        value: vi.fn().mockResolvedValue(undefined),
      });
      Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
        configurable: true,
        value: vi.fn(),
      });
      overlay.preload('brute');
      await vi.runAllTimersAsync();
    });

    it('mounts letterbox, video, skip hint and plays the roar', () => {
      overlay.play('brute', () => { /* not asserted here */ });

      expect(overlay.isPlaying).toBe(true);
      expect(document.querySelector('.boss-intro-video')).not.toBeNull();
      expect(document.querySelectorAll('.boss-intro-bar')).toHaveLength(2);
      expect(document.querySelector('.boss-intro-skip')).not.toBeNull();
      expect(roarCount).toBe(1);
    });

    it('skips to the name card on keydown, then finishes with onDone', () => {
      let done = false;
      overlay.play('brute', () => { done = true; });

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      expect(document.querySelector('.boss-intro-video')).toBeNull();
      expect(document.querySelector('.boss-intro-namecard')).not.toBeNull();
      expect(done).toBe(false); // Name card still showing

      vi.advanceTimersByTime(1500 + 200 + 50); // Name card + letterbox out
      expect(done).toBe(true);
      expect(overlay.isPlaying).toBe(false);
      expect(document.querySelector('.boss-intro-root')).toBeNull();
    });

    it('hard-skips after the auto-skip timeout (MP path)', () => {
      let done = false;
      overlay.play('brute', () => { done = true; }, 4000);

      vi.advanceTimersByTime(4000);
      expect(document.querySelector('.boss-intro-namecard')).not.toBeNull();

      vi.advanceTimersByTime(1800);
      expect(done).toBe(true);
    });

    it('ignores re-entry while already playing (first onDone wins)', () => {
      let firstDone = 0;
      let secondDone = 0;
      overlay.play('brute', () => { firstDone += 1; });
      overlay.play('brute', () => { secondDone += 1; });

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
      vi.advanceTimersByTime(2000);

      expect(firstDone).toBe(1);
      expect(secondDone).toBe(0);
    });

    it('cancel() removes the overlay without firing onDone', () => {
      let done = false;
      overlay.play('brute', () => { done = true; });

      overlay.cancel();
      vi.advanceTimersByTime(10000);

      expect(done).toBe(false);
      expect(overlay.isPlaying).toBe(false);
      expect(document.querySelector('.boss-intro-root')).toBeNull();
      // Preload cache survives a cancel
      expect(overlay.willPlayVideo('brute')).toBe(true);
    });
  });
});
