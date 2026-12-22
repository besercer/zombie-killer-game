/**
 * Synth Bank — procedural sound definitions and ambient loop configs.
 * Extracted from audio-manager.ts per ADR-0016.
 */

// ── Types ──

/** A single synthesis layer within a sound. */
export interface SynthLayer {
  /** 'noise' = filtered white noise, 'tone' = oscillator */
  type: 'noise' | 'tone';
  /** Base frequency in Hz (filter cutoff for noise, oscillator freq for tone) */
  freq: number;
  /** End frequency for sweep (defaults to freq × 0.3 for noise, freq × 0.5 for tone) */
  endFreq?: number;
  /** Duration in seconds */
  dur: number;
  /** Delay from sound start in seconds */
  delay?: number;
  /** Volume relative to sound volume (0-1) */
  vol: number;
  /** Oscillator wave type (for tone) */
  wave?: OscillatorType;
  /** Filter type (for noise, defaults to 'lowpass') */
  filterType?: BiquadFilterType;
  /** Filter Q / resonance */
  filterQ?: number;
  /** Detune in cents */
  detune?: number;
}

/** Multi-layer sound definition. */
export interface SoundDef {
  /** One or more synthesis layers played together. */
  layers: SynthLayer[];
  /** Enable pitch/volume variation for anti-fatigue (±50 cent, ±3dB). */
  vary?: boolean;
}

// ── Helper: shorthand constructors ──

function noise(freq: number, dur: number, vol = 1, opts?: Partial<SynthLayer>): SynthLayer {
  return { type: 'noise', freq, dur, vol, ...opts };
}

function tone(freq: number, dur: number, vol = 1, wave: OscillatorType = 'sine', opts?: Partial<SynthLayer>): SynthLayer {
  return { type: 'tone', freq, dur, vol, wave, ...opts };
}

// ── Sound Bank ──

