import { gameConfig } from '@shared/config';
import { MAX_TICKS_PER_FRAME, TICK_DURATION } from '@shared/constants';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { GameStateMachine } from '@shared/game/state/game-state-machine';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import type { TileMap } from '@shared/map/tile-map';
import type { PlayerAction } from '@shared/network/protocol';
import type { Application } from 'pixi.js';

import type { Camera } from '../game/camera';
import { collectBossVisuals } from '../game/rendering/boss-visual-source';
import { setBossFogBoost } from '../game/rendering/fog-overlay';
import { collectHazardPuddleSnapshots } from '../game/rendering/hazard-puddle-source';
import { rebuildMapBoundRenderers } from '../game/rendering/map-bound-renderer';
import { HITMARKER_SIZE, HITMARKER_WIDTH } from '../game/rendering/renderer-constants';
import { LIGHT_RADIUS } from '../game/rendering/visibility';
import type { VisibilityLightSource } from '../game/rendering/visibility';
import type { InputManager } from '../input/input-manager';
import type { HudOverlay } from '../ui/hud/hud-overlay';
import { Radar } from '../ui/hud/radar';
import type { ShopManager } from '../ui/shop/shop-manager';

import type { EffectsBundle } from './create-effects';
import type { SessionStats } from './create-systems';
import type { UIBundle } from './create-ui';
import { createHudUpdater } from './hud-updater';
import { setupScene } from './setup-scene';

