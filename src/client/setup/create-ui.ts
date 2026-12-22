import { DIFFICULTY_PRESETS, getSavedDifficulty, type CampaignMission, type DifficultyLevel, type DifficultyPreset } from '@shared/config';
import { PLAYER_COLORS_CSS } from '@shared/game/components/player-colors';
import type { World } from '@shared/game/ecs/World';
import {
  buyAmmoForSlot,
  buyAmmoRefill,
  buyGrenades,
  buyHealthPack,
  buyWeapon,
  getShopDisplayData,
  repairAllBarricades,
  upgradeWeapon,
} from '@shared/game/shop/shop-actions';
import { GameStateMachine } from '@shared/game/state/game-state-machine';
import { setInvulnerable } from '@shared/game/systems/health-system';
import type { TileMap } from '@shared/map/tile-map';

import achievementsJson from '../../shared/config/achievements.json';
import type { AchievementDef } from '../game/achievement-tracker';
import { CampaignState } from '../game/campaign/campaign-state';
import type { InputManager } from '../input/input-manager';
import { ConnectionManager } from '../network/connection';
import { NetworkState } from '../network/network-state';
import type { StateSync } from '../network/state-sync';
import { AuthOverlay, checkAuthStatus, deleteAccount, logout, type AuthUser } from '../ui/auth/auth-overlay';
import { CampaignOverlay } from '../ui/campaign/campaign-overlay';
import { ChallengeOverlay } from '../ui/challenges/challenge-overlay';
import { canAccessDevMode, DevOverlay } from '../ui/dev/dev-overlay';
import { FeedbackForm } from '../ui/feedback/feedback-form';
import { HudOverlay } from '../ui/hud/hud-overlay';
import { LeaderboardOverlay } from '../ui/leaderboard/leaderboard-overlay';
import type { LobbyManager } from '../ui/lobby/lobby-manager';
import { CharacterSelect } from '../ui/menus/character-select';
import { MenuManager } from '../ui/menus/menu-manager';
import { AchievementOverlay } from '../ui/overlays/achievement-overlay';
import { ProfilePage } from '../ui/profile/profile-page';
import { ShopManager } from '../ui/shop/shop-manager';

import type { EffectsBundle } from './create-effects';
import type { SystemsBundle } from './create-systems';
import { setupGameEvents } from './setup-game-events';
import { setupLobby } from './setup-lobby-callbacks';

/** Minimal interfaces for scene renderers needed during game reset. */
export interface SceneResetRefs {
  bloodDecals?: { clear(): void };
  bloodWallDecals?: { clear(): void };
  corpseDecals?: { clear(): void };
  wallDecals?: { clear(): void };
  blastWaveRenderer?: { clear(): void };
  meleeArcRenderer?: { clear(): void };
  bossHazardRenderer?: { clear(): void };
  bossTelegraphRenderer?: { clear(): void };
  vignette?: { reset(): void };
  blackoutBurstDirector?: { setActive(active: boolean, waveNumber?: number): void };
}

export interface UIBundle {
  hud: HudOverlay;
  menus: MenuManager;
  lobby: LobbyManager;
  leaderboard: LeaderboardOverlay;
  shop: ShopManager;
  auth: AuthOverlay;
  gameState: GameStateMachine;
  connection: ConnectionManager;
  /** Non-null when a multiplayer game is active. */
  stateSync: StateSync | null;
  /** True while receiving server snapshots in a multiplayer game. */
  multiplayerActive: boolean;
  /** Current map seed code. */
  mapSeed: string;
  /** Set a custom seed for the next game. */
  setMapSeed: (seed: string) => void;
  /** Callback from renderer for map rebuild. */
  onMapRebuilt: (() => void) | null;
  /** Current difficulty preset. */
  difficulty: DifficultyPreset;
  /** Campaign state tracker. */
  campaignState: CampaignState;
  /** Campaign overlay for mission selection. */
  campaignOverlay: CampaignOverlay;
  /** Scene renderer references for reset cleanup (set by createRenderer). */
  sceneRefs: SceneResetRefs;
  /** Developer mode overlay — null for player-role users. */
  devOverlay: DevOverlay | null;
}

