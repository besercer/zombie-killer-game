import { waveConfig } from '@shared/config';
import { HealthStore } from '@shared/game/components/health';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import { KillStreakTracker } from '@shared/game/systems/kill-streak-tracker';
import { isBossWave } from '@shared/game/systems/wave-scaling';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import { THEMES } from '@shared/map/themes';
import type { TileMap } from '@shared/map/tile-map';

import achievementsJson from '../../shared/config/achievements.json';
import { AudioManager, MUSIC_FADE_ACTIVE_SEC, MUSIC_FADE_PREP_SEC } from '../audio/audio-manager';
import { FootstepManager } from '../audio/footstep-manager';
import { RoomAmbientManager } from '../audio/room-ambient-manager';
import { AchievementTracker, type AchievementDef } from '../game/achievement-tracker';
import { DamageNumberManager } from '../game/effects/damage-numbers';
import { HitStop } from '../game/effects/hit-stop';
import { Hitmarker } from '../game/effects/hitmarker';
import { PlayerMovementVFX } from '../game/effects/player-movement-vfx';
import { PoisonPuddleManager } from '../game/effects/poison-puddle-manager';
import { ScreenShake } from '../game/effects/screen-shake';
import { TriumphEffect } from '../game/effects/triumph-effect';
import { ParticleSystem } from '../game/particles/particle-system';
import { getMuzzleOffset } from '../game/rendering/player-renderer';
import { t } from '../i18n/translator';
import { AchievementToast } from '../ui/overlays/achievement-overlay';

import type { SessionStats } from './create-systems';

/** Gore intensity: 0 = off, 1 = light (decals + vignette), 2 = brutal (persistent + giblets + intense). */
export type GoreLevel = 0 | 1 | 2;

/** Read the saved gore level from localStorage. */
export function getSavedGoreLevel(): GoreLevel {
  const raw = localStorage.getItem('zk-gore-level');
  if (raw === '2') return 2;
  if (raw === '1') return 1;
  // Migrate old boolean toggle
  if (raw === null && localStorage.getItem('zk-gore-enabled') === 'true') return 1;
  return 0;
}

/** Tracks whether any player damage was taken during the current wave. */
interface PerfectWaveTracker {
  /** Whether no damage was taken during the current wave. */
  readonly isPerfect: boolean;
  /** Reset at the start of each wave. */
  reset(): void;
  /** Mark that damage was taken. */
  recordDamage(): void;
}

/** Create a PerfectWaveTracker backed by a closure variable. */
function createPerfectWaveTracker(): PerfectWaveTracker {
  let damageTaken = false;
  return {
    get isPerfect() { return !damageTaken; },
    reset() { damageTaken = false; },
    recordDamage() { damageTaken = true; },
  };
}

export interface EffectsBundle {
  audio: AudioManager;
  particles: ParticleSystem;
  screenShake: ScreenShake;
  hitStop: HitStop;
  damageNumbers: DamageNumberManager;
  hitmarker: Hitmarker;
  killStreakTracker: KillStreakTracker;
  /** Current gore intensity level (0=off, 1=light, 2=brutal). */
  goreLevel: GoreLevel;
  /** Change gore level at runtime. */
  setGoreLevel: (level: GoreLevel) => void;
  /** Listeners that the renderer hooks into for gore-specific visuals. */
  goreCallbacks: GoreCallbacks;
  /** Callbacks for kill-streak announcements (HUD subscribes). */
  streakCallbacks: StreakCallbacks;
  /** Tracks whether the current wave was completed without taking damage. */
  perfectWaveTracker: PerfectWaveTracker;
  /** Manages procedural footstep sounds for player and zombie movement. */
  footstepManager: FootstepManager;
  /** Last-zombie triumph slow-motion + zoom effect. */
  triumphEffect: TriumphEffect;
  /** Player movement VFX (dust, brake, recoil). */
  movementVfx: PlayerMovementVFX;
  /** Room-type ambient sounds (drip, hum, wind). */
  roomAmbient: RoomAmbientManager;
  /** Achievement tracker — fires onUnlock callbacks. */
  achievementTracker: AchievementTracker;
  /** Achievement toast — shows in-game unlock notifications. */
  achievementToast: AchievementToast;
  /** Poison puddles left by corrupted zombies — ticks damage to local player. */
  poisonPuddles: PoisonPuddleManager;
}