/** Set up PixiJS rendering: world container, sprites, ticker loop, and HUD sync. */
export function createRenderer(
  app: Application,
  world: World,
  tileMap: TileMap,
  playerId: number,
  camera: Camera,
  input: InputManager,
  gameState: GameStateMachine,
  waveSystem: WaveSystem,
  eventBus: EventBus,
  hud: HudOverlay,
  shop: ShopManager,
  effects: EffectsBundle,
  uiBundle: UIBundle,
  sessionStats: SessionStats,
): void {
  const scene = setupScene(app, world, tileMap, eventBus, effects);

  // Radar — replaces rectangular minimap
  const radarContainer = document.querySelector('.hud-top-left');
  let radar: Radar | null = null;
  if (radarContainer instanceof HTMLElement) {
    radar = new Radar(tileMap, radarContainer, () => {
      effects.audio.play('sonar_ping');
    });
  }

  // Wire map rebuild callback (procedural map generation). Covers both the
  // theme rotation and "play again" — everything keyed to the old layout has
  // to be rebuilt here, or it keeps describing a map that no longer exists.
  uiBundle.onMapRebuilt = () => {
    // Every renderer that declares itself map-bound re-reads the new layout.
    // Enumerated rather than listed by hand: this bug class came back four
    // times (#612 lights, #597 furniture, #596 portals, #627 barricades/doors/
    // barrels) because each fix added one more line here and the next renderer
    // forgot it. See `map-bound-renderer.ts`.
    rebuildMapBoundRenderers(scene as unknown as Record<string, unknown>, { world, tileMap });
    radar?.reset();
  };

  // Wire scene renderer references for reset cleanup
  uiBundle.sceneRefs.bloodDecals = scene.bloodDecals;
  uiBundle.sceneRefs.bloodWallDecals = scene.bloodWallDecals;
  uiBundle.sceneRefs.corpseDecals = scene.corpseDecals;
  uiBundle.sceneRefs.wallDecals = scene.wallDecals;
  uiBundle.sceneRefs.blastWaveRenderer = scene.blastWaveRenderer;
  uiBundle.sceneRefs.meleeArcRenderer = scene.meleeArcRenderer;
  uiBundle.sceneRefs.bossHazardRenderer = scene.bossHazardRenderer;
  uiBundle.sceneRefs.bossTelegraphRenderer = scene.bossTelegraphRenderer;
  uiBundle.sceneRefs.vignette = scene.vignette;
  uiBundle.sceneRefs.blackoutBurstDirector = scene.blackoutBurstDirector;

  const updateHud = createHudUpdater({
    world, playerId, waveSystem, hud, shop, uiBundle, sessionStats,
  });

  // Fixed timestep
  let accumulator = 0;
  let musicIntensityTimer = 0;
  let tabWasHidden = false;
  let inputSeq = 0;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      tabWasHidden = true;
    }
  });

  app.ticker.add((ticker) => {
    if (tabWasHidden) {
      accumulator = 0;
      tabWasHidden = false;
    }

    // Game logic (skip when paused)
    if (!gameState.isPaused) {
      // Apply triumph slow-motion before hit-stop (real-time dt → scaled dt → hit-stop)
      const scaledDt = effects.triumphEffect.scaleTime(ticker.deltaMS);
      effects.triumphEffect.updateZoom(ticker.deltaMS);
      accumulator += effects.hitStop.consume(scaledDt);
      let ticks = 0;
      while (accumulator >= TICK_DURATION && ticks < MAX_TICKS_PER_FRAME) {
        world.update(TICK_DURATION);

        // In multiplayer: send input to server after each tick
        if (uiBundle.multiplayerActive) {
          sendMultiplayerInput();
        }

        input.update();
        accumulator -= TICK_DURATION;
        ticks++;
      }
      if (ticks >= MAX_TICKS_PER_FRAME) {
        accumulator = 0;
      }

      // Interpolate remote entities in multiplayer (per-frame, not per-tick)
      if (uiBundle.multiplayerActive && uiBundle.stateSync) {
        uiBundle.stateSync.interpolate(ticker.deltaMS);
      }

      effects.particles.update(ticker.deltaMS);
      effects.screenShake.update(ticker.deltaMS);
      effects.damageNumbers.update(ticker.deltaMS);
      effects.hitmarker.update(ticker.deltaMS);
      effects.footstepManager.update();
      // Player movement VFX (dust, brake, recoil) + room ambient sounds
      const mvfxTransform = TransformStore.get(playerId);
      if (mvfxTransform) {
        effects.movementVfx.update(mvfxTransform.x, mvfxTransform.y, ticker.deltaMS);
        effects.roomAmbient.update(mvfxTransform.x, mvfxTransform.y, ticker.deltaMS);
      }
      scene.blastWaveRenderer.update(ticker.deltaMS);
      scene.meleeArcRenderer.update(ticker.deltaMS);
      effects.poisonPuddles.update(ticker.deltaMS);
      scene.poisonPuddleRenderer.update(ticker.deltaMS, [
        ...effects.poisonPuddles.getSnapshots(),
        ...collectHazardPuddleSnapshots(world),
      ]);
      // Boss telegraphs + hazard zones (SP: world query, MP: snapshot descriptors)
      const bossVisualMap = uiBundle.multiplayerActive && uiBundle.stateSync
        ? uiBundle.stateSync.getBossVisuals()
        : new Map(collectBossVisuals(world).map((v) => [v.entityId, v]));
      scene.bossTelegraphRenderer.update(ticker.deltaMS, bossVisualMap.values());
      scene.bossHazardRenderer.update(ticker.deltaMS, bossVisualMap.values());
      scene.zombieRenderer.setBossVisuals(bossVisualMap);
      // Arena feel: a living boss darkens the fog slightly (no door locks)
      setBossFogBoost(bossVisualMap.size > 0);
      scene.bloodDecals.update(ticker.deltaMS);
      scene.bloodWallDecals.update(ticker.deltaMS);
      scene.corpseDecals.update(ticker.deltaMS);
      scene.wallDecals.update(ticker.deltaMS);
      // Lightning: MP uses deterministic snapshot-tick schedule, SP a local timer
      if (uiBundle.multiplayerActive && uiBundle.stateSync) {
        const serverTick = uiBundle.stateSync.lastSnapshot?.tick;
        if (serverTick !== undefined) {
          scene.lightningDirector.setServerTick(serverTick);
        }
      }
      scene.lightningDirector.update(ticker.deltaMS, app.screen.width, app.screen.height);
      scene.blackoutBurstDirector.update(ticker.deltaMS);
      // Combat intensity: count zombies within 150px of player
      const playerT = TransformStore.get(playerId);
      if (playerT) {
        let nearbyCount = 0;
        const COMBAT_RANGE_SQ = 150 * 150;
        for (const [entity] of world.query(ZombieTagStore)) {
          const zt = TransformStore.get(entity);
          if (!zt) continue;
          const zh = HealthStore.get(entity);
          if (zh && zh.current <= 0) continue;
          const dx = zt.x - playerT.x;
          const dy = zt.y - playerT.y;
          if (dx * dx + dy * dy < COMBAT_RANGE_SQ) nearbyCount++;
          if (nearbyCount >= 10) break; // cap iteration
        }
        // Arena feel: a boss fight keeps a combat-vignette floor active
        if (bossVisualMap.size > 0) nearbyCount = Math.max(nearbyCount, 3);
        scene.vignette.setCombatTarget(nearbyCount);
        // Door: animate glow pulse + update interaction prompt (#401)
        scene.doorRenderer.update(ticker.deltaMS, playerT.x, playerT.y);
        scene.portalRenderer.update(ticker.deltaMS, world, playerT.x, playerT.y);
      }
      scene.vignette.update(ticker.deltaMS, app.screen.width, app.screen.height);
    }

    // Show touch controls and set cursor during active gameplay
    const overlayOpen = shop.isVisible || uiBundle.lobby.isVisible;
    if (gameState.state === 'IN_GAME' && !overlayOpen) {
      app.canvas.style.cursor = 'none';
      const mp = input.mousePosition;
      scene.crosshair.update(mp.x, mp.y);
      scene.crosshair.show();
      input.joystick?.show();
      input.touchActions?.show();
    } else {
      app.canvas.style.cursor = 'default';
      scene.crosshair.hide();
      input.joystick?.hide();
      input.touchActions?.hide();
    }

    // Retrieve shake early so fog and worldContainer use the same value
    const shake = effects.screenShake.getOffset();

    // Update fog-of-war and ambient effects from local player position
    const fogTransform = TransformStore.get(playerId);
    if (fogTransform) {
      // Collect environmental light sources for visibility fallback
      const envLights = scene.fogOverlay.getLightSources();
      const allLights: VisibilityLightSource[] = [...envLights];

      // In multiplayer: collect other players' cone positions for fog + visibility
      if (uiBundle.multiplayerActive) {
        const otherPlayerLights: { x: number; y: number; rotation: number }[] = [];
        for (const [entity, transform] of world.query(TransformStore, PlayerTagStore)) {
          if (entity !== playerId) {
            otherPlayerLights.push({ x: transform.x, y: transform.y, rotation: transform.rotation });
            // Approximate other player cones as circular light sources for getVisibilityAlpha()
            allLights.push({ x: transform.x, y: transform.y, radius: LIGHT_RADIUS, active: true });
          }
        }
        scene.fogOverlay.setPlayerLights(otherPlayerLights);
      }

      scene.zombieRenderer.setViewerState(fogTransform.x, fogTransform.y, fogTransform.rotation);
      scene.zombieRenderer.setLightSources(allLights);
      scene.itemRenderer.setViewerState(fogTransform.x, fogTransform.y, fogTransform.rotation);
      scene.itemRenderer.setLightSources(allLights);
      scene.fogOverlay.resize(app.screen.width, app.screen.height);
      // Pass shake so cone/lights track their sprites during screen shake
      scene.fogOverlay.update(
        fogTransform.x, fogTransform.y, fogTransform.rotation,
        camera.x, camera.y, shake.x, shake.y,
      );
      scene.ambientDust.setViewerPosition(fogTransform.x, fogTransform.y);
      scene.weatherRenderer.setViewerPosition(fogTransform.x, fogTransform.y);
    }
    scene.ambientDust.update(ticker.deltaMS);
    scene.weatherRenderer.update(ticker.deltaMS);

    // Dynamic music intensity (throttled to every 500ms)
    if (fogTransform && gameState.state === 'IN_GAME') {
      musicIntensityTimer += ticker.deltaMS;
      if (musicIntensityTimer >= 500) {
        musicIntensityTimer = 0;
        const playerHealth = HealthStore.get(playerId);
        let minDist = Infinity;
        for (const [, zt] of world.query(TransformStore, ZombieTagStore)) {
          const d = Math.hypot(zt.x - fogTransform.x, zt.y - fogTransform.y);
          if (d < minDist) minDist = d;
        }
        // Intensity: 0 at >300px, 1 at <80px
        const proxIntensity = minDist < 300 ? Math.min(1, (300 - minDist) / 220) : 0;
        // HP factor: boost intensity when HP is low
        const hpRatio = playerHealth ? playerHealth.current / playerHealth.max : 1;
        const hpIntensity = hpRatio < 0.3 ? (0.3 - hpRatio) / 0.3 : 0;
        // Living boss sets an intensity floor: phase 1 → 0.5, 2 → 0.75, 3 → 1.0;
        // enrage drives at least 0.85 — the boss theme never feels calm.
        let bossFloor = 0;
        const bossVisualsForMusic = uiBundle.multiplayerActive && uiBundle.stateSync
          ? [...uiBundle.stateSync.getBossVisuals().values()]
          : collectBossVisuals(world);
        for (const bossVisual of bossVisualsForMusic) {
          const bossPhase = bossVisual.hivemindPhase ?? 1;
          const floor = bossVisual.enraged ? 0.85 : 0.5 + 0.25 * (bossPhase - 1);
          if (floor > bossFloor) bossFloor = floor;
        }
        const intensity = Math.min(1, Math.max(bossFloor, proxIntensity + hpIntensity * 0.4));
        effects.audio.setMusicIntensity(intensity);
        // Heartbeat at very low HP
        if (hpRatio < 0.25 && hpRatio > 0) {
          effects.audio.playHeartbeat();
        }
      }
    }

    // Entity rendering
    scene.playerRenderer.update();
    // Apply visual recoil nudge to local player (visual only, no gameplay impact)
    const recoil = effects.movementVfx.getRecoilOffset();
    if (recoil.x !== 0 || recoil.y !== 0) {
      scene.playerRenderer.setVisualOffset(playerId, recoil.x, recoil.y);
    }
    scene.projectileRenderer.update();
    scene.grenadeRenderer.update();
    scene.zombieRenderer.update();
    scene.itemRenderer.update();
    scene.deployableRenderer.update();
    scene.explosiveBarrelRenderer.update();
    scene.lightSourceRenderer.update();
    scene.barricadeRenderer.update();

    // Grenade landing marker (pre-throw aim preview)
    // Only show when right mouse button is held so the marker doesn't clutter
    // the screen whenever the player carries grenades.
    if (gameState.state === 'IN_GAME') {
      const playerTransform = TransformStore.get(playerId);
      const grenadeInvForMarker = GrenadeInventoryStore.get(playerId);
      const hasGrenades = (grenadeInvForMarker?.count ?? 0) > 0
        && (grenadeInvForMarker?.cooldownTimer ?? 0) <= 0;
      const isAimingGrenade = hasGrenades && input.isMouseDown(2);
      if (playerTransform) {
        const mousePos = input.mousePosition;
        const worldMouseX = mousePos.x + camera.x - app.screen.width / 2;
        const worldMouseY = mousePos.y + camera.y - app.screen.height / 2;
        scene.grenadeRenderer.updateLandingMarker(
          playerTransform.x, playerTransform.y,
          worldMouseX, worldMouseY,
          gameConfig.grenade.throwRange, isAimingGrenade,
        );
      } else {
        scene.grenadeRenderer.updateLandingMarker(0, 0, 0, 0, 0, false);
      }
    } else {
      scene.grenadeRenderer.updateLandingMarker(0, 0, 0, 0, 0, false);
    }

    // Render particles
    scene.particleGfx.clear();
    for (const p of effects.particles.getActive()) {
      const alpha = p.fadeOut ? Math.max(0, p.life / p.maxLife) : 1;
      scene.particleGfx.circle(p.x, p.y, p.size);
      scene.particleGfx.fill({ color: p.color, alpha });
    }

    // Render damage numbers
    const activeDmg = effects.damageNumbers.getActive();
    for (let i = 0; i < scene.dmgTexts.length; i++) {
      const txt = scene.dmgTexts[i];
      if (!txt) continue;
      const dn = activeDmg[i];
      if (dn) {
        txt.text = String(dn.value);
        txt.x = dn.x;
        txt.y = dn.y;
        txt.alpha = dn.life / dn.maxLife;
        txt.visible = true;
      } else {
        txt.visible = false;
      }
    }

    // Render hitmarker (screen space)
    scene.hitmarkerGfx.clear();
    if (effects.hitmarker.isActive) {
      const cx = app.screen.width / 2;
      const cy = app.screen.height / 2;
      scene.hitmarkerGfx.moveTo(cx - HITMARKER_SIZE, cy - HITMARKER_SIZE);
      scene.hitmarkerGfx.lineTo(cx + HITMARKER_SIZE, cy + HITMARKER_SIZE);
      scene.hitmarkerGfx.moveTo(cx + HITMARKER_SIZE, cy - HITMARKER_SIZE);
      scene.hitmarkerGfx.lineTo(cx - HITMARKER_SIZE, cy + HITMARKER_SIZE);
      scene.hitmarkerGfx.stroke({ color: 0xffffff, width: HITMARKER_WIDTH, alpha: effects.hitmarker.opacity });
    }

    // Camera offset with screen shake + triumph zoom
    const triumphZoom = effects.triumphEffect.zoom;
    scene.worldContainer.scale.set(triumphZoom);
    scene.worldContainer.x = app.screen.width / 2 - camera.x * triumphZoom + shake.x;
    scene.worldContainer.y = app.screen.height / 2 - camera.y * triumphZoom + shake.y;

    // HUD update
    if (gameState.state === 'IN_GAME') {
      updateHud(ticker.deltaMS);
      radar?.update(ticker.deltaMS, world, playerId);
    }
  });

  /** Collect current input state and send to server. */
  function sendMultiplayerInput(): void {
    const transform = world.getComponent(playerId, TransformStore);
    const mouseAngle = transform?.rotation ?? 0;

    const keys: string[] = [];
    for (const k of ['w', 'a', 's', 'd']) {
      if (input.isKeyDown(k)) keys.push(k);
    }

    const actions: PlayerAction[] = [];
    if (input.isKeyJustDown('r')) actions.push({ type: 'reload' });
    let weaponSwitchSent = false;
    for (let slot = 1; slot <= 4; slot++) {
      if (input.isKeyJustDown(String(slot))) {
        actions.push({ type: 'weaponSwitch', slot });
        weaponSwitchSent = true;
      }
    }
    // Scroll wheel weapon cycling (if no number key was pressed)
    if (!weaponSwitchSent) {
      const scrollDir = input.getScrollDirection();
      if (scrollDir !== 0) {
        actions.push({ type: 'weaponScroll', direction: scrollDir });
      }
    }
    if (input.isMouseJustDown(2) || input.isKeyJustDown('g')) {
      actions.push({ type: 'grenade', angle: mouseAngle });
    }
    if (input.isKeyDown('e')) actions.push({ type: 'interact' });

    uiBundle.connection.sendInput({
      seq: inputSeq++,
      keys,
      mouseAngle,
      mouseDown: input.isMouseDown(0),
      actions,
    });
  }
}
