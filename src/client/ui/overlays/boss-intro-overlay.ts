/**
 * BossIntroOverlay — cinematic boss introduction:
 * letterbox bars slide in (150 ms) → short fullscreen video (3–5 s,
 * skippable via click/any key, hard timeout 5.5 s) + boss roar →
 * name card (1.5 s) → letterbox out.
 *
 * Fallbacks (reduced-motion, missing video file, `zk-boss-cinematics` off):
 * a cosmetic letterbox pulse only — `onDone` fires immediately and the
 * existing splash banner announces the boss as before.
 *
 * SP: triggered from triggerReady() BEFORE markReady() — the ready click is
 * the autoplay gesture and the wave waits for the video.
 * MP: triggered on the synthetic boss:spawned with a 4 s auto-skip (the
 * server does not wait for cinematics).
 */

import { t } from '../../i18n/translator';

const VIDEO_PATHS: Record<string, string> = {
  brute: '/videos/boss-intro-brute.mp4',
  necromancer: '/videos/boss-intro-necromancer.mp4',
  hivemind: '/videos/boss-intro-hivemind.mp4',
};

const LETTERBOX_OUT_MS = 200;
const NAME_CARD_MS = 1500;
const HARD_TIMEOUT_MS = 5500;
const FALLBACK_PULSE_MS = 1200;

export class BossIntroOverlay {
  /** Blob URLs of successfully preloaded intro videos, per boss type. */
  private readonly blobUrls = new Map<string, string>();
  /** Boss types whose video failed to load — permanent fallback. */
  private readonly missing = new Set<string>();
  private playing = false;
  private root: HTMLDivElement | null = null;
  private abort: AbortController | null = null;
  private readonly timeouts: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly playRoar: () => void) {}

  /** Cinematics are on unless disabled in settings or reduced motion is set. */
  static isEnabled(): boolean {
    if (localStorage.getItem('zk-boss-cinematics') === 'false') return false;
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return false;
    }
    return true;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** True when play() will actually show a video for this boss type. */
  willPlayVideo(bossType: string): boolean {
    return BossIntroOverlay.isEnabled() && this.blobUrls.has(bossType);
  }

  /** Fetch the intro video into a blob URL cache (call during PREP). */
  preload(bossType: string): void {
    if (this.blobUrls.has(bossType) || this.missing.has(bossType)) return;
    if (!BossIntroOverlay.isEnabled()) return;

    const path = VIDEO_PATHS[bossType];
    if (!path) {
      this.missing.add(bossType);
      return;
    }

    fetch(path)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
        return res.blob();
      })
      .then((blob) => {
        this.blobUrls.set(bossType, URL.createObjectURL(blob));
      })
      .catch(() => {
        this.missing.add(bossType);
      });
  }

  /**
   * Play the intro sequence. `onDone` fires exactly once — immediately on
   * the fallback path, after the name card otherwise.
   * @param autoSkipMs - Force-skip the video after this many ms (MP).
   */
  play(bossType: string, onDone: () => void, autoSkipMs?: number): void {
    if (this.playing) return; // Re-entry guard (R-key spam) — first run wins

    const blobUrl = this.blobUrls.get(bossType);
    if (!BossIntroOverlay.isEnabled() || blobUrl === undefined) {
      // Fallback: cosmetic letterbox pulse, the splash banner does the rest
      this.showLetterboxPulse();
      onDone();
      return;
    }

    this.playing = true;
    this.abort = new AbortController();
    const { signal } = this.abort;

    const root = document.createElement('div');
    root.className = 'boss-intro-root';
    root.innerHTML = `
      <div class="boss-intro-bar boss-intro-bar-top"></div>
      <div class="boss-intro-bar boss-intro-bar-bottom"></div>
      <div class="boss-intro-skip">${t('boss.intro.skip')}</div>
    `;
    document.body.appendChild(root);
    this.root = root;

    const video = document.createElement('video');
    video.className = 'boss-intro-video';
    video.muted = true;
    video.setAttribute('playsinline', '');
    video.src = blobUrl;
    root.insertBefore(video, root.firstChild);

    this.playRoar();

    let videoEnded = false;
    const endVideo = (): void => {
      if (videoEnded) return;
      videoEnded = true;
      this.abort?.abort();
      try {
        video.pause();
      } catch {
        // jsdom / teardown race — pausing is best-effort
      }
      video.remove();
      this.showNameCard(bossType, onDone);
    };

    video.addEventListener('ended', endVideo, { signal });
    document.addEventListener('pointerdown', endVideo, { signal, capture: true });
    document.addEventListener('keydown', endVideo, { signal, capture: true });
    this.schedule(endVideo, autoSkipMs ?? HARD_TIMEOUT_MS);

    try {
      const playPromise = video.play();
      // Autoplay rejection (no gesture) → skip straight to the name card
      playPromise.catch(endVideo);
    } catch {
      endVideo();
    }
  }

  /**
   * Abort an active playback without firing onDone (quit to menu, game over).
   * The preload cache survives — the next boss wave reuses it.
   */
  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    for (const timeoutId of this.timeouts) clearTimeout(timeoutId);
    this.timeouts.length = 0;
    this.root?.remove();
    this.root = null;
    this.playing = false;
  }

  /** Remove everything including the preload cache (full teardown). */
  destroy(): void {
    this.cancel();
    for (const url of this.blobUrls.values()) URL.revokeObjectURL(url);
    this.blobUrls.clear();
    this.missing.clear();
  }

  private showNameCard(bossType: string, onDone: () => void): void {
    const root = this.root;
    if (!root) {
      this.playing = false;
      onDone();
      return;
    }

    const card = document.createElement('div');
    card.className = 'boss-intro-namecard';
    card.innerHTML = `
      <div class="boss-intro-name">${t(`boss.${bossType}.name`)}</div>
      <div class="boss-intro-subtitle">${t(`boss.${bossType}.awakens`)}</div>
    `;
    root.querySelector('.boss-intro-skip')?.remove();
    root.appendChild(card);

    this.schedule(() => {
      root.classList.add('boss-intro-closing');
      this.schedule(() => {
        root.remove();
        this.root = null;
        this.playing = false;
        onDone();
      }, LETTERBOX_OUT_MS);
    }, NAME_CARD_MS);
  }

  /** Cosmetic letterbox in/out without blocking the game (fallback path). */
  private showLetterboxPulse(): void {
    const pulse = document.createElement('div');
    pulse.className = 'boss-intro-root';
    pulse.innerHTML = `
      <div class="boss-intro-bar boss-intro-bar-top"></div>
      <div class="boss-intro-bar boss-intro-bar-bottom"></div>
    `;
    document.body.appendChild(pulse);
    this.schedule(() => {
      pulse.classList.add('boss-intro-closing');
      this.schedule(() => {
        pulse.remove();
      }, LETTERBOX_OUT_MS);
    }, FALLBACK_PULSE_MS);
  }

  private schedule(fn: () => void, ms: number): void {
    this.timeouts.push(setTimeout(fn, ms));
  }
}