/** Callbacks fired when a kill-streak tier is reached. */
interface StreakCallbacks {
  /** Registered listeners for streak announcements. */
  onStreak: ((text: string, tierIndex: number) => void)[];
}

/** Callbacks fired when gore events happen (renderer subscribes to these). */
interface GoreCallbacks {
  /** Registered listeners for zombie death gore (blood decals). */
  onGoreDeath: ((x: number, y: number) => void)[];
  /** Registered listeners for damage flash (vignette pulse). */
  onDamageFlash: (() => void)[];
}

interface EffectsSystems {
  eventBus: EventBus;
  waveSystem: WaveSystem;
  sessionStats: SessionStats;
  playerId: number;
  world: World;
  tileMap: TileMap;
}

/** Create all audio/VFX systems and wire callbacks (stats + effects combined). */
export function createEffects(systems: EffectsSystems): EffectsBundle {
  const audio = new AudioManager();
  const particles = new ParticleSystem();
  const screenShake = new ScreenShake();
  const hitStop = new HitStop();
  const damageNumbers = new DamageNumberManager();
  const hitmarker = new Hitmarker();
  const perfectWaveTracker = createPerfectWaveTracker();
  const footstepManager = new FootstepManager(audio, systems.world, systems.playerId);
  const triumphEffect = new TriumphEffect();
  const movementVfx = new PlayerMovementVFX(particles);
  const roomAmbient = new RoomAmbientManager(audio, systems.tileMap);
  const poisonPuddles = new PoisonPuddleManager(systems.world, systems.playerId);

  // Load settings from localStorage
  // Migrate old mute toggle → master volume 0
  if (localStorage.getItem('zk-audio-muted') === 'true' && localStorage.getItem('zk-volume-master') === null) {
    audio.setVolume(0);
    localStorage.removeItem('zk-audio-muted');
  }
  const vfxDisabled = localStorage.getItem('zk-vfx-disabled') === 'true';
  let goreLevel = getSavedGoreLevel();
  if (vfxDisabled) {
    particles.setEnabled(false);
    screenShake.setEnabled(false);
    hitStop.setEnabled(false);
    damageNumbers.setEnabled(false);
    hitmarker.setEnabled(false);
    movementVfx.setEnabled(false);
  }

  // Kill-streak tracker
  const killStreakTracker = new KillStreakTracker();
  const streakCallbacks: StreakCallbacks = { onStreak: [] };

  // Map streak tier keys to audio sound IDs
  const streakAudioMap: Record<string, string> = {
    double_kill: 'streak_double',
    multi_kill: 'streak_multi',
    mega_kill: 'streak_mega',
    ultra_kill: 'streak_ultra',
    monster_kill: 'streak_monster',
    god_like: 'streak_god',
  };

  // Map streak tier keys to tier index for intensity (0-5)
  const streakTierIndex: Record<string, number> = {
    double_kill: 0,
    multi_kill: 1,
    mega_kill: 2,
    ultra_kill: 3,
    monster_kill: 4,
    god_like: 5,
  };

  killStreakTracker.onStreak((tier) => {
    // Play streak audio
    const soundId = streakAudioMap[tier.key];
    if (soundId) {
      audio.play(soundId);
    }

    // Screen shake scales with tier
    const tierIdx = streakTierIndex[tier.key] ?? 0;
    screenShake.trigger(4 + tierIdx * 2, 200 + tierIdx * 50);

    // Notify HUD via callbacks
    const text = t(`streak.${tier.key}`);
    for (const cb of streakCallbacks.onStreak) {
      cb(text, tierIdx);
    }
  });

  // Reset streak on wave completion or game over
  systems.eventBus.on('wave:stateChanged', ({ newState }) => {
    if (newState === 'COMPLETE' || newState === 'GAME_OVER') {
      killStreakTracker.reset();
    }
    // Reset perfect wave tracker at wave start
    if (newState === 'ACTIVE') {
      perfectWaveTracker.reset();
    }
  });

  // Gore callbacks — renderer hooks into these
  const goreCallbacks: GoreCallbacks = { onGoreDeath: [], onDamageFlash: [] };

  // Respect prefers-reduced-motion
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    screenShake.setEnabled(false);
    hitStop.setEnabled(false);
    triumphEffect.setEnabled(false);
    movementVfx.setEnabled(false);
  }

  // ── Wire shooting events (stats + audio + muzzle flash / melee slash) ──
  systems.eventBus.on('shot:fired', ({ pellets, x, y, angle, weaponType, ownerEntityId }) => {
    systems.sessionStats.shotsFired += pellets;
    audio.play(`fire_${weaponType}`);
    // Visual recoil nudge for the local player
    if (ownerEntityId === systems.playerId) {
      movementVfx.triggerRecoil(angle);
    }
    if (weaponType === 'katana') {
      particles.emitDirectional('melee_slash_heavy', x, y, angle);
      screenShake.trigger(3, 120);
    } else if (weaponType === 'knife') {
      particles.emitDirectional('melee_slash', x, y, angle);
      screenShake.trigger(1, 80);
    } else {
      // Flash at the weapon muzzle, not the body center (#600 Phase 3)
      const muzzle = getMuzzleOffset(weaponType);
      particles.emitDirectional('muzzle_flash', x + Math.cos(angle) * muzzle, y + Math.sin(angle) * muzzle, angle);
      // Recoil-sway for heavy weapons
      if (weaponType === 'shotgun' || weaponType === 'rocket_launcher') {
        screenShake.trigger(3, 100);
      } else if (weaponType === 'sniper') {
        screenShake.trigger(2, 80);
      }
    }

    // Low ammo warning: play when reserve drops below 20% after firing
    if (ownerEntityId !== undefined) {
      const w = WeaponStore.get(ownerEntityId);
      if (w && w.maxReserveAmmo > 0) {
        if (w.reserveAmmo === 0 && w.ammoInMag === 0) {
          audio.play('mag_empty_click');
        } else if (w.reserveAmmo > 0 && w.reserveAmmo < w.maxReserveAmmo * 0.2) {
          audio.play('ammo_low');
        }
      }
    }
  });

  systems.eventBus.on('weapon:reloadStart', () => {
    audio.play('reload');
  });

  systems.eventBus.on('weapon:switched', () => {
    audio.play('weapon_switch');
  });

  // ── Wire wall-hit ricochet (sparks + audio) ──
  systems.eventBus.on('projectile:wallHit', ({ x, y, angle }) => {
    audio.play('ricochet');
    particles.emitDirectional('sparks', x, y, angle + Math.PI);
  });

  // ── Wire hit events (stats + audio + hitmarker + damage number + blood) ──
  systems.eventBus.on('projectile:hit', ({ damage, x, y, isMelee, angle }) => {
    systems.sessionStats.shotsHit++;
    systems.sessionStats.damageDealt += damage;
    audio.play(isMelee ? 'melee_hit' : 'hit');
    hitmarker.trigger();
    damageNumbers.spawn(x, y, damage);

    // Directional blood spray for melee, radial for ranged
    if (isMelee && angle !== undefined) {
      particles.emitDirectional('melee_blood', x, y, angle);
    } else {
      particles.emit('blood', x, y);
    }

    // Hit-stop: brief freeze on impact (stronger for melee/heavy hits)
    hitStop.trigger(isMelee ? 50 : 33);
    // Screen shake on melee hit (stronger for heavy melee weapons like katana)
    if (isMelee) {
      screenShake.trigger(damage >= 50 ? 3 : 2, damage >= 50 ? 100 : 60);
    }
    if (goreLevel >= 1) {
      particles.emit('gore_splatter', x, y);
    }
    if (goreLevel >= 2) {
      // Brutal: extra blood burst + screen shake on every hit
      particles.emit('blood', x, y);
      particles.emit('gore_splatter', x, y);
      screenShake.trigger(2, 80);
    }
  });

  // ── Wire zombie death events (wave counter + audio + loot particles + streak) ──
  systems.eventBus.on('zombie:died', ({ lootValue, x, y, countsTowardWave }) => {
    systems.waveSystem.notifyZombieDeath(countsTowardWave);
    audio.play('zombie_death');
    killStreakTracker.recordKill();
    // Always show death sparks regardless of gore/loot settings (#537)
    particles.emit('sparks', x, y);
    if (lootValue > 0) {
      audio.play('loot');
      particles.emit('loot', x, y);
    }
    if (goreLevel >= 1) {
      particles.emit('gore_burst', x, y);
      for (const cb of goreCallbacks.onGoreDeath) {
        cb(x, y);
      }
    }
    if (goreLevel >= 2) {
      // Brutal: extra gore particles + multiple blood decals + screen shake
      particles.emit('gore_burst', x, y);
      particles.emit('gore_burst', x, y);
      particles.emit('gore_splatter', x, y);
      for (const cb of goreCallbacks.onGoreDeath) {
        cb(x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20);
        cb(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30);
      }
      screenShake.trigger(4, 150);
    }

    // Tension sting when only 1 zombie remains (builds anticipation)
    if (systems.waveSystem.zombiesRemaining === 1) {
      audio.play('last_zombie_sting');
    }

    // Last-zombie triumph: slow-mo + zoom + gold burst + audio when wave completes
    if (systems.waveSystem.zombiesRemaining <= 0) {
      audio.play('triumph_sting');
      particles.emit('loot', x, y);
      particles.emit('loot', x, y);
      particles.emit('loot', x, y);
      screenShake.trigger(6, 250);
      // Trigger slow-motion + zoom (boss waves get stronger effect)
      if (systems.waveSystem.currentWaveIsBoss) {
        triumphEffect.trigger(300, 500, 1.08, 0.25);
      } else {
        triumphEffect.trigger(200, 400, 1.05, 0.3);
      }
    }
  });

  // ── Wire explosion events (audio + particles + screen shake) ──
  systems.eventBus.on('explosion:visual', ({ x, y, radius }) => {
    audio.play('explosion');
    particles.emit('explosion', x, y);
    particles.emit('smoke', x, y);
    screenShake.trigger(Math.min(radius / 10, 12), 300);
  });

  systems.eventBus.on('grenade:exploded', ({ x, y, radius }) => {
    audio.play('explosion');
    particles.emit('explosion', x, y);
    particles.emit('smoke', x, y);
    screenShake.trigger(Math.min(radius / 8, 15), 400);
  });

  // ── Wire barricade audio (moved from create-renderer.ts for consistency) ──
  systems.eventBus.on('barricade:stateChanged', ({ destroyed }) => {
    audio.play(destroyed ? 'barricade_break' : 'barricade_repair');
  });

  // ── Wire door audio ──
  systems.eventBus.on('door:stateChanged', ({ isOpen }) => {
    audio.play(isOpen ? 'door_open' : 'door_close');
  });
  systems.eventBus.on('door:damaged', () => {
    audio.play('door_damage');
  });
  systems.eventBus.on('door:destroyed', () => {
    audio.play('door_break');
  });

  // ── Wire explosive barrel audio + VFX ──
  systems.eventBus.on('barrel:exploded', ({ x, y }) => {
    audio.play('explosion');
    particles.emit('explosion', x, y);
    screenShake.trigger(18, 500);
  });

  // ── Zombie ambient sounds (periodic growls during active waves) ──
  let zombieAmbientTimer: ReturnType<typeof setInterval> | null = null;
  const zombieSounds = ['zombie_growl', 'zombie_scream'] as const;

  function startZombieAmbient(): void {
    if (zombieAmbientTimer) return;
    zombieAmbientTimer = setInterval(() => {
      if (systems.waveSystem.zombiesRemaining > 0) {
        const idx = Math.random() < 0.7 ? 0 : 1; // 70% growl, 30% scream
        audio.play(zombieSounds[idx]);
      }
    }, 3000 + Math.random() * 2000); // Every 3-5 seconds
  }

  function stopZombieAmbient(): void {
    if (zombieAmbientTimer) {
      clearInterval(zombieAmbientTimer);
      zombieAmbientTimer = null;
    }
  }

  // ── Environmental ambient sounds (periodic atmospheric one-shots during active waves) ──
  let envAmbientTimer: ReturnType<typeof setTimeout> | null = null;
  const envAmbientSounds = ['ambient_drip', 'ambient_hum', 'ambient_wind'] as const;

  function scheduleNextEnvAmbient(): void {
    // Random interval between 3-8 seconds for varied atmospheric pacing
    const delay = 3000 + Math.random() * 5000;
    envAmbientTimer = setTimeout(() => {
      // Weighted selection: hum 50% (general indoor), drip 30% (water), wind 20% (corridors)
      const roll = Math.random();
      let soundIdx: number;
      if (roll < 0.5) {
        soundIdx = 1; // ambient_hum
      } else if (roll < 0.8) {
        soundIdx = 0; // ambient_drip
      } else {
        soundIdx = 2; // ambient_wind
      }
      const sound = envAmbientSounds[soundIdx];
      if (sound) audio.play(sound);
      scheduleNextEnvAmbient();
    }, delay);
  }

  function startEnvAmbient(): void {
    if (envAmbientTimer) return;
    scheduleNextEnvAmbient();
  }

  function stopEnvAmbient(): void {
    if (envAmbientTimer) {
      clearTimeout(envAmbientTimer);
      envAmbientTimer = null;
    }
  }

  /**
   * Keep the theme's room-tone bed in step with the map.
   *
   * Runs on every wave state change rather than only on ACTIVE, so the bed is
   * also there during PREP — and so a theme rotation swaps it at the boundary
   * instead of leaving the previous floor's tone running underneath.
   */
  function syncThemeEnvLoop(): void {
    const wanted = THEMES[systems.tileMap.theme].envLoopId;
    for (const theme of Object.values(THEMES)) {
      const id = theme.envLoopId;
      if (id && id !== wanted && audio.isLoopPlaying(id)) {
        audio.stopLoop(id, MUSIC_FADE_PREP_SEC);
      }
    }
    if (wanted && !audio.isLoopPlaying(wanted)) {
      audio.playLoop(wanted, MUSIC_FADE_PREP_SEC);
    }
  }

  // ── Wire wave state audio + ambient music ──
  systems.eventBus.on('wave:stateChanged', ({ newState, waveNumber }) => {
    syncThemeEnvLoop();
    if (newState === 'ACTIVE') {
      audio.play('wave_start');
      // Boss waves get their own theme (falls back to synth ambient when the file is
      // unavailable); otherwise the map theme decides the wave ambience.
      audio.crossfadeLoops(
        'ambient_prep',
        isBossWave(waveNumber, waveConfig)
          ? 'ambient_boss'
          : THEMES[systems.tileMap.theme].ambientLoopId,
        MUSIC_FADE_ACTIVE_SEC,
      );
      startZombieAmbient();
      startEnvAmbient();
    } else if (newState === 'COMPLETE') {
      audio.play('wave_complete');
      audio.stopLoop('ambient_wave', MUSIC_FADE_PREP_SEC);
      audio.stopLoop('ambient_boss', MUSIC_FADE_PREP_SEC);
      // Theme ambiences may differ from the default wave loop — stop those too.
      const themedLoop = THEMES[systems.tileMap.theme].ambientLoopId;
      if (themedLoop !== 'ambient_wave') audio.stopLoop(themedLoop, MUSIC_FADE_PREP_SEC);
      audio.playLoop('ambient_prep', MUSIC_FADE_PREP_SEC);
      stopZombieAmbient();
      stopEnvAmbient();
      // Gold screen flash for wave completion
      const flash = document.createElement('div');
      flash.className = 'wave-complete-flash';
      document.body.appendChild(flash);
      flash.addEventListener('animationend', () => { flash.remove(); });
    } else if (newState === 'GAME_OVER') {
      audio.play('game_over');
      audio.stopAllLoops();
      stopZombieAmbient();
      stopEnvAmbient();
    }
  });

  // ── Wire player downed/revived (audio + particles + screen shake) ──
  systems.eventBus.on('player:downed', ({ x, y }) => {
    audio.play('player_downed');
    particles.emit('blood', x, y);
    particles.emit('blood', x, y);
    screenShake.trigger(6, 200);
    if (goreLevel >= 1) {
      particles.emit('gore_burst', x, y);
      for (const cb of goreCallbacks.onDamageFlash) {
        cb();
      }
    }
    if (goreLevel >= 2) {
      // Brutal: intense screen shake + extra gore
      particles.emit('gore_burst', x, y);
      particles.emit('gore_burst', x, y);
      screenShake.trigger(10, 350);
    }
  });

  systems.eventBus.on('player:revived', ({ x, y }) => {
    audio.play('player_revived');
    particles.emit('sparks', x, y);
    particles.emit('loot', x, y);
  });

  // ── Wire player damage flash (vignette pulse when local player takes damage) ──
  // Fired directly by game systems in SP, and by StateSync snapshot delta in MP.
  systems.eventBus.on('player:damaged', () => {
    perfectWaveTracker.recordDamage();
    if (goreLevel >= 1) {
      for (const cb of goreCallbacks.onDamageFlash) {
        cb();
      }
    }
    // Health critical warning sound when HP drops below 20%
    const health = HealthStore.get(systems.playerId);
    if (health && health.current > 0 && health.current < health.max * 0.2) {
      audio.play('health_critical');
    }
  });

  // ── Wire deployable trigger events (audio + particles) ──
  systems.eventBus.on('deployable:triggered', ({ type, x, y }) => {
    if (type === 'banana') {
      audio.play('banana_slip');
      particles.emit('sparks', x, y);
    } else if (type === 'firecracker') {
      audio.play('firecracker_pop');
      particles.emit('sparks', x, y);
      particles.emit('smoke', x, y);
    }
  });

  // Mine explosion reuses grenade:exploded (already wired above) which plays
  // mine_explode sound would duplicate — mines use the stronger explosion sound.
  // Override mine specifically:
  systems.eventBus.on('deployable:distract', ({ x, y }) => {
    // Firecracker distraction: small visual pop
    particles.emit('sparks', x, y);
  });

  // ── Wire item pickup (audio + particles) ──
  // Looting a container: the wooden thud of it opening. The item that falls out
  // fires 'item:spawned' on its own, so this is only the container itself (#597).
  systems.eventBus.on('container:looted', ({ x, y }) => {
    audio.play('barricade_repair');
    particles.emit('loot', x, y);
  });

  // Portal hop (#596). Both ends spark: the entrance says "gone", the exit says
  // "there" — without the second burst a teammate just sees someone vanish.
  systems.eventBus.on('portal:used', ({ x, y, toX, toY }) => {
    audio.play('portal_use');
    particles.emit('sparks', x, y);
    particles.emit('sparks', toX, toY);
  });

  systems.eventBus.on('item:picked', ({ x, y, itemType }) => {
    audio.play('item_pickup');
    particles.emit('sparks', x, y);

    if (itemType === 'coins') {
      particles.emit('coin_rain', x, y);
    }
    // nuke: ItemPickupSystem also emits 'explosion:visual' for this pickup, and
    // that handler (below) already covers the audio, explosion/smoke particles,
    // and screen shake — adding them here would double them up. What it does
    // NOT cover is the full-screen blast flash, which is what sells a 420px
    // radius as "the screen just got cleared".
    if (itemType === 'nuke' && !vfxDisabled) {
      const flash = document.createElement('div');
      flash.className = 'nuke-flash';
      document.body.appendChild(flash);
      setTimeout(() => { flash.remove(); }, 700);
    }
  });

  // Broken ceiling light discharging: sparks + a short metallic zap. Small and
  // frequent by design — the ricochet synth already has a 90 ms cooldown, which
  // keeps several broken lights in one room from stacking into noise.
  systems.eventBus.on('light:sparked', ({ x, y }) => {
    particles.emit('sparks', x, y);
    audio.play('ricochet');
  });

  // ── Wire boss events (audio + particles + screen shake) ──
  systems.eventBus.on('boss:spawned', () => {
    audio.play('boss_spawn');
    audio.play('boss_roar');
  });

  // Telegraph: slam windup (rumble + small shake before impact)
  systems.eventBus.on('boss:slamStart', ({ x, y }) => {
    audio.play('boss_slam_windup');
    particles.emit('smoke', x, y);
    screenShake.trigger(3, 300);
  });

  systems.eventBus.on('boss:slamImpact', ({ x, y }) => {
    audio.play('boss_slam');
    particles.emit('boss_slam', x, y);
    particles.emit('smoke', x, y);
    screenShake.trigger(18, 400);
  });

  // Telegraph: charge windup audio before charge begins
  systems.eventBus.on('boss:chargeStart', ({ x, y }) => {
    audio.play('boss_charge');
    particles.emit('boss_charge_dust', x, y);
    screenShake.trigger(4, 200);
  });

  systems.eventBus.on('boss:summon', ({ x, y }) => {
    audio.play('boss_summon');
    particles.emit('boss_summon', x, y);
  });

  // Screamer howl: siren audio (the expanding ring is drawn in setup-scene)
  systems.eventBus.on('zombie:screamed', () => {
    audio.play('screamer_siren');
  });

  // Tentacle windup: wet squelch + smoke at every telegraphed emergence point
  systems.eventBus.on('boss:tentacleWindup', ({ positions }) => {
    audio.play('tentacle_emerge');
    for (const p of positions) {
      particles.emit('smoke', p.x, p.y);
    }
  });

  systems.eventBus.on('boss:bolt', ({ x, y }) => {
    audio.play('boss_bolt');
    particles.emit('sparks', x, y);
  });

  systems.eventBus.on('boss:phaseShift', ({ fromX, fromY, toX, toY }) => {
    audio.play('boss_phase_shift');
    particles.emit('boss_phase_shift', fromX, fromY);
    particles.emit('boss_phase_shift', toX, toY);
    screenShake.trigger(8, 200);
  });

  // Enrage: dramatic audio + screen shake + red vignette pulse
  systems.eventBus.on('boss:enraged', () => {
    audio.play('boss_enrage');
    screenShake.trigger(10, 400);
    if (!vfxDisabled) {
      const flash = document.createElement('div');
      flash.className = 'boss-enrage-flash';
      document.body.appendChild(flash);
      setTimeout(() => { flash.remove(); }, 700);
    }
  });

  // Hive Mind phase escalation: sound + shake + violet screen flash
  // (had ZERO consumers before Dark Descent II — the boss escalated silently)
  systems.eventBus.on('boss:phaseChange', ({ x, y }) => {
    audio.play('boss_phase_shift');
    screenShake.trigger(8, 300);
    particles.emit('boss_phase_shift', x, y);
    if (!vfxDisabled) {
      const flash = document.createElement('div');
      flash.className = 'boss-phase-flash';
      document.body.appendChild(flash);
      setTimeout(() => { flash.remove(); }, 900);
    }
  });

  systems.eventBus.on('boss:died', ({ entityId, x, y }) => {
    systems.sessionStats.bossesKilled++;
    achievementTracker.onBossKilled();
    audio.play('boss_death');
    particles.emit('boss_death', x, y);
    particles.emit('explosion', x, y);
    particles.emit('smoke', x, y);
    // Boss loot explosion: 4x loot particles
    for (let i = 0; i < 4; i++) {
      particles.emit('loot', x, y);
    }
    screenShake.trigger(20, 500);
    // Victory moment: hit-stop + slow-mo zoom + coin fountain at the boss
    hitStop.trigger(90);
    triumphEffect.trigger(400, 700, 1.1, 0.25);
    for (let i = 0; i < 3; i++) {
      particles.emit('coin_rain', x, y);
    }
    // Crossfade back to the wave ambience when the fight continues
    // (works in SP and MP — counts living zombie entities in the local world)
    let zombiesLeft = 0;
    for (const [zEntity] of systems.world.query(ZombieTagStore)) {
      if (zEntity === entityId) continue;
      const zHealth = HealthStore.get(zEntity);
      if (zHealth && zHealth.current > 0) zombiesLeft++;
    }
    if (zombiesLeft > 0 && audio.isLoopPlaying('ambient_boss')) {
      audio.crossfadeLoops(
        'ambient_boss',
        THEMES[systems.tileMap.theme].ambientLoopId,
        MUSIC_FADE_ACTIVE_SEC,
      );
    }
    // Intense gold screen flash
    const flash = document.createElement('div');
    flash.className = 'boss-kill-flash';
    document.body.appendChild(flash);
    flash.addEventListener('animationend', () => { flash.remove(); });
  });

  // ── Achievement Tracker ──
  const achievementToast = new AchievementToast();
  const achievementDefs = achievementsJson.achievements as unknown as readonly AchievementDef[];
  const achievementTracker = new AchievementTracker(achievementDefs, (def) => {
    achievementToast.show(def);
    audio.play('achievement_unlock');
    // Gold screen flash for achievement unlock
    const flash = document.createElement('div');
    flash.style.cssText = `
      position:fixed;inset:0;pointer-events:none;z-index:190;
      background:oklch(0.85 0.15 85 / 0.18);
      animation:wave-complete-flash-anim 600ms ease-out forwards;
    `;
    document.body.appendChild(flash);
    flash.addEventListener('animationend', () => { flash.remove(); });
  });

  // Wire achievement events + poison puddles
  systems.eventBus.on('zombie:died', ({ x, y, zombieType }) => {
    // Check local player's current weapon to detect melee kills
    const weapon = WeaponStore.get(systems.playerId);
    const isMelee = weapon?.isMelee === true;
    achievementTracker.onZombieKilled(isMelee);

    // Corrupted zombies leave a poison puddle on death
    if (zombieType === 'corrupted') {
      poisonPuddles.spawn(x, y);
      // Green toxic burst particles
      particles.emit('poison_burst', x, y);
    }
  });

  systems.eventBus.on('wave:stateChanged', ({ newState, waveNumber }) => {
    if (newState === 'COMPLETE') {
      achievementTracker.onWaveComplete(waveNumber, perfectWaveTracker.isPerfect);
    }
    if (newState === 'GAME_OVER') {
      achievementTracker.resetSession();
    }
    if (newState === 'ACTIVE') {
      achievementTracker.resetSession();
    }
  });

  systems.eventBus.on('player:revived', () => {
    achievementTracker.onRevive();
  });

  // God Like achievement: check when streak tier fires
  killStreakTracker.onStreak((tier) => {
    if (tier.key === 'god_like') {
      achievementTracker.onGodLike();
    }
  });

  return {
    audio, particles, screenShake, hitStop, damageNumbers, hitmarker, killStreakTracker,
    get goreLevel() { return goreLevel; },
    setGoreLevel(level: GoreLevel) { goreLevel = level; },
    goreCallbacks,
    streakCallbacks,
    perfectWaveTracker,
    footstepManager,
    triumphEffect,
    movementVfx,
    roomAmbient,
    achievementTracker,
    achievementToast,
    poisonPuddles,
  };
}
