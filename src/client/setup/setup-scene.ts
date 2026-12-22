import { itemsConfig } from '@shared/config';
import { LightSourceStore } from '@shared/game/components/light-source';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { TileMap } from '@shared/map/tile-map';
import type { Application } from 'pixi.js';
import { Container, Graphics, Text } from 'pixi.js';

import { TileMapRenderer } from '../game/map/tile-map-renderer';
import { AmbientDust } from '../game/rendering/ambient-dust';
import { BarricadeRenderer } from '../game/rendering/barricade-renderer';
import { BlackoutBurstDirector } from '../game/rendering/blackout-burst-director';
import { BlastWaveRenderer } from '../game/rendering/blast-wave-renderer';
import { BloodDecalRenderer } from '../game/rendering/blood-decal-renderer';
import { BloodWallDecalRenderer } from '../game/rendering/blood-wall-decal-renderer';
import { BossHazardRenderer } from '../game/rendering/boss-hazard-renderer';
import { BossTelegraphRenderer } from '../game/rendering/boss-telegraph-renderer';
import { CorpseDecalRenderer } from '../game/rendering/corpse-decal-renderer';
import { CrosshairRenderer } from '../game/rendering/crosshair-renderer';
import { DeployableRenderer } from '../game/rendering/deployable-renderer';
import { DoorRenderer } from '../game/rendering/door-renderer';
import { ExplosiveBarrelRenderer } from '../game/rendering/explosive-barrel-renderer';
import { fogLightSourcesFromMap, FogOverlay } from '../game/rendering/fog-overlay';
import { FurnitureRenderer } from '../game/rendering/furniture-renderer';
import { GrenadeRenderer } from '../game/rendering/grenade-renderer';
import { ItemRenderer } from '../game/rendering/item-renderer';
import { LightSourceRenderer } from '../game/rendering/light-source-renderer';
import { weatherLighting } from '../game/rendering/lighting-controller';
import { LightningDirector } from '../game/rendering/lightning-director';
import { MeleeArcRenderer } from '../game/rendering/melee-arc-renderer';
import { PlayerRenderer } from '../game/rendering/player-renderer';
import { PoisonPuddleRenderer } from '../game/rendering/poison-puddle-renderer';
import { PortalRenderer } from '../game/rendering/portal-renderer';
import { ProjectileRenderer } from '../game/rendering/projectile-renderer';
import { DAMAGE_NUMBER_POOL } from '../game/rendering/renderer-constants';
import { VignetteRenderer } from '../game/rendering/vignette-renderer';
import { WallDecalRenderer } from '../game/rendering/wall-decal-renderer';
import { WeatherRenderer } from '../game/rendering/weather-renderer';
import { ZombieRenderer } from '../game/rendering/zombie-renderer';

import type { EffectsBundle } from './create-effects';

interface SceneBundle {
  crosshair: CrosshairRenderer;
  worldContainer: Container;
  mapRenderer: TileMapRenderer;
  barricadeRenderer: BarricadeRenderer;
  playerRenderer: PlayerRenderer;
  projectileRenderer: ProjectileRenderer;
  grenadeRenderer: GrenadeRenderer;
  zombieRenderer: ZombieRenderer;
  itemRenderer: ItemRenderer;
  deployableRenderer: DeployableRenderer;
  explosiveBarrelRenderer: ExplosiveBarrelRenderer;
  lightSourceRenderer: LightSourceRenderer;
  fogOverlay: FogOverlay;
  ambientDust: AmbientDust;
  weatherRenderer: WeatherRenderer;
  lightningDirector: LightningDirector;
  blackoutBurstDirector: BlackoutBurstDirector;
  blastWaveRenderer: BlastWaveRenderer;
  meleeArcRenderer: MeleeArcRenderer;
  poisonPuddleRenderer: PoisonPuddleRenderer;
  bossHazardRenderer: BossHazardRenderer;
  bossTelegraphRenderer: BossTelegraphRenderer;
  bloodDecals: BloodDecalRenderer;
  bloodWallDecals: BloodWallDecalRenderer;
  corpseDecals: CorpseDecalRenderer;
  wallDecals: WallDecalRenderer;
  doorRenderer: DoorRenderer;
  furnitureRenderer: FurnitureRenderer;
  portalRenderer: PortalRenderer;
  vignette: VignetteRenderer;
  particleGfx: Graphics;
  dmgTexts: Text[];
  hitmarkerGfx: Graphics;
}

