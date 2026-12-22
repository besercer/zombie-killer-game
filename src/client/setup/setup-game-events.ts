import { getSavedClass, waveConfig, weatherConfig } from '@shared/config';
import { DIFFICULTY_PRESETS, getSavedDifficulty, NIGHTMARE_UNLOCK_WAVE, isNightmareUnlocked, unlockNightmare, type DifficultyPreset } from '@shared/config/difficulty';
import { CurrencyStore } from '@shared/game/components/currency';
import { ItemStore } from '@shared/game/components/item';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import { refillAllAmmo } from '@shared/game/shop/shop-actions';
import type { GameStateMachine } from '@shared/game/state/game-state-machine';
import type { WaveModifier } from '@shared/game/systems/wave-modifier';
import { getModifierScaling, MODIFIER_COLORS } from '@shared/game/systems/wave-modifier';
import { WaveState } from '@shared/game/systems/wave-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import type { TileMap } from '@shared/map/tile-map';

import { MUSIC_FADE_MENU_SEC, MUSIC_FADE_PREP_SEC } from '../audio/audio-manager';
import type { CampaignState, Medal } from '../game/campaign/campaign-state';
import { progressionStore } from '../game/progression/progression-store';
import { weatherLighting } from '../game/rendering/lighting-controller';
import { AMBIENT_RADIUS, LIGHT_RADIUS, setAmbientRadiusOverride, setLightRadiusOverride } from '../game/rendering/visibility';
import { WaveKillTracker } from '../game/wave-kill-tracker';
import { t } from '../i18n/translator';
import type { InputManager } from '../input/input-manager';
import type { ConnectionManager } from '../network/connection';
import type { StateSync } from '../network/state-sync';
import { checkAuthStatus } from '../ui/auth/auth-overlay';
import type { AuthOverlay } from '../ui/auth/auth-overlay';
import type { CampaignOverlay } from '../ui/campaign/campaign-overlay';
import type { HudOverlay } from '../ui/hud/hud-overlay';
import type { LeaderboardOverlay } from '../ui/leaderboard/leaderboard-overlay';
import type { LobbyManager } from '../ui/lobby/lobby-manager';
import type { MenuManager } from '../ui/menus/menu-manager';
import { showProgressionResult } from '../ui/menus/progression-views';
import { BossIntroOverlay } from '../ui/overlays/boss-intro-overlay';
import type { ShopManager } from '../ui/shop/shop-manager';

import type { EffectsBundle } from './create-effects';
import type { SystemsBundle } from './create-systems';
import type { SceneResetRefs } from './create-ui';
import { maybeRotateMapForWave } from './map-rotation';
import { resetGame } from './reset-game';

/** Matches waves.json hordeEvent.warningSec — the siren/banner lead time. */
const HORDE_WARNING_MS = (waveConfig.hordeEvent?.warningSec ?? 3) * 1000;

interface GameEventsDeps {
  world: World;
  playerId: number;
  tileMap: TileMap;
  eventBus: EventBus;
  gameState: GameStateMachine;
  waveSystem: WaveSystem;
  connection: ConnectionManager;
  input: InputManager;
  hud: HudOverlay;
  menus: MenuManager;
  shop: ShopManager;
  lobby: LobbyManager;
  leaderboard: LeaderboardOverlay;
  auth: AuthOverlay;
  campaignState: CampaignState;
  campaignOverlay: CampaignOverlay;
  effects: EffectsBundle;
  systems: SystemsBundle;
  getMapSeed: () => string;
  getOnMapRebuilt: () => (() => void) | null;
  getDifficulty: () => DifficultyPreset;
  setDifficulty: (d: DifficultyPreset) => void;
  isMultiplayerActive: () => boolean;
  stopMultiplayerSession: () => void;
  showShop: () => void;
  /** Live getter for MP state-sync (null in SP or before session starts). */
  getStateSync: () => StateSync | null;
  /** Raw overlay DOM elements for click audio delegation. */
  overlayElements: HTMLElement[];
  /** Scene renderer references for reset cleanup (populated by createRenderer). */
  sceneRefs: SceneResetRefs;
}

