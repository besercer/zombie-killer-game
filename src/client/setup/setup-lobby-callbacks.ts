import { getSavedClass } from '@shared/config/characters';
import { getSavedDifficulty } from '@shared/config/difficulty';
import type { World } from '@shared/game/ecs/World';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';
import type { GameStateMachine } from '@shared/game/state/game-state-machine';
import type { TileMap } from '@shared/map/tile-map';
import type { GameStartPayload } from '@shared/network/protocol';

import { t } from '../i18n/translator';
import type { NetworkState } from '../network/network-state';
import { StateSync } from '../network/state-sync';
import type { HudOverlay } from '../ui/hud/hud-overlay';
import { LobbyManager } from '../ui/lobby/lobby-manager';

import type { EffectsBundle } from './create-effects';
import type { SystemsBundle } from './create-systems';

interface LobbyDeps {
  world: World;
  playerId: number;
  networkState: NetworkState;
  gameState: GameStateMachine;
  hud: HudOverlay;
  onReturnToMenu: () => void;
  effects: EffectsBundle;
  systems: SystemsBundle;
  setMapSeed: (seed: string) => void;
  tileMap: TileMap;
  navGrid: NavGrid;
}

interface LobbyResult {
  lobby: LobbyManager;
  startMultiplayerSession: () => void;
  stopMultiplayerSession: () => void;
}

/**
 * Systems to disable in multiplayer (server handles these).
 *
 * Exported for the guard test: any system that emits an event the server now
 * relays as a snapshot effect **must** be in here, or the client fires it once
 * locally and once more from the relay.
 */
export function getSoloOnlySystems(systems: SystemsBundle): { enabled: boolean }[] {
  return [
    systems.waveSystem, systems.spawnSystem, systems.shootingSystem,
    systems.weaponSwitchSystem, systems.grenadeSystem,
    systems.projectileMovementSystem, systems.projectileHitSystem,
    systems.pathfindingSystem, systems.bossAISystem, systems.zombieAISystem,
    systems.separationSystem, systems.healthSystem,
    systems.barricadeSystem, systems.zombieDeathSystem,
    systems.itemSpawnSystem, systems.itemPickupSystem,
    // Puddle entities stay client-local for rendering, but damage must be
    // server-authoritative (same reasoning as healthSystem above) — see
    // HazardSystem's class doc.
    systems.hazardSystem,
    // Same story for broken-light sparks: client-local damage would be reverted
    // by the next snapshot while still firing player:damaged (blood, vignette,
    // hit sound) for a hazard that cannot hurt anyone. Server-authoritative
    // sparks are tracked as #613.
    systems.brokenLightSparkSystem,
    // Both emit grenade:exploded, which the server relays as a 'blast' effect.
    // Left enabled, a mine or an exploding barrel would detonate twice on the
    // client: once locally, once from the relay (#610).
    systems.deployableSystem,
    systems.explosiveBarrelSystem,
    // Portals: the server owns the hop and relays the flash as a snapshot
    // effect. Left running here the client would move the player itself (the
    // server's position then overwrites it) and fire `portal:used` a second
    // time — one hop, two flashes (#596, same trap as #610).
    systems.portalInteractionSystem,
  ];
}