export const SYNTH_BANK: Record<string, SoundDef> = {
  // ── Weapons (layered: attack transient + body + tail) ──

  fire_knife: {
    vary: true,
    layers: [
      noise(3000, 0.03, 0.6, { filterQ: 2 }),
      noise(1500, 0.08, 0.4),
    ],
  },
  fire_pistol: {
    vary: true,
    layers: [
      noise(4000, 0.015, 0.7, { filterQ: 3 }),
      noise(800, 0.06, 0.6),
      tone(120, 0.12, 0.3, 'sine', { delay: 0.02 }),
    ],
  },
  fire_shotgun: {
    vary: true,
    layers: [
      noise(2000, 0.02, 0.8, { filterQ: 2 }),
      noise(300, 0.12, 0.7),
      tone(80, 0.2, 0.4, 'sine', { delay: 0.03 }),
      noise(600, 0.15, 0.3, { delay: 0.05 }),
    ],
  },
  fire_mg: {
    vary: true,
    layers: [
      noise(3500, 0.01, 0.6, { filterQ: 4 }),
      noise(1200, 0.03, 0.5),
      tone(150, 0.05, 0.25, 'sine'),
    ],
  },
  fire_sniper: {
    vary: true,
    layers: [
      noise(5000, 0.01, 0.8, { filterQ: 5 }),
      noise(400, 0.08, 0.6),
      tone(60, 0.3, 0.5, 'sine', { delay: 0.02 }),
      noise(200, 0.25, 0.2, { delay: 0.08 }),
    ],
  },
  fire_katana: {
    vary: true,
    layers: [
      noise(4000, 0.04, 0.5, { filterQ: 6 }),
      tone(2000, 0.08, 0.3, 'sine', { endFreq: 800 }),
      noise(1000, 0.06, 0.3),
    ],
  },
  fire_throwing_stars: {
    vary: true,
    layers: [
      noise(5000, 0.02, 0.4, { filterQ: 8 }),
      tone(3000, 0.04, 0.3, 'sine', { endFreq: 1500 }),
    ],
  },
  fire_crossbow: {
    vary: true,
    layers: [
      noise(2500, 0.03, 0.5, { filterQ: 3 }),
      tone(300, 0.1, 0.4, 'triangle'),
      noise(800, 0.08, 0.3, { delay: 0.03 }),
    ],
  },
  fire_rocket_launcher: {
    vary: true,
    layers: [
      noise(1000, 0.04, 0.6),
      tone(50, 0.4, 0.6, 'sawtooth', { endFreq: 30 }),
      noise(200, 0.35, 0.5, { delay: 0.04 }),
      tone(80, 0.3, 0.3, 'sine', { delay: 0.05 }),
    ],
  },
  fire_banana_peel: {
    layers: [
      tone(900, 0.05, 0.5, 'sine', { endFreq: 600 }),
      tone(1200, 0.03, 0.3, 'triangle'),
    ],
  },
  fire_mine: {
    layers: [
      tone(400, 0.06, 0.5, 'triangle'),
      noise(800, 0.04, 0.3),
    ],
  },
  fire_firecracker: {
    vary: true,
    layers: [
      noise(3000, 0.02, 0.5, { filterQ: 4 }),
      noise(1500, 0.05, 0.4),
    ],
  },

  // ── Combat hits ──

  hit: {
    vary: true,
    layers: [
      noise(2500, 0.02, 0.5, { filterQ: 3 }),
      tone(800, 0.04, 0.4, 'square', { endFreq: 400 }),
    ],
  },
  melee_hit: {
    vary: true,
    layers: [
      noise(2000, 0.025, 0.5, { filterQ: 2 }),
      tone(500, 0.06, 0.5, 'square', { endFreq: 200 }),
      tone(100, 0.08, 0.2, 'sine'),
    ],
  },

  // ── Footsteps ──

  footstep_player: {
    vary: true,
    layers: [
      noise(2500, 0.025, 0.15, { filterQ: 3 }),
      tone(400, 0.03, 0.1, 'sine', { endFreq: 200 }),
    ],
  },
  footstep_zombie: {
    vary: true,
    layers: [
      noise(800, 0.04, 0.18, { filterQ: 2 }),
      tone(100, 0.05, 0.12, 'sine', { endFreq: 60 }),
      noise(400, 0.03, 0.08, { delay: 0.02 }),
    ],
  },

  // ── Zombie sounds ──

  zombie_death: {
    vary: true,
    layers: [
      noise(400, 0.15, 0.5),
      tone(120, 0.2, 0.4, 'sawtooth', { endFreq: 60 }),
      noise(200, 0.1, 0.3, { delay: 0.05 }),
    ],
  },
  zombie_growl: {
    vary: true,
    layers: [
      tone(80, 0.4, 0.2, 'sawtooth', { endFreq: 60, detune: -30 }),
      noise(150, 0.3, 0.15, { filterQ: 4 }),
    ],
  },
  zombie_scream: {
    vary: true,
    layers: [
      tone(200, 0.25, 0.3, 'sawtooth', { endFreq: 500 }),
      noise(600, 0.2, 0.2, { delay: 0.05, filterQ: 3 }),
    ],
  },

  // ── Explosions ──

  explosion: {
    layers: [
      noise(100, 0.06, 0.8, { filterQ: 2 }),
      tone(40, 0.5, 0.7, 'sine', { endFreq: 20 }),
      noise(300, 0.4, 0.5, { delay: 0.03 }),
      noise(150, 0.3, 0.3, { delay: 0.1 }),
    ],
  },
  mine_explode: {
    layers: [
      noise(120, 0.05, 0.7, { filterQ: 2 }),
      tone(50, 0.4, 0.6, 'sine', { endFreq: 25 }),
      noise(250, 0.35, 0.4, { delay: 0.03 }),
    ],
  },

  // ── Barricades ──

  barricade_break: {
    layers: [
      noise(500, 0.08, 0.5, { filterQ: 2 }),
      noise(200, 0.12, 0.4, { delay: 0.03 }),
      tone(80, 0.1, 0.3, 'sine'),
    ],
  },
  barricade_repair: {
    layers: [
      tone(600, 0.06, 0.3, 'triangle'),
      noise(1200, 0.04, 0.2, { delay: 0.03 }),
    ],
  },

  // ── Doors ──

  door_open: {
    layers: [
      noise(1500, 0.04, 0.4, { filterQ: 2 }),
      tone(300, 0.1, 0.3, 'triangle', { endFreq: 200 }),
      noise(600, 0.08, 0.2, { delay: 0.03 }),
    ],
  },
  door_close: {
    layers: [
      noise(800, 0.03, 0.5, { filterQ: 3 }),
      tone(200, 0.08, 0.4, 'square', { endFreq: 100 }),
      noise(400, 0.06, 0.3, { delay: 0.02 }),
    ],
  },
  door_damage: {
    vary: true,
    layers: [
      noise(1200, 0.03, 0.4, { filterQ: 2 }),
      tone(150, 0.06, 0.3, 'square', { endFreq: 80 }),
      noise(300, 0.05, 0.2, { delay: 0.02 }),
    ],
  },
  door_break: {
    layers: [
      noise(600, 0.06, 0.6, { filterQ: 2 }),
      noise(200, 0.15, 0.5, { delay: 0.02 }),
      tone(80, 0.12, 0.4, 'sine', { endFreq: 40 }),
      noise(400, 0.1, 0.3, { delay: 0.05 }),
    ],
  },

  // ── Warning/feedback sounds ──

  ammo_low: {
    layers: [
      tone(900, 0.08, 0.35, 'sine', { endFreq: 700 }),
    ],
  },
  mag_empty_click: {
    layers: [
      tone(2000, 0.03, 0.3, 'square', { endFreq: 800 }),
      noise(3000, 0.02, 0.2, { delay: 0.01 }),
    ],
  },
  health_critical: {
    layers: [
      tone(50, 0.3, 0.25, 'sine', { endFreq: 55 }),
      tone(50, 0.3, 0.15, 'sine', { delay: 0.35, endFreq: 55 }),
    ],
  },

  // ── Deployable triggers ──

  banana_slip: {
    layers: [
      tone(1800, 0.08, 0.5, 'sine', { endFreq: 600, detune: 200 }),
      tone(1200, 0.06, 0.3, 'triangle', { delay: 0.03 }),
    ],
  },
  firecracker_pop: {
    vary: true,
    layers: [
      noise(4000, 0.015, 0.6, { filterQ: 5 }),
      noise(2000, 0.06, 0.4),
      noise(800, 0.04, 0.2, { delay: 0.02 }),
    ],
  },
  ricochet: {
    vary: true,
    layers: [
      tone(3200, 0.04, 0.12, 'sine', { endFreq: 1800 }),
      noise(5000, 0.02, 0.08, { filterQ: 8 }),
      tone(2400, 0.03, 0.1, 'triangle', { endFreq: 1200, delay: 0.01 }),
    ],
  },

  // ── UI sounds (military radio feel) ──

  reload: {
    layers: [
      // Click 1: magazine release
      noise(3000, 0.03, 0.35, { filterQ: 6 }),
      tone(1600, 0.04, 0.3, 'square', { endFreq: 1200 }),
      // Click 2: magazine insert (delayed)
      noise(2200, 0.04, 0.4, { filterQ: 5, delay: 0.25 }),
      tone(1400, 0.05, 0.3, 'square', { endFreq: 1600, delay: 0.25 }),
      // Bolt rack (delayed further)
      noise(4000, 0.03, 0.25, { filterQ: 8, delay: 0.4 }),
    ],
  },
  loot: {
    layers: [
      tone(1200, 0.05, 0.4, 'sine', { endFreq: 1800 }),
      tone(1800, 0.06, 0.3, 'sine', { delay: 0.04 }),
    ],
  },
  sonar_ping: {
    layers: [
      tone(1800, 0.018, 0.06, 'sine', { endFreq: 1200 }),
    ],
  },
  /**
   * Portal hop (#596) — a metallic hatch clank plus a rising whoosh.
   *
   * Rising rather than falling on purpose: it has to read as "you went
   * somewhere", not as something breaking. Procedural, so it costs 0 credits.
   */
  portal_use: {
    layers: [
      noise(900, 0.05, 0.35, { filterQ: 3 }),
      tone(220, 0.22, 0.3, 'triangle', { endFreq: 780 }),
      tone(1400, 0.12, 0.14, 'sine', { endFreq: 2100, delay: 0.04 }),
    ],
  },
  ui_click: {
    layers: [
      noise(4000, 0.01, 0.3, { filterQ: 8 }),
      tone(1400, 0.02, 0.25, 'square', { endFreq: 1600 }),
    ],
  },
  weapon_switch: {
    layers: [
      noise(2500, 0.015, 0.3, { filterQ: 4 }),
      tone(1100, 0.04, 0.3, 'triangle', { endFreq: 900 }),
    ],
  },
  item_pickup: {
    layers: [
      tone(1200, 0.06, 0.4, 'sine', { endFreq: 1600 }),
      tone(1600, 0.05, 0.3, 'triangle', { delay: 0.03 }),
    ],
  },
  purchase: {
    layers: [
      noise(3000, 0.015, 0.3, { filterQ: 6 }),
      tone(1000, 0.05, 0.4, 'triangle', { endFreq: 1400 }),
      tone(1400, 0.04, 0.3, 'sine', { delay: 0.04 }),
    ],
  },

  // ── Wave state ──

  wave_start: {
    layers: [
      tone(200, 0.15, 0.4, 'sawtooth', { endFreq: 400 }),
      tone(400, 0.2, 0.3, 'square', { delay: 0.1 }),
      noise(600, 0.1, 0.2, { delay: 0.15 }),
    ],
  },
  wave_complete: {
    layers: [
      tone(600, 0.1, 0.4, 'sine', { endFreq: 1000 }),
      tone(1000, 0.15, 0.3, 'sine', { delay: 0.08 }),
      tone(800, 0.2, 0.2, 'triangle', { delay: 0.12 }),
    ],
  },
  wave_triumph: {
    layers: [
      tone(523, 0.08, 0.35, 'sine', { endFreq: 784 }),
      tone(659, 0.12, 0.3, 'sine', { delay: 0.1, endFreq: 988 }),
      tone(784, 0.15, 0.25, 'triangle', { delay: 0.2, endFreq: 1175 }),
      tone(1047, 0.2, 0.2, 'sine', { delay: 0.35 }),
      noise(3000, 0.08, 0.15, { delay: 0.3, filterQ: 5 }),
    ],
  },
  last_zombie_sting: {
    layers: [
      tone(180, 0.3, 0.3, 'sine'),
      tone(200, 0.25, 0.2, 'sawtooth', { delay: 0.1, endFreq: 260 }),
      noise(400, 0.15, 0.15, { delay: 0.15, filterQ: 4 }),
    ],
  },
  triumph_sting: {
    layers: [
      tone(440, 0.1, 0.35, 'sine', { endFreq: 660 }),
      tone(660, 0.15, 0.3, 'triangle', { delay: 0.08, endFreq: 880 }),
      tone(880, 0.2, 0.25, 'sine', { delay: 0.18 }),
      noise(2000, 0.06, 0.1, { delay: 0.15, filterQ: 6 }),
    ],
  },
  achievement_unlock: {
    // 4-note ascending fanfare: C5 → E5 → G5 → C6
    layers: [
      tone(523, 0.12, 0.12, 'sine'),
      tone(659, 0.14, 0.12, 'sine', { delay: 0.1 }),
      tone(784, 0.16, 0.12, 'sine', { delay: 0.2 }),
      tone(1047, 0.22, 0.3, 'sine', { delay: 0.3, endFreq: 1200 }),
      noise(2500, 0.04, 0.08, { delay: 0.28, filterQ: 8 }),
    ],
  },
  game_over: {
    layers: [
      tone(200, 0.3, 0.5, 'sawtooth', { endFreq: 60 }),
      tone(80, 0.6, 0.4, 'sine', { endFreq: 40 }),
      noise(100, 0.4, 0.2, { delay: 0.1 }),
    ],
  },

  // ── Player state ──

  player_downed: {
    layers: [
      tone(300, 0.15, 0.5, 'sawtooth', { endFreq: 100 }),
      noise(200, 0.2, 0.3),
      tone(60, 0.4, 0.3, 'sine', { delay: 0.1 }),
    ],
  },
  player_revived: {
    layers: [
      tone(400, 0.1, 0.4, 'sine', { endFreq: 800 }),
      tone(800, 0.15, 0.3, 'sine', { delay: 0.08 }),
      noise(2000, 0.05, 0.2, { delay: 0.05, filterQ: 4 }),
    ],
  },

  // ── Boss sounds ──

  boss_spawn: {
    layers: [
      tone(40, 0.8, 0.6, 'sawtooth', { endFreq: 30 }),
      tone(80, 0.6, 0.4, 'square', { delay: 0.1, endFreq: 50 }),
      noise(100, 0.5, 0.3, { delay: 0.2 }),
    ],
  },
  boss_slam: {
    layers: [
      noise(150, 0.05, 0.8, { filterQ: 2 }),
      tone(35, 0.35, 0.7, 'sine', { endFreq: 20 }),
      noise(300, 0.25, 0.4, { delay: 0.04 }),
    ],
  },
  boss_charge: {
    layers: [
      tone(100, 0.3, 0.4, 'sawtooth', { endFreq: 300 }),
      noise(400, 0.5, 0.3, { delay: 0.1 }),
    ],
  },
  boss_summon: {
    layers: [
      tone(150, 0.4, 0.4, 'sine', { endFreq: 300, detune: -50 }),
      tone(220, 0.5, 0.3, 'sawtooth', { delay: 0.1, endFreq: 150 }),
      noise(200, 0.3, 0.2, { delay: 0.2 }),
    ],
  },
  // Wet squelch — tentacles breaking through the ground (hivemind windup)
  tentacle_emerge: {
    layers: [
      noise(200, 0.4, 0.4, { endFreq: 60 }),
      tone(90, 0.5, 0.35, 'sawtooth', { endFreq: 40, delay: 0.05 }),
    ],
  },
  // Piercing rise-fall siren — the screamer's speed-buff howl
  screamer_siren: {
    layers: [
      tone(700, 0.5, 0.4, 'sawtooth', { endFreq: 1400 }),
      tone(1400, 0.5, 0.35, 'sawtooth', { delay: 0.45, endFreq: 800 }),
      noise(2500, 0.3, 0.15, { delay: 0.1, filterQ: 4 }),
    ],
  },
  boss_bolt: {
    layers: [
      noise(3000, 0.03, 0.5, { filterQ: 6 }),
      tone(1500, 0.1, 0.4, 'sawtooth', { endFreq: 500 }),
      noise(800, 0.08, 0.3, { delay: 0.03 }),
    ],
  },
  boss_slam_windup: {
    layers: [
      tone(50, 0.6, 0.4, 'sine', { endFreq: 80 }),
      noise(80, 0.3, 0.3, { delay: 0.1, filterQ: 3 }),
      tone(30, 0.4, 0.3, 'sawtooth', { delay: 0.2, endFreq: 60 }),
    ],
  },
  boss_phase_shift: {
    layers: [
      tone(800, 0.15, 0.4, 'sine', { endFreq: 200 }),
      noise(2000, 0.1, 0.3, { filterQ: 8 }),
      tone(400, 0.2, 0.3, 'sawtooth', { delay: 0.05, endFreq: 100 }),
    ],
  },
  boss_enrage: {
    layers: [
      tone(60, 0.6, 0.6, 'sawtooth', { endFreq: 120 }),
      noise(200, 0.4, 0.5, { delay: 0.1 }),
      tone(80, 0.5, 0.4, 'square', { delay: 0.15, endFreq: 40 }),
      noise(100, 0.3, 0.3, { delay: 0.3 }),
    ],
  },
  boss_death: {
    layers: [
      tone(60, 0.8, 0.5, 'sawtooth', { endFreq: 20 }),
      noise(200, 0.6, 0.4, { delay: 0.1 }),
      tone(40, 1.0, 0.3, 'sine', { delay: 0.2, endFreq: 15 }),
      noise(100, 0.5, 0.2, { delay: 0.3 }),
    ],
  },

  // ── Kill-streak announcements (ascending intensity) ──

  streak_double: {
    layers: [
      tone(600, 0.1, 0.5, 'triangle', { endFreq: 800 }),
      tone(800, 0.08, 0.3, 'sine', { delay: 0.05 }),
    ],
  },
  streak_multi: {
    layers: [
      tone(700, 0.12, 0.5, 'triangle', { endFreq: 1000 }),
      tone(1000, 0.1, 0.3, 'sine', { delay: 0.05 }),
    ],
  },
  streak_mega: {
    layers: [
      tone(800, 0.15, 0.5, 'square', { endFreq: 1200 }),
      tone(1200, 0.12, 0.3, 'triangle', { delay: 0.06 }),
      noise(2000, 0.05, 0.2, { delay: 0.08, filterQ: 4 }),
    ],
  },
  streak_ultra: {
    layers: [
      tone(900, 0.18, 0.5, 'square', { endFreq: 1400 }),
      tone(1400, 0.15, 0.35, 'triangle', { delay: 0.06 }),
      noise(3000, 0.06, 0.2, { delay: 0.08, filterQ: 5 }),
    ],
  },
  streak_monster: {
    layers: [
      tone(1000, 0.22, 0.5, 'sawtooth', { endFreq: 1600 }),
      tone(1600, 0.18, 0.35, 'square', { delay: 0.06 }),
      noise(3000, 0.08, 0.25, { delay: 0.08, filterQ: 4 }),
      tone(200, 0.15, 0.2, 'sine', { delay: 0.1 }),
    ],
  },
  streak_god: {
    layers: [
      tone(1200, 0.3, 0.5, 'sawtooth', { endFreq: 1800, detune: 50 }),
      tone(1800, 0.25, 0.4, 'square', { delay: 0.06 }),
      noise(4000, 0.1, 0.3, { delay: 0.08, filterQ: 6 }),
      tone(300, 0.2, 0.25, 'sine', { delay: 0.1 }),
      tone(80, 0.3, 0.15, 'sine', { delay: 0.15 }),
    ],
  },

  // ── Ambient environmental sounds (periodic atmospheric one-shots) ──

  ambient_drip: {
    vary: true,
    layers: [
      tone(2800, 0.04, 0.4, 'sine', { endFreq: 1200 }),
      tone(1400, 0.06, 0.25, 'sine', { delay: 0.03, endFreq: 800 }),
      noise(3000, 0.03, 0.15, { delay: 0.02, filterQ: 8 }),
    ],
  },
  ambient_hum: {
    vary: true,
    layers: [
      tone(60, 0.8, 0.3, 'sine'),
      tone(120, 0.6, 0.15, 'sine', { detune: 10 }),
      noise(200, 0.5, 0.08, { filterQ: 6 }),
    ],
  },
  ambient_wind: {
    vary: true,
    layers: [
      noise(400, 0.6, 0.3, { filterType: 'bandpass', filterQ: 2 }),
      noise(800, 0.4, 0.15, { delay: 0.1, filterType: 'bandpass', filterQ: 3 }),
    ],
  },

  // ── Menu & UI navigation ──

  menu_hover: {
    layers: [
      noise(6000, 0.005, 0.08, { filterQ: 10 }),
      tone(2200, 0.006, 0.06, 'triangle', { endFreq: 2600 }),
    ],
  },
  char_select_click: {
    layers: [
      tone(880, 0.04, 0.25, 'sine', { endFreq: 1100 }),
      tone(1100, 0.03, 0.2, 'triangle', { delay: 0.04 }),
      noise(3500, 0.01, 0.12, { filterQ: 8 }),
    ],
  },
  game_start_sting: {
    layers: [
      tone(100, 0.4, 0.5, 'sawtooth', { endFreq: 220 }),
      tone(220, 0.35, 0.4, 'square', { delay: 0.08, endFreq: 440 }),
      noise(300, 0.2, 0.3, { delay: 0.12, filterQ: 3 }),
      tone(440, 0.3, 0.35, 'sine', { delay: 0.2, endFreq: 660 }),
      tone(660, 0.25, 0.3, 'triangle', { delay: 0.32 }),
    ],
  },
};

