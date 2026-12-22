import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AudioManager } from './audio-manager';

// Minimal Web Audio API stubs for jsdom environment
function createMockGainNode() {
  return {
    gain: {
      value: 0,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
    },
    connect: vi.fn(),
  };
}

function createMockAudioContext() {
  const gainNodes: ReturnType<typeof createMockGainNode>[] = [];

  const oscillator = {
    type: 'sine' as OscillatorType,
    frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    detune: { value: 0 },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };

  const bufferSource = {
    buffer: null as AudioBuffer | null,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    playbackRate: { value: 1 },
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };

  const filter = {
    type: 'lowpass' as BiquadFilterType,
    frequency: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    Q: { value: 0 },
    connect: vi.fn(),
  };

  const channelData = new Float32Array(44100);
  const mockBuffer = {
    getChannelData: vi.fn(() => channelData),
    length: 44100,
    sampleRate: 44100,
    duration: 1,
    numberOfChannels: 1,
  } as unknown as AudioBuffer;

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 0,
    sampleRate: 44100,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createGain: vi.fn(() => {
      const node = createMockGainNode();
      gainNodes.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => oscillator),
    createBufferSource: vi.fn(() => bufferSource),
    createBiquadFilter: vi.fn(() => filter),
    createBuffer: vi.fn(() => mockBuffer),
    decodeAudioData: vi.fn().mockResolvedValue(mockBuffer),
  };

  /** After unlock(): gainNodes[0] = master, [1] = sfx, [2] = music */
  function gainNode(index: number) {
    const node = gainNodes[index];
    if (!node) throw new Error(`gainNodes[${String(index)}] not created yet`);
    return node;
  }
  return { ctx, gainNodes, gainNode, oscillator, bufferSource, filter };
}

// Mock localStorage for volume persistence
const storageMap = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => { storageMap.set(key, value); },
  removeItem: (key: string) => { storageMap.delete(key); },
});

// Default fetch stub: never resolves, so preloadFileAudio stays pending and
// tests keep the deterministic procedural (synth) path unless a test
// explicitly stubs fetch itself.
vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));