/** Wire EventBus subscriptions for game state, wave state, boss events, and UI handlers. */
export function setupGameEvents(deps: GameEventsDeps): void {
  const {
    world, playerId, tileMap, eventBus, gameState, waveSystem, connection, input,
    hud, menus, shop, lobby, leaderboard, auth, campaignState, campaignOverlay, effects, systems,
    getMapSeed, getOnMapRebuilt, getDifficulty, setDifficulty,
    isMultiplayerActive, stopMultiplayerSession, showShop, getStateSync, sceneRefs,
  } = deps;

  const { sessionStats, navGrid } = systems;

  // Kill-per-wave tracker for game-over bar chart
  const killTracker = new WaveKillTracker();

  // In MP the local waveSystem.waveNumber stays at 1 (markReady is not called).
  // Use the server-provided wave number from stateSync when connected.
  const getWaveNumber = () =>
    connection.connected
      ? (getStateSync()?.lastWaveInfo?.waveNumber ?? 1)
      : waveSystem.waveNumber;

  // Track campaign result for game-over screen
  let campaignResult: 'success' | 'failure' | undefined;
  /** Medal earned by the run that just concluded — shown on the game-over screen. */
  let campaignMedal: Medal | null = null;

  /**
   * Conclude a campaign mission as a success.
   *
   * This used to be copy-pasted at **four** call sites (wave end, `zombie:died`,
   * `boss:died`, `item:picked`), which is why the bonus objectives stayed pure
   * decoration for so long: adding an evaluation meant remembering four places.
   *
   * Input is disabled before the state transition, not after: the wave system's
   * completeDelay would otherwise advance into the next PREP while the
   * game-over screen is already up (#561).
   */
  const concludeMissionSuccess = (): void => {
    input.enabled = false;
    campaignResult = 'success';

    // "Cleared early" — the objective was met before the last allotted wave.
    const allotted = campaignState.mission?.objective.waves;
    if (allotted !== undefined && getWaveNumber() < allotted) {
      campaignState.notifySpeedClear();
    }

    const bonusMet = campaignState.isBonusObjectiveMet();
    campaignMedal = campaignState.earnedMedal();

    const missionId = campaignState.mission?.id;
    if (missionId) {
      campaignState.completeMission(missionId);
      if (campaignMedal) campaignState.awardMedal(missionId, campaignMedal);
    }

    if (bonusMet) {
      const reward = campaignState.mission?.bonusObjective?.reward ?? 0;
      if (reward > 0) {
        const currency = world.getComponent(playerId, CurrencyStore);
        if (currency) currency.amount += reward;
      }
      effects.audio.play('achievement_unlock');
      hud.showBanner(t('campaign.bonusComplete', { reward: String(reward) }), 3500);
    }

    hud.showBanner(t('campaign.missionComplete'), 4000);
    gameState.gameOver();
  };

  /** Conclude the mission if its objective is met and it has not concluded yet. */
  const concludeMissionIfMet = (): void => {
    if (campaignResult) return;
    if (!campaignState.isObjectiveMet(getWaveNumber())) return;
    concludeMissionSuccess();
  };

  // Map rotation entry point shared by the SP trigger (PREP boundary) and
  // the MP paths (map:rotate barrier + snapshot safety net). No-ops when the
  // wave's theme already matches the map.
  const rotateForWave = (wave: number): boolean =>
    maybeRotateMapForWave(
      {
        world,
        tileMap,
        navGrid,
        spawnSystem: systems.spawnSystem,
        hazardSystem: systems.hazardSystem,
        brokenLightSparkSystem: systems.brokenLightSparkSystem,
        lootContainerSystem: systems.lootContainerSystem,
        portalInteractionSystem: systems.portalInteractionSystem,
        projectileManager: systems.projectileManager,
        onMapRebuilt: getOnMapRebuilt() ?? undefined,
        poisonPuddles: effects.poisonPuddles,
        visuals: deps.sceneRefs,
        showBanner: (text, duration) => { hud.showBanner(text, duration); },
      },
      getMapSeed(),
      wave,
    );

  // ── Prestige progression ──

  // Warm the sync localStorage cache for the main-menu rank badge
  void progressionStore.getState().catch(() => undefined);

  // Attach the per-player MP listeners once per socket instance.
  // Logged-in MP players receive their XP grant via 'progression:update'
  // (server-authoritative) — the client never POSTs for those runs.
  let wiredSocket: unknown = null;
  const ensureSocketListeners = (): void => {
    const sock = connection.raw;
    if (!sock || sock === wiredSocket) return;
    wiredSocket = sock;
    sock.on('progression:update', (payload) => {
      showProgressionResult(progressionStore.applyServerUpdate(payload));
    });
    // Theme-boundary barrier: the server has rebuilt — derive the same map
    // locally from (seedCode, wave). Carries no map data by design.
    sock.on('map:rotate', ({ wave }) => {
      rotateForWave(wave);
    });
    // Safety net for late joiners and reconnects that missed the barrier:
    // any snapshot on a stale theme forces the same deterministic rebuild.
    sock.on('state', (snapshot) => {
      rotateForWave(snapshot.wave.waveNumber);
    });
  };

  // Submit the finished run: daily-challenge progress first (so fresh
  // completions count towards XP immediately), then the XP grant.
  const submitRunProgression = async (): Promise<void> => {
    const rawAccuracy = sessionStats.shotsFired > 0 ? sessionStats.shotsHit / sessionStats.shotsFired : 0;
    const runResult = {
      wave: getWaveNumber(),
      kills: waveSystem.zombiesKilled,
      bossKills: sessionStats.bossesKilled,
      isMultiplayer: connection.connected,
      difficulty: getDifficulty().label,
      challengeCompletions: 0, // server-derived for accounts; guests earn none (challenges are account-only)
    };
    try {
      const user = await checkAuthStatus();
      if (user) {
        // Daily challenges are evaluated server-side (fire-and-forget)
        await fetch('/api/v1/challenges/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            wave: runResult.wave,
            kills: runResult.kills,
            accuracy: Math.max(0, Math.min(1, rawAccuracy)),
            bossKills: runResult.bossKills,
            characterClass: getSavedClass(),
            difficulty: runResult.difficulty,
            damageDealt: sessionStats.damageDealt,
            noDamageWaves: 0,
            playerCount: 1,
          }),
        });
      }
    } catch {
      // challenge submission must never block the XP grant
    }
    const update = await progressionStore.applyRunResult(runResult).catch(() => null);
    if (update) showProgressionResult(update);
  };

  // React to game state changes via EventBus
  eventBus.on('game:stateChanged', ({ newState, prevState }) => {
    ensureSocketListeners();
    const missionName = campaignState.isActive
      ? t(`campaign.mission.${campaignState.mission?.id ?? ''}.name`)
      : undefined;
    menus.show(newState, {
      wave: getWaveNumber(),
      kills: waveSystem.zombiesKilled,
      shotsFired: sessionStats.shotsFired,
      shotsHit: sessionStats.shotsHit,
      damageDealt: sessionStats.damageDealt,
      isMultiplayer: connection.connected,
      seedCode: newState === 'GAME_OVER' ? getMapSeed() : undefined,
      campaignResult: newState === 'GAME_OVER' ? campaignResult : undefined,
      missionName: newState === 'GAME_OVER' ? missionName : undefined,
      campaignMastered: newState === 'GAME_OVER' && campaignResult === 'success' && campaignState.isCampaignComplete,
      campaignMedal: newState === 'GAME_OVER' && campaignResult === 'success' ? campaignMedal : null,
      killsPerWave: newState === 'GAME_OVER' ? killTracker.getKillsPerWave() : undefined,
      durationMs: newState === 'GAME_OVER' ? Date.now() - sessionStats.gameStartTime : undefined,
    });

    // The `zk-campaign-mastered` flag used to be written here and read nowhere:
    // the mission-select badge derives from `campaignState.isCampaignComplete`,
    // which is the same fact computed from the completions that are already
    // persisted. Two sources for one fact, one of them dead — removed.

    // Unlock Nightmare difficulty when reaching the required wave on Extreme (endless only)
    if (newState === 'GAME_OVER' && !campaignState.isActive && !isNightmareUnlocked()) {
      const wave = getWaveNumber();
      if (getDifficulty().label === 'extreme' && wave >= NIGHTMARE_UNLOCK_WAVE) {
        unlockNightmare();
        hud.showBanner(t('difficulty.nightmareUnlocked'), 4000);
      }
    }

    // Persist last-game stats + accumulate totals for quick-stats panel (endless only)
    if (newState === 'GAME_OVER' && !campaignState.isActive) {
      const wave = getWaveNumber();
      const kills = waveSystem.zombiesKilled;
      const seed = getMapSeed();
      const elapsed = Date.now() - sessionStats.gameStartTime;

      localStorage.setItem('zk-last-game', JSON.stringify({ wave, kills, seed }));

      // Accumulate totals
      const prevBest = parseInt(localStorage.getItem('zk-best-wave') ?? '0', 10);
      if (wave > prevBest) {
        localStorage.setItem('zk-best-wave', String(wave));
      }
      const prevKills = parseInt(localStorage.getItem('zk-total-kills') ?? '0', 10);
      localStorage.setItem('zk-total-kills', String(prevKills + kills));
      const prevTime = parseInt(localStorage.getItem('zk-total-time') ?? '0', 10);
      localStorage.setItem('zk-total-time', String(prevTime + elapsed));
    }

    // Prestige XP for the finished run (endless AND campaign).
    // Guest: local calc. Logged-in SP: REST. Logged-in MP: socket grant only.
    if (newState === 'GAME_OVER') {
      void submitRunProgression();
    }

    // Block all game input during non-gameplay states (prevents shooting through overlays)
    if (newState === 'GAME_OVER' || newState === 'MAIN_MENU') {
      input.enabled = false;
    }

    if (newState === 'IN_GAME') {
      input.enabled = true;
      // Reset game state when starting a new game (not on resume from pause)
      if (prevState === 'MAIN_MENU' || prevState === 'GAME_OVER') {
        campaignResult = undefined;
        killTracker.reset();
        // In campaign mode, difficulty is already set by the mission launcher.
        // In endless mode, re-read from localStorage.
        if (!campaignState.isActive) {
          setDifficulty(DIFFICULTY_PRESETS[getSavedDifficulty()]);
        }
        resetGame({
          world, playerId, tileMap, navGrid, eventBus,
          waveSystem, spawnSystem: systems.spawnSystem, sessionStats, effects, hud,
          zombieDeathSystem: systems.zombieDeathSystem,
          doorDamageSystem: systems.doorDamageSystem,
          doorInteractionSystem: systems.doorInteractionSystem,
          lightInteractionSystem: systems.lightInteractionSystem,
          hazardSystem: systems.hazardSystem,
          brokenLightSparkSystem: systems.brokenLightSparkSystem,
          lootContainerSystem: systems.lootContainerSystem,
          portalInteractionSystem: systems.portalInteractionSystem,
          bossAISystem: systems.bossAISystem,
          itemSpawnSystem: systems.itemSpawnSystem,
          healthSystem: systems.healthSystem,
          zombieManager: systems.zombieManager,
          projectileManager: systems.projectileManager,
          mapSeed: getMapSeed(),
          // MP: build the map of the server's current wave (late joiners land
          // on the right theme). SP restart always descends from wave 1.
          initialWave: connection.connected ? getWaveNumber() : 1,
          onMapRebuilt: getOnMapRebuilt() ?? undefined,
          difficulty: getDifficulty(),
          bloodDecals: deps.sceneRefs.bloodDecals,
          bloodWallDecals: deps.sceneRefs.bloodWallDecals,
          blastWaveRenderer: deps.sceneRefs.blastWaveRenderer,
          meleeArcRenderer: deps.sceneRefs.meleeArcRenderer,
          bossHazardRenderer: deps.sceneRefs.bossHazardRenderer,
          bossTelegraphRenderer: deps.sceneRefs.bossTelegraphRenderer,
          vignette: deps.sceneRefs.vignette,
        });
      }
      hud.show();
      lobby.hide();
      // Start ambient music when game begins (first wave is always PREP)
      effects.audio.playLoop('ambient_prep', MUSIC_FADE_PREP_SEC);
    } else if (newState === 'MAIN_MENU') {
      hud.hide();
      shop.hide();
      bossIntro.cancel();
      // Clear weather (e.g. quitting to menu mid-wave — no wave event fires)
      clearWeather(0);
      effects.audio.stopAllLoops();
      // Atmospheric menu music
      effects.audio.playLoop('ambient_menu', MUSIC_FADE_MENU_SEC);
      // Clear campaign state on return to menu
      campaignState.clearMission();
      campaignOverlay.hide();
      // Clean up multiplayer session
      if (isMultiplayerActive()) {
        stopMultiplayerSession();
      }
      // Disconnect from server when quitting to main menu
      if (connection.connected) {
        connection.leaveRoom();
      }
    } else {
      hud.hide();
      shop.hide();
    }
  });

  // Boss intro cinematic (SP: plays before the wave starts; MP: on boss:spawned)
  const bossIntro = new BossIntroOverlay(() => { effects.audio.play('boss_roar'); });

  // Wire "Ready" button in HUD to start next wave
  function triggerReady(): void {
    if (connection.connected) {
      // MP: server is authoritative — send ready action, don't touch local WaveSystem
      // (StateSync emits wave:stateChanged when server transitions, preventing duplicate events)
      connection.sendInput({
        seq: 0, keys: [], mouseAngle: 0, mouseDown: false,
        actions: [{ type: 'ready' }],
      });
    } else {
      // SP: boss waves get their cinematic BEFORE the wave starts — the ready
      // click is the autoplay gesture, markReady fires when the intro ends.
      const upcomingBossType = waveSystem.currentWaveIsBoss ? waveSystem.bossType : undefined;
      if (upcomingBossType !== undefined && bossIntro.willPlayVideo(upcomingBossType)) {
        if (!bossIntro.isPlaying) {
          bossIntro.play(upcomingBossType, () => { waveSystem.markReady(); });
        }
      } else {
        // Fallback path (no video / cinematics off): start immediately
        waveSystem.markReady();
      }
    }
    effects.audio.play('ui_click');
  }
  hud.setReadyCallback(() => {
    // SP: guard on local WaveSystem state. MP: guard on inPrepPhase set by StateSync events.
    const canReady = connection.connected ? inPrepPhase : waveSystem.state === WaveState.PREP;
    if (canReady) {
      triggerReady();
    }
  });

  // Mid-wave horde surge: siren + banner + red pulse.
  // In SP this fires from inside world.update(), in MP it is synthesized from
  // snapshot deltas in state-sync — presentation only, never touch the ECS here.
  eventBus.on('wave:hordeEvent', ({ phase }) => {
    if (phase === 'warning') {
      effects.audio.play('screamer_siren');
      effects.screenShake.trigger(4, 400);
      hud.showBanner(t('hud.hordeIncoming'), HORDE_WARNING_MS);
      const pulse = document.createElement('div');
      pulse.className = 'horde-warning-flash';
      document.body.appendChild(pulse);
      setTimeout(() => { pulse.remove(); }, HORDE_WARNING_MS);
    } else if (phase === 'started') {
      effects.audio.play('wave_start');
      hud.showBanner(t('hud.hordeStarted'));
    }
  });

  // Wire wave state → game state + banners + shop via EventBus
  let inPrepPhase = false;
  eventBus.on('wave:stateChanged', ({ newState: state, waveNumber: wave }) => {
    // Skip wave transitions if campaign already concluded (prevents COMPLETE→PREP race
    // where WaveSystem completeDelay expires before campaign gameOver fires)
    if (campaignResult && state !== 'GAME_OVER') return;

    if (state === 'GAME_OVER') {
      shop.hide();
      inPrepPhase = false;
      bossIntro.cancel();
      clearWeather(wave);
      // In campaign mode, show mission failed banner
      if (campaignState.isActive) {
        campaignResult = 'failure';
        hud.showBanner(t('campaign.missionFailed'), 3000);
      }
      gameState.gameOver();
    } else if (state === 'ACTIVE') {
      shop.hide();
      inPrepPhase = false;
      refillAllAmmo(world, playerId);
      killTracker.advanceWave(wave);

      // Determine active modifier (SP: local WaveSystem, MP: stateSync)
      const mod: WaveModifier | undefined = connection.connected
        ? (getStateSync()?.lastWaveInfo?.modifier as WaveModifier | undefined)
        : waveSystem.currentModifier;

      // Wave-based atmosphere dimming (progressive darkness)
      applyAtmosphereDimming(wave);

      // Apply darkness modifier (overrides atmosphere if darker)
      if (mod) {
        const ms = getModifierScaling(mod);
        if (ms.lightRadiusOverride > 0) {
          setLightRadiusOverride(ms.lightRadiusOverride);
        }
      }

      // Weather modifiers: precipitation visuals + lighting profile + sound loops
      applyWeather(mod, wave);

      // Campaign: show wave progress (e.g. "WAVE 2/5")
      if (campaignState.isActive && campaignState.mission?.objective.waves) {
        const total = campaignState.mission.objective.waves;
        hud.showBanner(t('campaign.hud.wave', { current: wave, total }));
      } else if (mod) {
        const modLabel = t(`modifier.${mod}`);
        hud.showBanner(`${t('wave.banner', { wave })}\n${modLabel}`);
        hud.setModifier(mod, MODIFIER_COLORS[mod]);
      } else {
        hud.showBanner(t('wave.banner', { wave }));
        hud.setModifier(undefined);
      }
    } else if (state === 'COMPLETE') {
      // Stop weather + restore default visibility, then re-apply atmosphere
      clearWeather(wave);
      applyAtmosphereDimming(wave);
      hud.setModifier(undefined);

      // Clean up all remaining zombies (dying + alive) so the map is clear during PREP
      systems.zombieDeathSystem.reset();
      systems.zombieManager.despawnAll();
      systems.doorDamageSystem.reset();

      // Clean up items from the completed wave
      for (const [entity] of world.query(ItemStore)) {
        world.destroyEntity(entity);
      }

      // Campaign: check if mission objective is met after wave completes
      if (campaignState.isActive) {
        if (campaignState.isObjectiveMet(wave + 1)) {
          // Concludes immediately to stop the wave system — otherwise
          // completeDelay expires and advances to the next wave's PREP (#561).
          concludeMissionSuccess();
          return;
        }
        // Check if objective failed (e.g. all barricades destroyed in protect mode)
        if (campaignState.isObjectiveFailed()) {
          input.enabled = false;
          campaignResult = 'failure';
          hud.showBanner(t('campaign.missionFailed'), 3000);
          gameState.gameOver();
          return;
        }
        // Check if we've exceeded the wave limit for the mission
        const missionWaves = campaignState.mission?.objective.waves;
        if (missionWaves && wave > missionWaves) {
          // Wave limit reached without meeting objective → fail
          campaignResult = 'failure';
          hud.showBanner(t('campaign.missionFailed'), 3000);
          gameState.gameOver();
          return;
        }
      }

      const kills = waveSystem.zombiesKilled;
      const earned = waveSystem.zombiesKilled * 15; // approximate loot earned
      const perfect = effects.perfectWaveTracker.isPerfect;
      // Feeds the no_damage_wave bonus. The tracker is wave-scoped, so it has to
      // be read here — a mission-wide flag could not tell "one clean wave" from
      // "no damage at all".
      if (perfect && campaignState.isActive) campaignState.notifyPerfectWave();

      // Celebration: coin rain particles + triumph audio
      effects.audio.play('wave_triumph');
      // Emit coin rain around center of map
      const cx = tileMap.pixelWidth / 2;
      const cy = tileMap.pixelHeight / 2;
      effects.particles.emit('coin_rain', cx, cy);

      hud.showWaveCompleteBanner(
        t('wave.complete'),
        `${String(kills)} Kills | $${String(earned)}`,
        3500,
        { kills, gold: earned, perfect },
      );
    } else if (wave >= 1) {
      // PREP phase — the descent may move to a new theme at the wave boundary.
      // SP only: in MP the server is authoritative and announces via map:rotate.
      inPrepPhase = true;
      // Preload the boss intro video while the player shops
      const upcomingBoss = connection.connected
        ? (getStateSync()?.lastWaveInfo?.isBossWave ? getStateSync()?.lastWaveInfo?.bossType : undefined)
        : (waveSystem.currentWaveIsBoss ? waveSystem.bossType : undefined);
      if (upcomingBoss !== undefined) bossIntro.preload(upcomingBoss);
      const rotated = !connection.connected && rotateForWave(wave);
      // The descend banner owns the screen during a rotation.
      if (!rotated) hud.showBanner(t('shop.pressToOpen'), 3000);
    }
  });

  // Boss wave announcements (cinematic if available, splash-art banner otherwise)
  eventBus.on('boss:spawned', ({ bossType }) => {
    if (connection.connected && bossIntro.willPlayVideo(bossType) && !bossIntro.isPlaying) {
      // MP: cinematic on the synthetic spawn event, auto-skip after 4 s
      // (the server does not wait for cinematics — the wave keeps running)
      bossIntro.play(bossType, () => { /* name card replaces the banner */ }, 4000);
      return;
    }
    if (!connection.connected && bossIntro.willPlayVideo(bossType)) {
      // SP: the intro (incl. name card) already played before the wave started
      return;
    }
    hud.showBossBanner(bossType, t('boss.wave'), t(`boss.${bossType}.awakens`), 3500);
  });

  // Hive Mind phase escalation banner ("THE TENTACLES AWAKEN" / "FRENZY")
  eventBus.on('boss:phaseChange', ({ phase }) => {
    if (phase === 2 || phase === 3) {
      hud.showBanner(t(`boss.phase.${String(phase)}`), 2500);
    }
  });

  // Enrage banner (red vignette pulse comes from create-effects)
  eventBus.on('boss:enraged', () => {
    hud.showBanner(t('boss.enraged'), 2000);
  });

  eventBus.on('boss:died', ({ bossType, lootValue }) => {
    const bossName = t(`boss.${bossType}.name`);
    const banner = `${t('boss.defeated', { name: bossName })}\n+${String(lootValue)} $`;
    hud.showBanner(banner, 3000);
  });

  // Track kills per wave for game-over bar chart
  eventBus.on('zombie:died', () => {
    killTracker.recordKill();
  });

  // Campaign objective tracking via EventBus
  eventBus.on('zombie:died', ({ zombieType }) => {
    if (campaignState.isActive) {
      // zombieType feeds the kill_type bonus. It is set in SP; the MP snapshot
      // synthesis leaves it out, which is fine — the campaign is SP-only.
      campaignState.notifyKill(zombieType);
      concludeMissionIfMet();
    }
  });

  eventBus.on('boss:died', () => {
    if (campaignState.isActive) {
      campaignState.notifyBossDefeated();
      concludeMissionIfMet();
    }
  });

  eventBus.on('item:picked', () => {
    if (campaignState.isActive) {
      campaignState.notifyItemCollected();
      concludeMissionIfMet();
    }
  });

  // Any damage disqualifies gold for the whole mission.
  eventBus.on('player:damaged', () => {
    if (campaignState.isActive) campaignState.notifyDamageTaken();
  });

  // Kill-streak HUD banners (UT99-style expanding text)
  effects.streakCallbacks.onStreak.push((text, tierIndex) => {
    hud.showStreakBanner(text, tierIndex);
  });

  // UI click + hover audio on all menu/shop/lobby/auth buttons
  for (const overlay of deps.overlayElements) {
    overlay.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button, [data-action]');
      if (btn) {
        // Game start button gets a special dramatic sting instead of plain click
        if ((btn as HTMLElement).id === 'btn-start') {
          effects.audio.play('game_start_sting');
        } else {
          effects.audio.play('ui_click');
        }
      }
    });
    overlay.addEventListener('mouseover', (e) => {
      if ((e.target as HTMLElement).closest('button')) {
        effects.audio.play('menu_hover');
      }
    });
  }

  // ESC key → close settings/leaderboard/shop if visible, then lobby, otherwise toggle pause
  // B key → toggle shop during PREP phase
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (auth.isVisible) {
        // Auth overlay handles ESC internally via capture handler
      } else if (menus.isTutorialVisible) {
        menus.closeTutorial();
      } else if (menus.isControlsVisible) {
        menus.showSettings();
      } else if (menus.isSettingsVisible) {
        menus.show('MAIN_MENU');
      } else if (leaderboard.isVisible) {
        // Leaderboard handles ESC internally via its own capture handler
      } else if (shop.isVisible) {
        shop.hide();
      } else if (lobby.isVisible) {
        // Lobby handles ESC internally via its own capture handler
      } else {
        gameState.togglePause();
      }
    } else if ((e.key === 'b' || e.key === 'B') && inPrepPhase && gameState.state === 'IN_GAME') {
      if (shop.isVisible) {
        shop.hide();
      } else {
        showShop();
      }
    } else if ((e.key === 'r' || e.key === 'R') && inPrepPhase && gameState.state === 'IN_GAME' && !shop.isVisible) {
      triggerReady();
    }
  });

  // Show initial main menu
  menus.show('MAIN_MENU');

  // Auto-show tutorial for first-time players
  if (!localStorage.getItem('zk-played-before')) {
    menus.showTutorial();
    localStorage.setItem('zk-played-before', '1');
  }

  /**
   * Apply progressive atmosphere dimming based on wave number.
   * Wave 1-10: normal, Wave 11-20: -10px ambient/-15px light,
   * Wave 21-30: -20px/-30px, Wave 30+: -30px/-45px.
   */
  function applyAtmosphereDimming(wave: number): void {
    if (wave <= 10) {
      setAmbientRadiusOverride(0);
      // Don't override light radius if wave modifier already set it
      return;
    }
    const dimFactor = Math.min(1, (wave - 10) / 20); // 0 at wave 10, 1 at wave 30+
    const ambientReduction = Math.round(dimFactor * 30); // up to -30px
    const lightReduction = Math.round(dimFactor * 45); // up to -45px
    setAmbientRadiusOverride(AMBIENT_RADIUS - ambientReduction);
    // Only override light radius if no wave modifier already set a lower value
    setLightRadiusOverride(LIGHT_RADIUS - lightReduction);
  }

  /**
   * Apply weather for the starting wave: precipitation visuals (via
   * 'weather:changed' → scene), lighting profile, and ambient sound loops.
   * Non-weather modifiers clear any previous weather.
   */
  function applyWeather(mod: WaveModifier | undefined, wave: number): void {
    // Stop previous weather loops first (wave-to-wave weather changes)
    effects.audio.stopLoop(weatherConfig.rain.soundLoop);
    effects.audio.stopLoop(weatherConfig.storm.windLoop);

    if (mod === 'rain') {
      weatherLighting.setProfile({
        ambientRadiusOverride: Math.round(AMBIENT_RADIUS * weatherConfig.rain.ambientRadiusFactor),
      });
      effects.audio.playLoop(weatherConfig.rain.soundLoop);
    } else if (mod === 'storm') {
      effects.audio.playLoop(weatherConfig.storm.windLoop);
    } else if (mod === 'blackout') {
      weatherLighting.setProfile({
        lightRadiusOverride: weatherConfig.blackout.lightRadiusOverride,
      });
    }

    // Blackout burst: rolls at most one attempt per activation (per blackout
    // wave). No-op for every other modifier (deactivates any prior schedule).
    sceneRefs.blackoutBurstDirector?.setActive(mod === 'blackout', wave);

    const kind = mod === 'rain' || mod === 'storm' ? mod : undefined;
    eventBus.emit('weather:changed', { kind, waveNumber: wave });
  }

  /** Stop all weather effects: loops, lighting profile, and visuals. */
  function clearWeather(wave: number): void {
    effects.audio.stopLoop(weatherConfig.rain.soundLoop);
    effects.audio.stopLoop(weatherConfig.storm.windLoop);
    weatherLighting.resetProfile();
    sceneRefs.blackoutBurstDirector?.setActive(false);
    eventBus.emit('weather:changed', { kind: undefined, waveNumber: wave });
  }
}