// ── Ambient Loop Definitions ──

export interface LoopLayerDef {
  filterFreq: number;
  lfoRate: number;
  lfoDepth: number;
  volume: number;
  filterType?: BiquadFilterType;
  filterQ?: number;
}

export interface LoopDef {
  layers: LoopLayerDef[];
}

export const LOOP_DEFS: Record<string, LoopDef> = {
  ambient_menu: {
    layers: [
      // Low eerie drone
      { filterFreq: 80, lfoRate: 0.08, lfoDepth: 0.25, volume: 0.06 },
      // Mid tension hum
      { filterFreq: 300, lfoRate: 0.15, lfoDepth: 0.4, volume: 0.025, filterQ: 8 },
    ],
  },
  ambient_prep: {
    layers: [
      { filterFreq: 180, lfoRate: 0.2, lfoDepth: 0.3, volume: 0.1 },
      { filterFreq: 1200, lfoRate: 0.05, lfoDepth: 0.8, volume: 0.03, filterQ: 12 },
    ],
  },
  ambient_wave: {
    layers: [
      { filterFreq: 350, lfoRate: 0.6, lfoDepth: 0.3, volume: 0.12 },
      { filterFreq: 250, lfoRate: 1.5, lfoDepth: 0.5, volume: 0.06, filterQ: 6 },
      { filterFreq: 80, lfoRate: 0.1, lfoDepth: 0.2, volume: 0.04 },
    ],
  },
  // Boss theme fallback: heavier and slower than ambient_wave — a sub drone
  // under a narrow pulsing band, plus a heartbeat tremolo.
  ambient_boss: {
    layers: [
      { filterFreq: 65, lfoRate: 0.25, lfoDepth: 0.35, volume: 0.16 },
      { filterFreq: 440, lfoRate: 1.1, lfoDepth: 0.6, volume: 0.05, filterQ: 10 },
      { filterFreq: 150, lfoRate: 3.2, lfoDepth: 0.4, volume: 0.04, filterQ: 4 },
    ],
  },
  /**
   * Hive bed — the fallback for `music-hive.mp3`.
   *
   * Slower and lower than the wave bed: a breathing sub-bass swell instead of
   * tension, plus a narrow high band standing in for the chittering.
   */
  ambient_hive: {
    layers: [
      { filterFreq: 55, lfoRate: 0.18, lfoDepth: 0.45, volume: 0.17 },
      { filterFreq: 210, lfoRate: 0.7, lfoDepth: 0.5, volume: 0.05, filterQ: 6 },
      { filterFreq: 2600, lfoRate: 5.5, lfoDepth: 0.7, volume: 0.02, filterQ: 12 },
    ],
  },
};
