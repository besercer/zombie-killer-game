/**
 * Audio Manager — Web Audio API procedural sound engine.
 * Sound definitions live in ./synth-bank.ts (per ADR-0016).
 */

import { audioConfig } from '@shared/config';
import type { SoundEntry } from '@shared/config';

import type { SoundDef } from './synth-bank';
import { LOOP_DEFS, SYNTH_BANK } from './synth-bank';

/** All layers of a running loop. LFO nodes only exist for procedural loops. */
interface LoopLayerNodes {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  /** Base gain the layer was started with (intensity modulation scales from this). */
  baseVolume: number;
  lfo?: OscillatorNode;
  lfoGain?: GainNode;
}

interface LoopNodes {
  layers: LoopLayerNodes[];
  masterGain: GainNode;
  /** True when the loop plays a decoded audio file instead of procedural noise. */
  isFile: boolean;
}

/**
 * Audio manager using Web Audio API for procedural sound generation.
 *
 * Features:
 * - Multi-layer synthesis (attack transient + body + tail per sound)
 * - Anti-fatigue variation (±50 cent pitch, ±3dB volume on frequent sounds)
 * - Multi-layer ambient loops (wind + zombie murmur + tension drone)
 * - Cooldown system prevents overlapping rapid-fire sounds
 * - Handles browser autoplay policy (AudioContext unlocked on user gesture)
 */

/**
 * Music transition lengths, in seconds.
 *
 * Longer where the player has time to notice (the menu bed drifting in),
 * shorter where a wave is about to start and the music has to get out of the
 * way of the first shot.
 */
export const MUSIC_FADE_MENU_SEC = 1.5;
export const MUSIC_FADE_PREP_SEC = 1.0;
export const MUSIC_FADE_ACTIVE_SEC = 0.8;

export class AudioManager {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted = false;
  private masterVolume: number;
  private sfxVolume = 1;
  private musicVolume = 1;
  private cooldowns = new Map<string, number>();
  private loops = new Map<string, LoopNodes>();
  /** Decoded audio files keyed by URL. Populated lazily after unlock(). */
  private fileBuffers = new Map<string, AudioBuffer>();
  private filePreloadStarted = false;
  /** Round-robin cursor per sound ID for `files` variants. */
  private variantCursor = new Map<string, number>();

  constructor() {
    this.masterVolume = audioConfig.masterVolume;
    // Restore saved volumes from localStorage
    const savedMaster = localStorage.getItem('zk-volume-master');
    const savedSfx = localStorage.getItem('zk-volume-sfx');
    const savedMusic = localStorage.getItem('zk-volume-music');
    if (savedMaster !== null) this.masterVolume = parseFloat(savedMaster);
    if (savedSfx !== null) this.sfxVolume = parseFloat(savedSfx);
    if (savedMusic !== null) this.musicVolume = parseFloat(savedMusic);
  }