/** Create the lobby manager with socket wiring and multiplayer session management. */
export function setupLobby(lobbyOverlay: HTMLElement, deps: LobbyDeps): LobbyResult {
  const {
    world, playerId, networkState, gameState, hud, onReturnToMenu, effects, systems,
    setMapSeed,
  } = deps;

  const connection = networkState.connection;
  const soloOnlySystems = getSoloOnlySystems(systems);

  function startMultiplayerSession(): void {
    const pid = connection.playerId;
    if (!pid) return;

    const stateSync = new StateSync(world, pid, systems.eventBus, deps.tileMap, deps.navGrid);
    stateSync.registerLocalEntity(playerId);
    networkState.startSession(stateSync);

    // Disable solo-only systems — server is authoritative
    for (const sys of soloOnlySystems) {
      sys.enabled = false;
    }

    // Listen for server state snapshots
    connection.raw?.on('state', (snapshot) => {
      networkState.stateSync?.applySnapshot(snapshot);

      // Derive wave state changes from snapshots (since local WaveSystem is disabled)
      const waveState = snapshot.wave.waveState;
      if (networkState.lastServerWaveState !== waveState) {
        const prevWaveState = networkState.lastServerWaveState;
        networkState.lastServerWaveState = waveState;

        if (waveState === 'ACTIVE') {
          hud.showBanner(t('wave.banner', { wave: snapshot.wave.waveNumber }));
        } else if (waveState === 'COMPLETE') {
          hud.showBanner(t('wave.complete'));
        } else if (waveState === 'GAME_OVER' && prevWaveState !== null) {
          gameState.gameOver();
        }
      }
    });
  }

  function stopMultiplayerSession(): void {
    networkState.stopSession();

    // Re-enable all solo systems
    for (const sys of soloOnlySystems) {
      sys.enabled = true;
    }

    // Remove state listener
    connection.raw?.off('state');
  }

  /** Wire common socket events for lobby room actions (create/join). */
  function connectAndWireLobby(roomAction: () => void): void {
    const socket = connection.connect();
    let classSentForSession = false;
    socket.on('connected', (data) => {
      lobby.setPlayerId(data.playerId);
      roomAction();
    });
    socket.on('lobby:update', (state) => {
      lobby.updateLobby(state);
      // Auto-sync character class on first lobby update after joining/creating room
      if (!classSentForSession) {
        classSentForSession = true;
        connection.selectClass(getSavedClass());
      }
    });
    socket.on('error', (err) => {
      lobby.showError(err.message);
    });
    socket.on('game:start', (payload: GameStartPayload) => {
      if (payload.seedCode) {
        setMapSeed(payload.seedCode);
      }
      startMultiplayerSession();
      lobby.hide();
      effects.audio.unlock();
      gameState.startGame();
    });
    socket.on('game:over', () => {
      gameState.gameOver();
    });
    socket.on('player:joined', (data) => {
      if (gameState.state === 'IN_GAME') {
        hud.showBanner(t('player.joined', { name: data.nickname }));
      }
    });
    socket.on('player:left', (data) => {
      if (gameState.state === 'IN_GAME') {
        hud.showBanner(t('player.left', { name: data.playerId }));
      }
    });
    socket.on('host:migrated', (data) => {
      hud.showBanner(t('player.newHost', { name: data.newHostNickname }));
    });

    // Disconnect handler — show error in lobby or trigger game-over in-game
    connection.onDisconnect(() => {
      if (gameState.state === 'IN_GAME') {
        stopMultiplayerSession();
        hud.showDisconnectOverlay(
          t('network.disconnected'),
          t('network.disconnectedDetail'),
          t('network.returnToMenu'),
          () => {
            hud.hideDisconnectOverlay();
            gameState.gameOver();
            onReturnToMenu();
          },
        );
      } else {
        lobby.showError(t('network.disconnected'));
      }
    });

    // If already connected, execute room action immediately
    if (connection.playerId) {
      lobby.setPlayerId(connection.playerId);
      roomAction();
    }
  }

  const lobby = new LobbyManager(lobbyOverlay, {
    onCreateRoom: (nickname, isPublic) => {
      connectAndWireLobby(() => { connection.createRoom(nickname, isPublic); });
    },
    onJoinRoom: (nickname, roomCode) => {
      connectAndWireLobby(() => { connection.joinRoom(nickname, roomCode); });
    },
    onReady: () => {
      connection.toggleReady();
    },
    onStart: () => {
      connection.startGame(getSavedDifficulty());
    },
    onLeave: () => {
      connection.leaveRoom();
      lobby.hide();
      onReturnToMenu();
    },
    onBack: () => {
      lobby.hide();
      onReturnToMenu();
    },
    onColorSelect: (colorIndex) => {
      connection.selectColor(colorIndex);
    },
    onBrowseRooms: () => {
      const socket = connection.connect();
      socket.off('lobby:publicRooms');
      socket.on('lobby:publicRooms', (rooms) => {
        lobby.updatePublicRooms(rooms);
      });
      connection.listPublicRooms();
    },
  });

  return { lobby, startMultiplayerSession, stopMultiplayerSession };
}