/** Create the PixiJS scene: world container, entity renderers, effects layers. */
export function setupScene(
  app: Application,
  world: World,
  tileMap: TileMap,
  eventBus: EventBus,
  effects: EffectsBundle,
): SceneBundle {
  const worldContainer = new Container();
  app.stage.addChild(worldContainer);

  // Tile map
  const mapRenderer = new TileMapRenderer(tileMap);
  worldContainer.addChild(mapRenderer.container);

  // Blood decals (below entities, above map)
  const bloodDecals = new BloodDecalRenderer(worldContainer);
  bloodDecals.setLevel(effects.goreLevel);

  // Blood wall splatters (zombie death near walls)
  const bloodWallDecals = new BloodWallDecalRenderer(worldContainer, tileMap);
  bloodWallDecals.setLevel(effects.goreLevel);

  // Corpse decals (above blood, below live entities)
  const corpseDecals = new CorpseDecalRenderer(worldContainer);
  const poisonPuddleRenderer = new PoisonPuddleRenderer();
  worldContainer.addChildAt(poisonPuddleRenderer.container, worldContainer.children.length > 0 ? 1 : 0);
  corpseDecals.setLevel(effects.goreLevel);

  // Boss ground layers: hazard zones + attack telegraphs (above decals, below entities)
  const bossHazardRenderer = new BossHazardRenderer();
  worldContainer.addChild(bossHazardRenderer.container);
  const bossTelegraphRenderer = new BossTelegraphRenderer();
  worldContainer.addChild(bossTelegraphRenderer.container);

  // Entity renderers
  const barricadeRenderer = new BarricadeRenderer(worldContainer, world, eventBus);
  const playerRenderer = new PlayerRenderer(worldContainer, world);
  const projectileRenderer = new ProjectileRenderer(worldContainer, world);
  const grenadeRenderer = new GrenadeRenderer(worldContainer, world);
  const zombieRenderer = new ZombieRenderer(worldContainer, world, tileMap);
  zombieRenderer.setGoreLevel(effects.goreLevel);
  const itemRenderer = new ItemRenderer(worldContainer, world, itemsConfig, tileMap);
  const deployableRenderer = new DeployableRenderer(worldContainer, world);
  const explosiveBarrelRenderer = new ExplosiveBarrelRenderer(worldContainer, world);

  const lightSourceRenderer = new LightSourceRenderer(worldContainer, world, eventBus);

  const doorRenderer = new DoorRenderer(worldContainer, world, eventBus);
  const furnitureRenderer = new FurnitureRenderer(worldContainer, tileMap, eventBus);
  // Portal pads sit on the floor under the entities, like the furniture props.
  const portalRenderer = new PortalRenderer(worldContainer, tileMap);


  // Blast wave VFX (expanding ring on grenade explosion)
  const blastWaveRenderer = new BlastWaveRenderer(worldContainer);
  eventBus.on('grenade:exploded', ({ x, y, radius }) => {
    blastWaveRenderer.trigger(x, y, radius);
  });
  // Boss slam/shockwave impact reuses the blast wave ring (works in SP + MP)
  eventBus.on('boss:slamImpact', ({ x, y, radius }) => {
    blastWaveRenderer.trigger(x, y, radius);
  });
  // Screamer howl: expanding ring shows the buff radius
  eventBus.on('zombie:screamed', ({ x, y, radius }) => {
    blastWaveRenderer.trigger(x, y, radius);
  });

  // Melee arc VFX (sweep arc on knife/katana swing)
  const meleeArcRenderer = new MeleeArcRenderer(worldContainer);
  eventBus.on('shot:fired', ({ x, y, angle, weaponType }) => {
    if (weaponType === 'katana') {
      meleeArcRenderer.triggerKatana(x, y, angle);
    } else if (weaponType === 'knife') {
      meleeArcRenderer.triggerKnife(x, y, angle);
    }
  });

  // Ambient dust (floating motes for atmospheric depth)
  const ambientDust = new AmbientDust();
  worldContainer.addChild(ambientDust.graphics);

  // Weather precipitation (rain/storm streaks — world space, above entities)
  const weatherRenderer = new WeatherRenderer();
  worldContainer.addChild(weatherRenderer.graphics);

  // Lightning flashes during storms (screen flash + full-sight + thunder)
  const lightningDirector = new LightningDirector(effects.audio, weatherLighting);
  eventBus.on('weather:changed', ({ kind, waveNumber }) => {
    weatherRenderer.setWeather(kind);
    lightningDirector.setStorm(kind === 'storm', waveNumber);
  });

  // Blackout bursts (deeper darkness pulse during 'blackout' weather waves).
  // Activated/deactivated from setup-game-events.ts (applyWeather/clearWeather),
  // which knows the active modifier — 'weather:changed' doesn't carry 'blackout'.
  const blackoutBurstDirector = new BlackoutBurstDirector(weatherLighting);
  // Arena feel: a lightning accent punctuates boss phase changes
  eventBus.on('boss:phaseChange', () => {
    lightningDirector.triggerFlash();
  });

  // Fog of war overlay (darkness outside player's light radius)
  const fogOverlay = new FogOverlay();
  // Register environmental light sources from map data. Rebuilt on rotation
  // and restart from the same helper — see create-renderer's onMapRebuilt.
  fogOverlay.setLightSources(fogLightSourcesFromMap(tileMap));
  // Sync light toggles from LightInteractionSystem
  eventBus.on('light:toggled', ({ entityId, active: _active }) => {
    // Find matching light source index by checking all sources
    const sources = tileMap.lightSources;
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      if (!src) continue;
      // Match by tile position from the toggled entity
      const lightComp = LightSourceStore.get(entityId);
      if (lightComp && lightComp.tileX === src.tileX && lightComp.tileY === src.tileY) {
        fogOverlay.toggleLight(i);
        break;
      }
    }
  });
  // Effects layers (in world space, on top of fog)
  const particleGfx = new Graphics();
  worldContainer.addChild(particleGfx);

  const dmgNumberContainer = new Container();
  worldContainer.addChild(dmgNumberContainer);
  const dmgTexts: Text[] = [];
  for (let i = 0; i < DAMAGE_NUMBER_POOL; i++) {
    const txt = new Text({
      text: '',
      style: {
        fontSize: 14,
        fontWeight: 'bold',
        fill: 0xfbbf24,
        stroke: { color: 0x000000, width: 2 },
      },
    });
    txt.anchor.set(0.5, 1);
    txt.visible = false;
    dmgNumberContainer.addChild(txt);
    dmgTexts.push(txt);
  }

  // Fog of war overlay (screen space — uses Canvas2D radial gradients)
  fogOverlay.resize(app.screen.width, app.screen.height);
  app.stage.addChild(fogOverlay.container);

  // Lightning flash overlay (screen space, above fog)
  app.stage.addChild(lightningDirector.graphics);

  // Hitmarker (screen space)
  const hitmarkerGfx = new Graphics();
  app.stage.addChild(hitmarkerGfx);

  // Vignette overlay (screen space, above everything)
  const vignette = new VignetteRenderer();
  vignette.setLevel(effects.goreLevel);
  app.stage.addChild(vignette.graphics);

  // Custom crosshair cursor (screen space, topmost layer)
  const crosshair = new CrosshairRenderer();
  crosshair.hide();
  app.stage.addChild(crosshair.graphics);

  // Wire gore callbacks from effects system
  effects.goreCallbacks.onGoreDeath.push((x, y) => { bloodDecals.spawn(x, y); });
  effects.goreCallbacks.onDamageFlash.push(() => { vignette.triggerDamageFlash(); });

  // Corpse decals + blood wall splatters on zombie death
  eventBus.on('zombie:died', ({ x, y, zombieType }) => {
    if (effects.goreLevel >= 1) {
      corpseDecals.spawn(x, y, zombieType);
      bloodWallDecals.spawn(x, y);
    }
  });

  // Wall decals — bullet holes where projectiles hit walls
  const wallDecals = new WallDecalRenderer(worldContainer);
  eventBus.on('projectile:wallHit', ({ x, y, angle }) => {
    wallDecals.spawn(x, y, angle);
  });

  // Listen for gore level changes at runtime
  const originalSetGore = effects.setGoreLevel.bind(effects);
  effects.setGoreLevel = (level) => {
    originalSetGore(level);
    bloodDecals.setLevel(level);
    bloodWallDecals.setLevel(level);
    corpseDecals.setLevel(level);
    vignette.setLevel(level);
    zombieRenderer.setGoreLevel(level);
  };

  return {
    crosshair, worldContainer, mapRenderer, barricadeRenderer,
    playerRenderer, projectileRenderer, grenadeRenderer, zombieRenderer, itemRenderer, deployableRenderer, explosiveBarrelRenderer,
    doorRenderer, furnitureRenderer, portalRenderer, lightSourceRenderer, fogOverlay, ambientDust, weatherRenderer, lightningDirector, blackoutBurstDirector, blastWaveRenderer, meleeArcRenderer, poisonPuddleRenderer, bossHazardRenderer, bossTelegraphRenderer, bloodDecals, bloodWallDecals, corpseDecals, wallDecals, vignette,
    particleGfx, dmgTexts, hitmarkerGfx,
  };
}