  /** Must be called on first user gesture to unlock AudioContext. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    this.ctx = new AudioContext();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(this.ctx.destination);

    // SFX sub-bus (one-shot sounds go here)
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;
    this.sfxGain.connect(this.masterGain);

    // Music sub-bus (ambient loops go here)
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicVolume;
    this.musicGain.connect(this.masterGain);

    this.noiseBuffer = this.createNoiseBuffer();
    void this.preloadFileAudio();
  }

  /**
   * Fetch + decode all file-based sounds declared in audio.json.
   * Runs once, after the AudioContext exists (browser gesture requirement).
   * Failures are logged and silently fall back to the procedural synth path.
   */
  private async preloadFileAudio(): Promise<void> {
    if (this.filePreloadStarted || !this.ctx) return;
    this.filePreloadStarted = true;
    const ctx = this.ctx;

    const urls = new Set<string>();
    for (const entry of Object.values(audioConfig.sounds)) {
      if (entry.files) entry.files.forEach((f) => urls.add(f));
      else if (entry.file) urls.add(entry.file);
    }

    await Promise.all(
      [...urls].map(async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${String(res.status)}`);
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.fileBuffers.set(url, buf);
        } catch (err) {
          console.warn(`[audio] file preload failed, using synth fallback: ${url}`, err);
        }
      }),
    );
  }

  /** Resolve the decoded buffer for a file-based entry (round-robin for variants). */
  private resolveFileBuffer(soundId: string, entry: SoundEntry): AudioBuffer | undefined {
    if (entry.files && entry.files.length > 0) {
      const cursor = this.variantCursor.get(soundId) ?? Math.floor(Math.random() * entry.files.length);
      this.variantCursor.set(soundId, (cursor + 1) % entry.files.length);
      const url = entry.files[cursor % entry.files.length];
      return url !== undefined ? this.fileBuffers.get(url) : undefined;
    }
    if (entry.file) return this.fileBuffers.get(entry.file);
    return undefined;
  }

  /** Whether the AudioContext has been created and is running. */
  get isUnlocked(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /** Play a sound by ID. Respects cooldown and mute state. Routes through SFX bus. */
  play(soundId: string): void {
    if (!this.ctx || !this.sfxGain) return;

    const entry = audioConfig.sounds[soundId] as SoundEntry | undefined;
    if (!entry) return;

    const fileBuffer = this.resolveFileBuffer(soundId, entry);
    const def = SYNTH_BANK[soundId];
    if (!fileBuffer && !def) return;

    // Check cooldown
    const now = performance.now();
    const lastPlayed = this.cooldowns.get(soundId) ?? 0;
    if (now - lastPlayed < entry.cooldownMs) return;
    this.cooldowns.set(soundId, now);

    if (fileBuffer) {
      this.playFileBuffer(fileBuffer, entry.volume, this.sfxGain);
    } else if (def) {
      this.synthesizeMultiLayer(def, entry.volume, this.sfxGain);
    }
  }

  /** Play a decoded audio file one-shot with anti-fatigue pitch/volume variation. */
  private playFileBuffer(buffer: AudioBuffer, baseVolume: number, destination: GainNode): void {
    if (!this.ctx) return;
    const ctx = this.ctx;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 1 + (Math.random() - 0.5) * 0.06;

    const gain = ctx.createGain();
    gain.gain.value = baseVolume * (0.9 + Math.random() * 0.2);

    source.connect(gain);
    gain.connect(destination);
    source.start();
  }

  /** Set muted state. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain) {
      this.masterGain.gain.value = muted ? 0 : this.masterVolume;
    }
  }

  /** Get current muted state. */
  get isMuted(): boolean {
    return this.muted;
  }

  /** Set master volume (0-1). Persists to localStorage. */
  setVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    localStorage.setItem('zk-volume-master', String(this.masterVolume));
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.value = this.masterVolume;
    }
  }

  /** Get current master volume (0-1). */
  getVolume(): number {
    return this.masterVolume;
  }

  /** Set SFX volume (0-1). Persists to localStorage. */
  setSfxVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume));
    localStorage.setItem('zk-volume-sfx', String(this.sfxVolume));
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.sfxVolume;
    }
  }

  /** Get current SFX volume (0-1). */
  getSfxVolume(): number {
    return this.sfxVolume;
  }

  /** Set music/ambient volume (0-1). Persists to localStorage. */
  setMusicVolume(volume: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    localStorage.setItem('zk-volume-music', String(this.musicVolume));
    if (this.musicGain) {
      this.musicGain.gain.value = this.musicVolume;
    }
  }

  /** Get current music volume (0-1). */
  getMusicVolume(): number {
    return this.musicVolume;
  }

  /**
   * Start an ambient loop by ID. No-op if already playing or unknown ID.
   * Routes through the Music bus.
   *
   * @param fadeInSec - Seconds to ramp up from silence. 0 starts at full
   *   volume, which is an audible seam when one track replaces another.
   */
  playLoop(loopId: string, fadeInSec = 0): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    if (this.loops.has(loopId)) return;

    // File-based music takes precedence over the procedural loop of the same ID
    const entry = audioConfig.sounds[loopId] as SoundEntry | undefined;
    if (entry?.loop) {
      const buffer = this.resolveFileBuffer(loopId, entry);
      if (buffer) {
        this.startFileLoop(loopId, buffer, entry.volume, fadeInSec);
        return;
      }
    }

    const def = LOOP_DEFS[loopId];
    if (!def) return;

    const ctx = this.ctx;
    const loopMaster = ctx.createGain();
    this.applyFadeIn(loopMaster, fadeInSec);
    loopMaster.connect(this.musicGain);

    const layerNodes: LoopLayerNodes[] = [];

    for (const layerDef of def.layers) {
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = layerDef.filterType ?? 'lowpass';
      filter.frequency.value = layerDef.filterFreq;
      if (layerDef.filterQ) {
        filter.Q.value = layerDef.filterQ;
      }

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = layerDef.lfoRate;

      const lfoGain = ctx.createGain();
      lfoGain.gain.value = layerDef.filterFreq * layerDef.lfoDepth;

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const gain = ctx.createGain();
      gain.gain.value = layerDef.volume;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(loopMaster);

      source.start();
      lfo.start();

      layerNodes.push({ source, filter, gain, baseVolume: layerDef.volume, lfo, lfoGain });
    }

    this.loops.set(loopId, { layers: layerNodes, masterGain: loopMaster, isFile: false });
  }

  /**
   * Start a decoded audio file as a seamless music loop.
   * Loop points are trimmed slightly to skip MP3 encoder padding
   * (prevents an audible click at the wrap point).
   */
  private startFileLoop(
    loopId: string,
    buffer: AudioBuffer,
    baseVolume: number,
    fadeInSec = 0,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;

    const loopMaster = ctx.createGain();
    this.applyFadeIn(loopMaster, fadeInSec);
    loopMaster.connect(this.musicGain);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (buffer.duration > 1) {
      source.loopStart = 0.05;
      source.loopEnd = buffer.duration - 0.05;
    }

    // Wide-open lowpass — exists so setMusicIntensity can darken/brighten file music
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 18000;

    const gain = ctx.createGain();
    gain.gain.value = baseVolume;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(loopMaster);
    source.start();

    this.loops.set(loopId, {
      layers: [{ source, filter, gain, baseVolume }],
      masterGain: loopMaster,
      isFile: true,
    });
  }

  /**
   * Ramp a loop's master gain up from silence.
   *
   * Starting at full volume is a hard seam whenever one track replaces
   * another — most audible on the menu → prep → wave transitions.
   */
  private applyFadeIn(loopMaster: GainNode, fadeInSec: number): void {
    if (!this.ctx || fadeInSec <= 0) {
      loopMaster.gain.value = 1;
      return;
    }
    const now = this.ctx.currentTime;
    loopMaster.gain.value = 0;
    loopMaster.gain.setValueAtTime(0, now);
    loopMaster.gain.linearRampToValueAtTime(1, now + fadeInSec);
  }

  /**
   * Swap one loop for another over `sec`, both directions at once.
   *
   * Sequential stop-then-start leaves a hole of silence as wide as the
   * fade-out; overlapping the two ramps keeps the bed continuous.
   */
  crossfadeLoops(fromLoopId: string, toLoopId: string, sec = 1.0): void {
    if (fromLoopId === toLoopId) return;
    this.stopLoop(fromLoopId, sec);
    this.playLoop(toLoopId, sec);
  }

  /** Stop a loop with optional fade-out duration in seconds. */
  stopLoop(loopId: string, fadeDuration = 0): void {
    const nodes = this.loops.get(loopId);
    if (!nodes || !this.ctx) return;

    this.loops.delete(loopId);

    const now = this.ctx.currentTime;

    if (fadeDuration > 0) {
      // Read the live value rather than assuming 1: a loop can still be
      // fading in when the next transition arrives, and forcing it to 1
      // would make it jump up before fading down.
      const current = nodes.masterGain.gain.value;
      nodes.masterGain.gain.cancelScheduledValues(now);
      nodes.masterGain.gain.setValueAtTime(current, now);
      nodes.masterGain.gain.linearRampToValueAtTime(0, now + fadeDuration);
      const stopTime = now + fadeDuration + 0.05;
      for (const layer of nodes.layers) {
        layer.source.stop(stopTime);
        layer.lfo?.stop(stopTime);
      }
    } else {
      for (const layer of nodes.layers) {
        layer.source.stop();
        layer.lfo?.stop();
      }
    }
  }

  /** Stop all running loops immediately. */
  stopAllLoops(): void {
    for (const id of [...this.loops.keys()]) {
      this.stopLoop(id);
    }
  }

  /** Whether a specific loop is currently playing. */
  isLoopPlaying(loopId: string): boolean {
    return this.loops.has(loopId);
  }

  /**
   * Set dynamic music intensity (0-1).
   * 0 = calm ambient, 1 = maximum tension.
   * Modulates active ambient_wave loop filter frequency and gain.
   * Call at most every 500ms for smooth transitions.
   */
  setMusicIntensity(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    // Modulate whichever combat loop is playing — boss waves run ambient_boss
    // instead of ambient_wave, and the boss theme must react too.
    const nodes = this.loops.get('ambient_wave') ?? this.loops.get('ambient_boss');
    if (!nodes || !this.ctx) return;

    const now = this.ctx.currentTime;
    // Higher intensity → higher filter cutoff (more brightness/tension).
    // Procedural noise loops live in a low band; file music needs the
    // full spectrum, so it only gets darkened slightly when calm.
    const filterFreq = nodes.isFile ? 2800 + clamped * 15200 : 350 + clamped * 850;
    // Volume boost: 1.0 (calm) → 1.6 (intense)
    const gainValue = 1.0 + clamped * 0.6;

    for (const layer of nodes.layers) {
      layer.filter.frequency.setTargetAtTime(filterFreq, now, 0.5);
      layer.gain.gain.setTargetAtTime(gainValue * layer.baseVolume, now, 0.5);
    }
  }

  /**
   * Play a low heartbeat pulse (subbass) for low-HP tension.
   * Call once when HP drops below threshold — auto-stops after duration.
   */
  playHeartbeat(): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(40, now);

    const gain = ctx.createGain();
    // Double-bump heartbeat pattern
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.05);
    gain.gain.linearRampToValueAtTime(0, now + 0.15);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.25);
    gain.gain.linearRampToValueAtTime(0, now + 0.4);

    osc.connect(gain);
    gain.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  // ── Private ──

  /** Generate and play a multi-layer sound with optional variation. */
  private synthesizeMultiLayer(def: SoundDef, baseVolume: number, destination: GainNode): void {
    if (!this.ctx) return;

    // Anti-fatigue variation
    let pitchMult = 1;
    let volMult = 1;
    if (def.vary) {
      pitchMult = 1 + (Math.random() - 0.5) * 0.06;
      volMult = 0.85 + Math.random() * 0.3;
    }

    for (const layer of def.layers) {
      const delay = layer.delay ?? 0;
      const vol = baseVolume * layer.vol * volMult;
      const freq = layer.freq * pitchMult;
      const endFreq = layer.endFreq ? layer.endFreq * pitchMult : undefined;

      if (layer.type === 'noise') {
        this.playNoiseLayer(freq, endFreq, layer.dur, vol, delay, destination, layer.filterType, layer.filterQ);
      } else {
        this.playToneLayer(freq, endFreq, layer.dur, vol, delay, destination, layer.wave ?? 'sine', layer.detune);
      }
    }
  }

  /** Play a single noise layer. */
  private playNoiseLayer(
    freq: number, endFreq: number | undefined, dur: number, vol: number,
    delay: number, destination: GainNode, filterType?: BiquadFilterType, filterQ?: number,
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const startTime = ctx.currentTime + delay;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(vol, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    gainNode.connect(destination);

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(freq, startTime);
    filter.frequency.exponentialRampToValueAtTime(
      endFreq ?? Math.max(20, freq * 0.3), startTime + dur,
    );
    if (filterQ) {
      filter.Q.value = filterQ;
    }

    source.connect(filter);
    filter.connect(gainNode);
    source.start(startTime);
    source.stop(startTime + dur);
  }

  /** Play a single tone layer. */
  private playToneLayer(
    freq: number, endFreq: number | undefined, dur: number, vol: number,
    delay: number, destination: GainNode, wave: OscillatorType, detune?: number,
  ): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const startTime = ctx.currentTime + delay;

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(vol, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    gainNode.connect(destination);

    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      endFreq ?? Math.max(20, freq * 0.5), startTime + dur,
    );
    if (detune) {
      osc.detune.value = detune;
    }

    osc.connect(gainNode);
    osc.start(startTime);
    osc.stop(startTime + dur);
  }

  /** Create a white noise AudioBuffer for reuse. */
  private createNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate; // 1 second of noise
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    return buffer;
  }
}