/** Create HUD, menus, lobby, shop, and game state machine with all callbacks wired. */
export function createUI(
  systems: SystemsBundle,
  world: World,
  playerId: number,
  tileMap: TileMap,
  effects: EffectsBundle,
  initialSeed: string,
  input: InputManager,
): UIBundle {
  const { waveSystem, sessionStats, eventBus } = systems;

  // ── Map Seed State ──
  let mapSeed = initialSeed;
  let onMapRebuilt: (() => void) | null = null;

  // ── Difficulty State ──
  let currentDifficulty: DifficultyPreset = DIFFICULTY_PRESETS[getSavedDifficulty()];

  const uiOverlay = document.getElementById('ui-overlay');
  const menuOverlay = document.getElementById('menu-overlay');
  const shopOverlay = document.getElementById('shop-overlay');
  const lobbyOverlay = document.getElementById('lobby-overlay');
  const leaderboardOverlay = document.getElementById('leaderboard-overlay');
  const authOverlayEl = document.getElementById('auth-overlay');
  const campaignOverlayEl = document.getElementById('campaign-overlay');
  const challengeOverlayEl = document.getElementById('challenge-overlay');
  const profileOverlayEl = document.getElementById('profile-overlay');
  if (!uiOverlay || !menuOverlay || !shopOverlay || !lobbyOverlay || !leaderboardOverlay || !authOverlayEl || !campaignOverlayEl || !challengeOverlayEl || !profileOverlayEl) {
    throw new Error('UI overlay elements not found');
  }

  const gameState = new GameStateMachine(eventBus);
  const connection = new ConnectionManager();
  const networkState = new NetworkState(connection);
  const hud = new HudOverlay(uiOverlay);
  hud.hide();

  // ── Lobby + Multiplayer ──

  const { lobby, stopMultiplayerSession } = setupLobby(lobbyOverlay, {
    world, playerId, networkState, gameState, hud,
    onReturnToMenu: () => { menus.show('MAIN_MENU'); },
    effects, systems,
    setMapSeed: (seed) => { mapSeed = seed; },
    tileMap,
    navGrid: systems.navGrid,
  });

  // ── Leaderboard ──

  const leaderboard = new LeaderboardOverlay(leaderboardOverlay, {
    onClose: () => {
      leaderboard.hide();
      menus.show('MAIN_MENU');
    },
    onViewProfile: (nickname: string) => { showProfile(nickname); },
  });

  // ── Player Profile ──

  const profilePage = new ProfilePage(profileOverlayEl, () => {
    // On close: return to wherever the user came from.
    // If leaderboard is visible, keep it open; otherwise return to main menu.
    if (leaderboard.isVisible) {
      // leaderboard stays open — nothing to do
    } else {
      menus.show('MAIN_MENU');
    }
  });

  /** Open the profile for a given nickname. */
  function showProfile(nickname: string): void {
    void profilePage.show(nickname);
  }

  // ── Daily Challenges ──

  const challengeOverlay = new ChallengeOverlay(challengeOverlayEl, {
    onClose: () => {
      challengeOverlay.hide();
      menus.show('MAIN_MENU');
    },
  });

  // ── Achievements ──

  const achievementOverlay = new AchievementOverlay();

  // ── Auth State ──

  let currentAuthUser: AuthUser | null = null;

  function handleAuthSuccess(user: AuthUser): void {
    currentAuthUser = user;
    menus.setAuthUser(user);
    auth.hide();
    menus.show('MAIN_MENU');
    tryInitDevOverlay(user);
  }

  function handleLogout(): void {
    void logout().then(() => {
      currentAuthUser = null;
      menus.setAuthUser(null);
      tryInitDevOverlay(null);
      menus.showSettings();
    });
  }

  const auth = new AuthOverlay(authOverlayEl, {
    onClose: () => {
      auth.hide();
      menus.show('MAIN_MENU');
    },
    onAuthSuccess: handleAuthSuccess,
  });

  // Check auth status on startup (non-blocking)
  void checkAuthStatus().then((user) => {
    if (user) {
      currentAuthUser = user;
      menus.setAuthUser(user);
      tryInitDevOverlay(user);
    }

    // Open auth overlay if requested via query param (?auth=login or ?auth=register)
    const authParam = new URLSearchParams(window.location.search).get('auth');
    if (!user && (authParam === 'login' || authParam === 'register')) {
      menus.show('IN_GAME'); // Hide menu to show auth overlay
      auth.show(authParam);
      // Clean URL without reloading
      window.history.replaceState({}, '', window.location.pathname);
    }
  });

  // ── Campaign ──

  const campaignState = new CampaignState();

  /** Convert a CampaignMission to a DifficultyPreset for the game systems. */
  function missionToDifficulty(mission: CampaignMission): DifficultyPreset {
    return {
      label: 'normal',
      zombieHpMultiplier: mission.zombieHpMultiplier,
      zombieCountMultiplier: mission.zombieCountMultiplier,
      zombieSpeedMultiplier: mission.zombieSpeedMultiplier,
      lootMultiplier: mission.lootMultiplier,
      startingCurrency: mission.startingCurrency,
      ammoMultiplier: mission.ammoMultiplier,
    };
  }

  const campaignOverlay = new CampaignOverlay(campaignOverlayEl, {
    onStartMission: (mission) => {
      campaignState.startMission(mission);
      // Force the boss the mission actually promises. Without this the boss for a
      // wave comes purely from waves.json, so mission 5 ("The Hive", declared
      // bossType 'necromancer') spawned the brute that waves.json schedules for
      // wave 5 — the briefing and the fight disagreed.
      waveSystem.setBossOverride(
        mission.objective.type === 'boss'
        && mission.objective.bossType !== undefined
        && mission.objective.waves !== undefined
          ? { [mission.objective.waves]: mission.objective.bossType }
          : null,
      );
      // Set difficulty from mission config
      currentDifficulty = missionToDifficulty(mission);
      // Set map seed from mission
      if (mission.mapSeed) {
        mapSeed = mission.mapSeed;
      }
      campaignOverlay.hide();
      effects.audio.unlock();
      gameState.startGame();
    },
    onBack: () => {
      campaignOverlay.hide();
      menus.show('MAIN_MENU');
    },
  }, campaignState);

  // ── Menus ──

  const menus = new MenuManager(menuOverlay, {
    game: {
      onStart: () => {
        // Clear campaign mode when starting endless
        campaignState.clearMission();
        effects.audio.unlock();
        // Show character select before starting
        new CharacterSelect({
          onStart: (_classId) => {
            // classId persisted in localStorage via saveClass(); applied in create-systems.ts
            gameState.startGame();
          },
          onBack: () => { menus.show('MAIN_MENU'); },
          onPlaySound: (id) => { effects.audio.play(id); },
        }, menuOverlay);
      },
      onResume: () => { gameState.resume(); },
      onQuit: () => { gameState.quitToMenu(); },
    },
    navigation: {
      onCampaign: () => {
        menus.show('IN_GAME');
        campaignOverlay.show();
      },
      onCampaignSelect: () => {
        menus.show('IN_GAME');
        campaignOverlay.show();
      },
      onRetryCampaign: () => {
        const mission = campaignState.mission;
        if (mission) {
          campaignState.startMission(mission);
          currentDifficulty = missionToDifficulty(mission);
          if (mission.mapSeed) {
            mapSeed = mission.mapSeed;
          }
          effects.audio.unlock();
          gameState.startGame();
        } else {
          menus.show('IN_GAME');
          campaignOverlay.show();
        }
      },
      onMultiplayer: () => {
        menus.show('IN_GAME');
        lobby.show();
      },
      onLeaderboard: () => {
        menus.show('IN_GAME');
        void leaderboard.show();
      },
      onChallenges: () => {
        menus.show('IN_GAME');
        void challengeOverlay.show();
      },
      onAchievements: () => {
        menus.show('IN_GAME');
        achievementOverlay.open(
          achievementsJson.achievements as unknown as readonly AchievementDef[],
          effects.achievementTracker.getAllStates(),
          () => { menus.show('MAIN_MENU'); },
        );
      },
      onProfile: () => {
        // Show the logged-in user's own profile.
        if (currentAuthUser) {
          showProfile(currentAuthUser.username);
        }
      },
      onReturnToLobby: () => {
        menus.show('IN_GAME');
        lobby.showRoom();
      },
    },
    settings: {
      onSeedChange: (seed) => {
        mapSeed = seed;
      },
      onDifficultyChange: (level: DifficultyLevel) => {
        currentDifficulty = DIFFICULTY_PRESETS[level];
      },
      onLanguageChange: () => {
        // HUD will pick up new translations on next render frame automatically
      },
      onToggleMute: (muted) => { effects.audio.setMuted(muted); },
      onVolumeChange: (channel, volume) => {
        if (channel === 'master') effects.audio.setVolume(volume);
        else if (channel === 'sfx') effects.audio.setSfxVolume(volume);
        else effects.audio.setMusicVolume(volume);
      },
      onToggleVFX: (disabled) => {
        effects.particles.setEnabled(!disabled);
        effects.screenShake.setEnabled(!disabled);
        effects.hitStop.setEnabled(!disabled);
        effects.damageNumbers.setEnabled(!disabled);
        effects.hitmarker.setEnabled(!disabled);
      },
      onGoreChange: (level) => {
        effects.setGoreLevel(level);
      },
    },
    auth: {
      onAuth: () => {
        menus.show('IN_GAME');
        auth.show();
      },
      onLogout: () => {
        handleLogout();
      },
      onDeleteAccount: () => {
        void deleteAccount().then((success) => {
          if (success) {
            menus.setAuthUser(null);
            window.location.href = '/';
          }
        });
      },
    },
    feedback: {
      onFeedback: () => {
        const form = new FeedbackForm({
          getContext: () => ({
            waveNumber: waveSystem.waveNumber,
            difficulty: currentDifficulty.label,
            mapSeed: mapSeed,
          }),
          onClose: () => { menus.show('PAUSED'); },
          onSuccess: () => { /* toast shown by form */ },
        });
        menus.show('IN_GAME'); // hide pause menu while form is open
        void form; // form manages its own lifecycle
      },
    },
    score: {
      onSaveScore: async (nickname) => {
        const shotsFired = sessionStats.shotsFired;
        const shotsHit = sessionStats.shotsHit;
        const accuracy = shotsFired > 0 ? shotsHit / shotsFired : 0;
        const durationSeconds = Math.floor((Date.now() - sessionStats.gameStartTime) / 1000);
        try {
          const response = await fetch('/api/v1/highscores', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              nickname,
              wave: waveSystem.waveNumber,
              kills: waveSystem.zombiesKilled,
              bossKills: sessionStats.bossesKilled,
              accuracy,
              damageDealt: sessionStats.damageDealt,
              durationSeconds,
              playerCount: 1,
            }),
          });
          return response.ok;
        } catch {
          return false;
        }
      },
    },
  });

  // ── Shop ──

  /** Helper: show shop with current player state. */
  function showShop(): void {
    const data = getShopDisplayData(world, playerId, waveSystem.waveNumber);
    const colorIdx = parseInt(localStorage.getItem('zk-playerColor') ?? '0', 10);
    data.playerColorHex = PLAYER_COLORS_CSS[colorIdx] ?? PLAYER_COLORS_CSS[0];
    shop.show(data);
  }

  /** Helper: re-render shop and flash purchase feedback. */
  function purchaseAndRefresh(): void {
    showShop();
    shop.flashPurchase();
    effects.audio.play('purchase');
  }

  /** Send a shop purchase action to the server (MP only). */
  function sendShopPurchase(category: string, itemId: string): void {
    connection.sendInput({
      seq: 0, keys: [], mouseAngle: 0, mouseDown: false,
      actions: [{ type: 'shopPurchase', category, itemId }],
    });
  }

  /** Send a shop upgrade action to the server (MP only). */
  function sendShopUpgrade(weaponType: string, stat: string): void {
    connection.sendInput({
      seq: 0, keys: [], mouseAngle: 0, mouseDown: false,
      actions: [{ type: 'shopUpgrade', weaponType, stat }],
    });
  }

  const shop = new ShopManager(shopOverlay, {
    onClose: () => { shop.hide(); },
    onBuyWeapon: (weaponType) => {
      if (buyWeapon(world, playerId, weaponType, waveSystem.waveNumber, currentDifficulty.ammoMultiplier)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('weapon', weaponType);
      }
    },
    onUpgrade: (weaponType, upgradeKey) => {
      if (upgradeWeapon(world, playerId, weaponType, upgradeKey, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopUpgrade(weaponType, upgradeKey);
      }
    },
    onBuyAmmoForSlot: (slotIndex: number) => {
      if (buyAmmoForSlot(world, playerId, slotIndex, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('ammo-slot', String(slotIndex));
      }
    },
    onBuyAmmo: () => {
      if (buyAmmoRefill(world, playerId, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('ammo', '');
      }
    },
    onBuyGrenades: () => {
      if (buyGrenades(world, playerId, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('grenade', '');
      }
    },
    onBuyHealth: () => {
      if (buyHealthPack(world, playerId, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('health', '');
      }
    },
    onRepairAll: () => {
      if (repairAllBarricades(world, playerId, waveSystem.waveNumber)) {
        purchaseAndRefresh();
        if (connection.connected) sendShopPurchase('repair', '');
      }
    },
  });

  // ── Developer Mode Overlay ──

  let devOverlay: DevOverlay | null = null;

  function tryInitDevOverlay(user: AuthUser | null): void {
    if (user && canAccessDevMode(user.role)) {
      if (!devOverlay) {
        devOverlay = new DevOverlay({
          onWaveSkip: (wave) => { waveSystem.skipToWave(wave); },
          onGodModeToggle: (enabled) => { setInvulnerable(world, playerId, enabled); },
          getEntityCount: () => world.entityCount,
          getFps: () => 0, // updated by create-renderer via ticker
        });
        window.addEventListener('keydown', (e) => devOverlay?.handleKeyDown(e));
      }
    } else if (!user && devOverlay) {
      devOverlay.destroy();
      devOverlay = null;
    }
  }

  // ── Scene Reset Refs (populated later by createRenderer) ──

  const sceneRefs: SceneResetRefs = {};

  // ── Wire Game Events ──

  setupGameEvents({
    world, playerId, tileMap, eventBus, gameState, waveSystem, connection, input,
    hud, menus, shop, lobby, leaderboard, auth, campaignState, campaignOverlay, effects, systems,
    getMapSeed: () => mapSeed,
    getOnMapRebuilt: () => onMapRebuilt,
    getDifficulty: () => currentDifficulty,
    setDifficulty: (d) => { currentDifficulty = d; },
    isMultiplayerActive: () => networkState.isMultiplayer,
    stopMultiplayerSession,
    showShop,
    getStateSync: () => networkState.stateSync,
    overlayElements: [menuOverlay, shopOverlay, lobbyOverlay, authOverlayEl, campaignOverlayEl],
    sceneRefs,
  });

  // Return bundle with live getters for mutable state
  return {
    hud, menus, lobby, leaderboard, shop, auth, gameState, connection, campaignState, campaignOverlay,
    get devOverlay() { return devOverlay; },
    get stateSync() { return networkState.stateSync; },
    get multiplayerActive() { return networkState.isMultiplayer; },
    get mapSeed() { return mapSeed; },
    setMapSeed(seed: string) { mapSeed = seed.toUpperCase(); },
    get onMapRebuilt() { return onMapRebuilt; },
    set onMapRebuilt(cb: (() => void) | null) { onMapRebuilt = cb; },
    get difficulty() { return currentDifficulty; },
    sceneRefs,
  };
}