describe('AudioManager', () => {
  let manager: AudioManager;

  beforeEach(() => {
    vi.restoreAllMocks();
    storageMap.clear();
    const mock = createMockAudioContext();
    vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));
    manager = new AudioManager();
  });

  describe('unlock', () => {
    it('creates AudioContext on first call', () => {
      manager.unlock();
      expect(manager.isUnlocked).toBe(true);
    });

    it('does not create duplicate context on second call', () => {
      manager.unlock();
      manager.unlock();
      expect(AudioContext).toHaveBeenCalledTimes(1);
    });

    it('resumes suspended context', () => {
      const mock = createMockAudioContext();
      mock.ctx.state = 'suspended';
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      // Second call should try to resume
      mock.ctx.state = 'suspended';
      mgr.unlock();
      expect(mock.ctx.resume).toHaveBeenCalled();
    });

    it('is not unlocked before calling unlock', () => {
      expect(manager.isUnlocked).toBe(false);
    });
  });

  describe('play', () => {
    it('does nothing before unlock', () => {
      // Should not throw
      expect(() => { manager.play('fire_pistol'); }).not.toThrow();
    });

    it('plays a sound after unlock', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.play('fire_pistol');

      // Should create gain node for the sound envelope
      expect(mock.ctx.createGain).toHaveBeenCalled();
    });

    it('ignores unknown sound IDs', () => {
      manager.unlock();
      expect(() => { manager.play('nonexistent_sound'); }).not.toThrow();
    });

    it('respects cooldown — blocks rapid repeat', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();

      mgr.play('fire_pistol');
      const callCount1 = mock.ctx.createGain.mock.calls.length;

      // Play again immediately — should be blocked by cooldown
      mgr.play('fire_pistol');
      const callCount2 = mock.ctx.createGain.mock.calls.length;

      // Only the master gain + first sound gain (cooldown blocks second)
      expect(callCount2).toBe(callCount1);
    });

    it('allows play after cooldown expires', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const nowSpy = vi.spyOn(performance, 'now');
      nowSpy.mockReturnValue(0);

      const mgr = new AudioManager();
      mgr.unlock();

      mgr.play('fire_pistol');
      const callCountAfterFirst = mock.ctx.createGain.mock.calls.length;

      // Advance time past cooldown (pistol cooldown = 100ms)
      nowSpy.mockReturnValue(200);
      mgr.play('fire_pistol');
      const callCountAfterSecond = mock.ctx.createGain.mock.calls.length;

      expect(callCountAfterSecond).toBeGreaterThan(callCountAfterFirst);
    });

    it('creates noise source for noise-type sounds', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.play('fire_pistol');

      expect(mock.ctx.createBufferSource).toHaveBeenCalled();
      expect(mock.ctx.createBiquadFilter).toHaveBeenCalled();
    });

    it('creates oscillator for tone-type sounds', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.play('hit');

      expect(mock.ctx.createOscillator).toHaveBeenCalled();
    });
  });

  describe('loops', () => {
    it('plays a known loop', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(true);
      expect(mock.bufferSource.start).toHaveBeenCalled();
      expect(mock.bufferSource.loop).toBe(true);
    });

    it('ignores unknown loop IDs', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('nonexistent_loop');

      expect(mgr.isLoopPlaying('nonexistent_loop')).toBe(false);
    });

    it('does not start duplicate loops', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      const callCount = mock.ctx.createBufferSource.mock.calls.length;

      mgr.playLoop('ambient_prep');
      expect(mock.ctx.createBufferSource.mock.calls.length).toBe(callCount);
    });

    it('stops a loop', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      mgr.stopLoop('ambient_prep');

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(false);
      expect(mock.bufferSource.stop).toHaveBeenCalled();
    });

    it('stops loop with fade', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      mgr.stopLoop('ambient_prep', 0.5);

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(false);
      // The loop master gain is created after unlock's 3 nodes (master, sfx, music)
      // + loop layers also create gain nodes. The loop master is gainNodes[3].
      const loopMasterGain = mock.gainNode(3);
      expect(loopMasterGain.gain.linearRampToValueAtTime).toHaveBeenCalled();
    });

    it('stopAllLoops clears everything', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      mgr.playLoop('ambient_wave');
      mgr.stopAllLoops();

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(false);
      expect(mgr.isLoopPlaying('ambient_wave')).toBe(false);
    });

    it('does nothing before unlock', () => {
      const mgr = new AudioManager();
      mgr.playLoop('ambient_prep');
      expect(mgr.isLoopPlaying('ambient_prep')).toBe(false);
    });

    it('starts at full volume when no fade-in is asked for', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');

      const loopMaster = mock.gainNode(3);
      expect(loopMaster.gain.value).toBe(1);
      expect(loopMaster.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    });

    it('ramps up from silence when a fade-in is given', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep', 1.5);

      const loopMaster = mock.gainNode(3);
      // Silent at t=0, full 1.5 s later — without this the new bed slams in.
      expect(loopMaster.gain.setValueAtTime).toHaveBeenCalledWith(0, 0);
      expect(loopMaster.gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 1.5);
    });

    it('crossfade ramps the outgoing loop down and the incoming one up', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      const outgoing = mock.gainNode(3);

      mgr.crossfadeLoops('ambient_prep', 'ambient_wave', 0.8);

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(false);
      expect(mgr.isLoopPlaying('ambient_wave')).toBe(true);
      // Both ramps run over the same window, so the bed never goes silent.
      expect(outgoing.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.8);
      // Located by what it does, not by its index — layer gains sit in between.
      const rampedUp = mock.gainNodes.filter((n) =>
        n.gain.linearRampToValueAtTime.mock.calls.some(([v, t]) => v === 1 && t === 0.8));
      expect(rampedUp).toHaveLength(1);
    });

    it('crossfade to the loop already playing is a no-op, not a restart', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep');
      const before = mock.ctx.createBufferSource.mock.calls.length;

      mgr.crossfadeLoops('ambient_prep', 'ambient_prep', 0.8);

      expect(mgr.isLoopPlaying('ambient_prep')).toBe(true);
      expect(mock.ctx.createBufferSource.mock.calls.length).toBe(before);
    });

    it('fading out mid-fade-in starts from the live value, not from 1', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.playLoop('ambient_prep', 2.0);
      const loopMaster = mock.gainNode(3);
      // Pretend the ramp got a third of the way before the next transition.
      loopMaster.gain.value = 0.33;

      mgr.stopLoop('ambient_prep', 0.5);

      expect(loopMaster.gain.cancelScheduledValues).toHaveBeenCalled();
      // Snapping to 1 here would be an audible jump up before the fade down.
      expect(loopMaster.gain.setValueAtTime).toHaveBeenCalledWith(0.33, 0);
    });
  });

  describe('mute', () => {
    it('starts unmuted', () => {
      expect(manager.isMuted).toBe(false);
    });

    it('can be muted', () => {
      manager.setMuted(true);
      expect(manager.isMuted).toBe(true);
    });

    it('can be unmuted', () => {
      manager.setMuted(true);
      manager.setMuted(false);
      expect(manager.isMuted).toBe(false);
    });

    it('sets master gain to 0 when muted', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setMuted(true);

      expect(mock.gainNode(0).gain.value).toBe(0);
    });

    it('restores master gain when unmuted', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setMuted(true);
      mgr.setMuted(false);

      expect(mock.gainNode(0).gain.value).toBeGreaterThan(0);
    });
  });

  describe('boss sounds', () => {
    const bossSounds = ['boss_spawn', 'boss_slam', 'boss_charge', 'boss_summon', 'boss_bolt', 'boss_death'];

    for (const soundId of bossSounds) {
      it(`plays ${soundId} without error`, () => {
        const mock = createMockAudioContext();
        vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

        const mgr = new AudioManager();
        mgr.unlock();
        mgr.play(soundId);

        // Should have created gain node for sound envelope
        expect(mock.ctx.createGain).toHaveBeenCalled();
      });
    }
  });

  describe('volume', () => {
    it('sets master volume', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setVolume(0.5);

      expect(mock.gainNode(0).gain.value).toBe(0.5);
    });

    it('clamps volume to 0-1', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();

      mgr.setVolume(1.5);
      expect(mock.gainNode(0).gain.value).toBe(1);

      mgr.setVolume(-0.5);
      expect(mock.gainNode(0).gain.value).toBe(0);
    });

    it('does not change gain when muted', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setMuted(true);
      mgr.setVolume(0.5);

      expect(mock.gainNode(0).gain.value).toBe(0);
    });

    it('sets SFX volume on sfx gain node', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setSfxVolume(0.3);

      // gainNodes[1] = sfxGain
      expect(mock.gainNode(1).gain.value).toBe(0.3);
      expect(mgr.getSfxVolume()).toBe(0.3);
    });

    it('sets Music volume on music gain node', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setMusicVolume(0.6);

      // gainNodes[2] = musicGain
      expect(mock.gainNode(2).gain.value).toBe(0.6);
      expect(mgr.getMusicVolume()).toBe(0.6);
    });

    it('persists volume to localStorage', () => {
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));

      const mgr = new AudioManager();
      mgr.unlock();
      mgr.setVolume(0.4);
      mgr.setSfxVolume(0.8);
      mgr.setMusicVolume(0.2);

      expect(storageMap.get('zk-volume-master')).toBe('0.4');
      expect(storageMap.get('zk-volume-sfx')).toBe('0.8');
      expect(storageMap.get('zk-volume-music')).toBe('0.2');
    });

    it('loads saved volumes from localStorage', () => {
      storageMap.set('zk-volume-master', '0.3');
      storageMap.set('zk-volume-sfx', '0.5');
      storageMap.set('zk-volume-music', '0.7');

      const mgr = new AudioManager();
      expect(mgr.getVolume()).toBe(0.3);
      expect(mgr.getSfxVolume()).toBe(0.5);
      expect(mgr.getMusicVolume()).toBe(0.7);
    });
  });

  describe('file-based audio', () => {
    const flushPreload = async (): Promise<void> => {
      // preloadFileAudio runs fire-and-forget after unlock(); flush its microtasks
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const stubFetchOk = (): void => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      }));
    };

    afterEach(async () => {
      const { audioConfig } = await import('@shared/config');
      delete audioConfig.sounds['test_file_shot'];
      delete audioConfig.sounds['test_file_variants'];
      delete audioConfig.sounds['test_music_loop'];
    });

    async function setupWithEntries(entries: Record<string, object>): Promise<{
      mgr: AudioManager;
      mock: ReturnType<typeof createMockAudioContext>;
    }> {
      const { audioConfig } = await import('@shared/config');
      Object.assign(audioConfig.sounds, entries);
      stubFetchOk();
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));
      const mgr = new AudioManager();
      mgr.unlock();
      await flushPreload();
      return { mgr, mock };
    }

    it('preloads declared files after unlock', async () => {
      const { mock } = await setupWithEntries({
        test_file_shot: { volume: 0.5, cooldownMs: 0, file: '/audio/test-shot.mp3' },
      });
      expect(fetch).toHaveBeenCalledWith('/audio/test-shot.mp3');
      expect(mock.ctx.decodeAudioData).toHaveBeenCalled();
    });

    it('plays decoded file buffer with pitch variation instead of synth', async () => {
      const { mgr, mock } = await setupWithEntries({
        test_file_shot: { volume: 0.5, cooldownMs: 0, file: '/audio/test-shot.mp3' },
      });
      mock.ctx.createBufferSource.mockClear();

      mgr.play('test_file_shot');

      expect(mock.ctx.createBufferSource).toHaveBeenCalledTimes(1);
      expect(mock.bufferSource.buffer).not.toBeNull();
      expect(mock.bufferSource.playbackRate.value).toBeGreaterThan(0.9);
      expect(mock.bufferSource.playbackRate.value).toBeLessThan(1.1);
      expect(mock.bufferSource.start).toHaveBeenCalled();
    });

    it('falls back to synth when the file failed to load', async () => {
      const { audioConfig } = await import('@shared/config');
      audioConfig.sounds['test_file_shot'] = { volume: 0.5, cooldownMs: 0, file: '/audio/missing.mp3' };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));
      const mgr = new AudioManager();
      mgr.unlock();
      await flushPreload();

      expect(warnSpy).toHaveBeenCalled();
      // Unknown to SYNTH_BANK and file missing → silent no-op, no crash
      expect(() => { mgr.play('test_file_shot'); }).not.toThrow();
    });

    it('cycles through round-robin variants', async () => {
      const { mgr, mock } = await setupWithEntries({
        test_file_variants: {
          volume: 0.5,
          cooldownMs: 0,
          files: ['/audio/v1.mp3', '/audio/v2.mp3', '/audio/v3.mp3'],
        },
      });
      expect(fetch).toHaveBeenCalledWith('/audio/v1.mp3');
      expect(fetch).toHaveBeenCalledWith('/audio/v2.mp3');
      expect(fetch).toHaveBeenCalledWith('/audio/v3.mp3');
      mock.ctx.createBufferSource.mockClear();
      mgr.play('test_file_variants');
      mgr.play('test_file_variants');
      mgr.play('test_file_variants');
      expect(mock.ctx.createBufferSource).toHaveBeenCalledTimes(3);
    });

    it('starts a file loop with trimmed loop points via playLoop', async () => {
      const { audioConfig } = await import('@shared/config');
      audioConfig.sounds['test_music_loop'] = { volume: 0.8, cooldownMs: 0, file: '/audio/music.mp3', loop: true };
      stubFetchOk();
      const mock = createMockAudioContext();
      // Music tracks are ~40s — loop trim only applies to buffers > 1s
      mock.ctx.decodeAudioData.mockResolvedValue({ duration: 40 } as unknown as AudioBuffer);
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));
      const mgr = new AudioManager();
      mgr.unlock();
      await flushPreload();

      mgr.playLoop('test_music_loop');

      expect(mgr.isLoopPlaying('test_music_loop')).toBe(true);
      expect(mock.bufferSource.loop).toBe(true);
      expect(mock.bufferSource.loopStart).toBeCloseTo(0.05);
      expect(mock.bufferSource.loopEnd).toBeCloseTo(39.95);
    });

    it('falls back to procedural LOOP_DEFS when the loop file is unavailable', async () => {
      const { audioConfig } = await import('@shared/config');
      audioConfig.sounds['test_music_loop'] = { volume: 0.8, cooldownMs: 0, file: '/audio/missing.mp3', loop: true };
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const mock = createMockAudioContext();
      vi.stubGlobal('AudioContext', vi.fn(() => mock.ctx));
      const mgr = new AudioManager();
      mgr.unlock();
      await flushPreload();

      // Unknown loop id in LOOP_DEFS → no loop started, no crash
      mgr.playLoop('test_music_loop');
      expect(mgr.isLoopPlaying('test_music_loop')).toBe(false);

      // Known procedural loop still works
      mgr.playLoop('ambient_wave');
      expect(mgr.isLoopPlaying('ambient_wave')).toBe(true);
    });
  });
});
