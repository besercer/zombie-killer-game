/**
 * Read-only debug hook for automated verification (`window.__zk_debug`).
 *
 * DEV-ONLY. The single call site in main.ts is wrapped in `import.meta.env.DEV`,
 * which Vite statically replaces with `false` for production builds so this whole
 * module is tree-shaken away. `scripts/check-no-debug-hook.ts` proves that against
 * the real build output — the guard is a gate, not a promise.
 *
 * Why this exists: verifying game feel used to mean squinting at screenshots and
 * guessing. With this hook a Playwright run can *measure* — where entities are, what
 * the wave state is, and crucially in which ORDER events fired. That last part is what
 * makes "the telegraph must be visible BEFORE the damage lands" a machine-checkable
 * assertion instead of an opinion.
 */

import { itemsConfig } from '@shared/config';
import { BarricadeStore } from '@shared/game/components/barricade';
import { CurrencyStore } from '@shared/game/components/currency';
import { DeployableStore } from '@shared/game/components/deployable';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { GrenadeStore } from '@shared/game/components/grenade';
import { HazardStore } from '@shared/game/components/hazard';
import { HealthStore } from '@shared/game/components/health';
import { ItemStore } from '@shared/game/components/item';
import { LightSourceStore } from '@shared/game/components/light-source';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { PortalStore } from '@shared/game/components/portal';
import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { BossVisual } from '@shared/game/systems/boss-visual-state';
import { setInvulnerable } from '@shared/game/systems/health-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import type { Application } from 'pixi.js';

import type { Camera } from '../game/camera';
import { collectBossVisuals } from '../game/rendering/boss-visual-source';

/** How many recent events to retain. Bounded — this runs inside the game loop. */
const EVENT_BUFFER_SIZE = 300;

export interface DebugEventRecord {
  /** Monotonic index — the ordering signal assertions rely on. */
  seq: number;
  /** ms since the hook was installed. */
  t: number;
  name: string;
  payload: unknown;
}

export interface DebugPlayerState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  currency: number;
  weapon: string;
  ammoInMag: number;
  reserveAmmo: number;
  isReloading: boolean;
}

export interface DebugZombie {
  id: number;
  x: number;
  y: number;
  hp: number;
  type: string;
  isBoss: boolean;
  /** Screen-space position — needed to aim the mouse at a specific zombie. */
  screenX: number;
  screenY: number;
}

export interface ZkDebugApi {
  readonly version: 1;
  getWave(): number;
  getWaveState(): string;
  getWaveCounts(): { total: number; remaining: number; killed: number };
  getPlayer(): DebugPlayerState | null;
  getZombies(): DebugZombie[];
  getItems(): { id: number; x: number; y: number; type: string }[];
  getEntityCount(): number;
  /**
   * Every entity with a Transform within `radius` of a world point, tagged with the
   * component stores it belongs to. Answers "what is actually drawn here?" without
   * guessing from pixels.
   */
  dumpEntitiesNear(x: number, y: number, radius: number): {
    id: number; x: number; y: number; rotation: number; dist: number; kinds: string[]; detail: string;
  }[];
  /**
   * Environmental damage zones (spore puddles, boss clouds).
   *
   * Deliberately NOT part of `dumpEntitiesNear`: hazard entities carry their
   * position inside the Hazard component and have no Transform at all, so they are
   * structurally invisible to anything that walks `TransformStore`. Verifying the
   * puddles from a live game needs its own door.
   */
  getHazards(): { id: number; x: number; y: number; radius: number; dps: number; ttlMs?: number }[];
  /**
   * Portal pairs and their shared cooldown (#596).
   *
   * Same reason as `getHazards`: a portal carries its tile coordinates in its own
   * component and has no Transform, so `dumpEntitiesNear` cannot see it. Tile
   * coordinates are returned as generated; multiply by TILE_SIZE for world space.
   */
  getPortals(): { id: number; ax: number; ay: number; bx: number; by: number; cooldownMs: number }[];
  worldToScreen(x: number, y: number): { x: number; y: number };
  /** Events in the order they fired, oldest first. */
  getEvents(name?: string): DebugEventRecord[];
  clearEvents(): void;
  /** True when `a` fired before `b` at least once (both must have fired). */
  firedBefore(a: string, b: string): boolean;
  /** Test affordance: jump straight to a wave (enters PREP for it). */
  skipToWave(wave: number): void;
  /** Test affordance: satisfy the wave-2+ ready gate. */
  markReady(): void;
  /**
   * Test affordance: make the player invulnerable. Needed because an idle player
   * dies within seconds, which makes stable visual inspection impossible.
   */
  setGodMode(enabled: boolean): void;
  /** Read-only boss visual descriptors (telegraphs/hazards) — evidence for V-Gates. */
  getBossVisuals(): BossVisual[];
  /**
   * Test affordance: apply damage to a zombie/boss. Drives HP-gated boss
   * behavior (enrage, charge, hivemind phases) for visual inspection without
   * grinding ammo through the shop economy.
   */
  hurtZombie(entityId: number, amount: number): void;
  /**
   * Test affordance: drop an item next to the player. Item spawns are timed and
   * weighted, so waiting for a specific type (nuke has weight 3) is not a
   * workable way to verify its effect. Returns the entity id.
   */
  spawnItem(itemType: string, offsetX?: number, offsetY?: number): number | null;
}

export interface DebugHookDeps {
  app: Application;
  world: World;
  camera: Camera;
  playerId: number;
  eventBus: EventBus;
  waveSystem: WaveSystem;
}

/**
 * Install the hook. Wraps `eventBus.emit` to record every event that passes
 * through — no per-event registration, so new events are captured automatically.
 */
export function installDebugHook(deps: DebugHookDeps): ZkDebugApi {
  const { app, world, camera, playerId, eventBus, waveSystem } = deps;

  const events: DebugEventRecord[] = [];
  const installedAt = performance.now();
  let seq = 0;

  /* eslint-disable @typescript-eslint/no-explicit-any -- deliberate generic passthrough tap over EventBus.emit */
  const originalEmit = eventBus.emit.bind(eventBus);
  const tappedEmit = (name: any, data: any): void => {
    events.push({ seq: seq++, t: Math.round(performance.now() - installedAt), name: name as string, payload: data });
    if (events.length > EVENT_BUFFER_SIZE) events.shift();
    originalEmit(name, data);
  };
  eventBus.emit = tappedEmit as typeof eventBus.emit;
  /* eslint-enable @typescript-eslint/no-explicit-any */

  function worldToScreen(x: number, y: number): { x: number; y: number } {
    // Mirrors create-renderer: worldContainer.x = screenW/2 - camera.x * zoom
    const c = app.stage.children[0];
    const zoom = c && 'scale' in c ? (c as { scale: { x: number } }).scale.x : 1;
    return {
      x: app.screen.width / 2 + (x - camera.x) * zoom,
      y: app.screen.height / 2 + (y - camera.y) * zoom,
    };
  }

  const api: ZkDebugApi = {
    version: 1,

    getWave: () => waveSystem.waveNumber,
    getWaveState: () => waveSystem.state,
    getWaveCounts: () => ({
      total: waveSystem.zombiesTotal,
      remaining: waveSystem.zombiesRemaining,
      killed: waveSystem.zombiesKilled,
    }),

    getPlayer() {
      const t = TransformStore.get(playerId);
      const h = HealthStore.get(playerId);
      const p = PlayerTagStore.get(playerId);
      if (!t || !h || !p) return null;
      const w = WeaponStore.get(playerId);
      const c = CurrencyStore.get(playerId);
      return {
        x: Math.round(t.x), y: Math.round(t.y),
        hp: Math.round(h.current), maxHp: h.max,
        speed: p.speed,
        currency: c?.amount ?? 0,
        weapon: w?.weaponType ?? 'none',
        ammoInMag: w?.ammoInMag ?? 0,
        reserveAmmo: w?.reserveAmmo ?? 0,
        isReloading: (w?.reloadTimer ?? 0) > 0,
      };
    },

    getZombies() {
      const out: DebugZombie[] = [];
      for (const [entity, tag] of ZombieTagStore.entries()) {
        const t = TransformStore.get(entity);
        if (!t) continue;
        const h = HealthStore.get(entity);
        const s = worldToScreen(t.x, t.y);
        out.push({
          id: entity, x: Math.round(t.x), y: Math.round(t.y),
          hp: Math.round(h?.current ?? 0), type: tag.zombieType, isBoss: tag.isBoss,
          screenX: Math.round(s.x), screenY: Math.round(s.y),
        });
      }
      return out;
    },

    getItems() {
      const out: { id: number; x: number; y: number; type: string }[] = [];
      for (const [entity, item] of ItemStore.entries()) {
        const t = TransformStore.get(entity);
        if (!t) continue;
        out.push({ id: entity, x: Math.round(t.x), y: Math.round(t.y), type: item.itemType });
      }
      return out;
    },

    getEntityCount: () => world.entityCount,

    getPortals() {
      const out: { id: number; ax: number; ay: number; bx: number; by: number; cooldownMs: number }[] = [];
      for (const [entity, p] of PortalStore.entries()) {
        out.push({
          id: entity,
          ax: p.ax, ay: p.ay,
          bx: p.bx, by: p.by,
          cooldownMs: Math.round(p.cooldownMs),
        });
      }
      return out;
    },
    getHazards() {
      const out: { id: number; x: number; y: number; radius: number; dps: number; ttlMs?: number }[] = [];
      for (const [entity, h] of HazardStore.entries()) {
        out.push({
          id: entity,
          x: Math.round(h.x), y: Math.round(h.y),
          radius: Math.round(h.radius),
          dps: h.dps,
          ...(h.ttlMs === undefined ? {} : { ttlMs: Math.round(h.ttlMs) }),
        });
      }
      return out;
    },

    worldToScreen,

    dumpEntitiesNear(x: number, y: number, radius: number) {
      const out: { id: number; x: number; y: number; rotation: number; dist: number; kinds: string[]; detail: string }[] = [];
      for (const [entity, t] of TransformStore.entries()) {
        const dist = Math.hypot(t.x - x, t.y - y);
        if (dist > radius) continue;
        const kinds: string[] = [];
        const detail: string[] = [];
        if (PlayerTagStore.has(entity)) kinds.push('player');
        const z = ZombieTagStore.get(entity);
        if (z) { kinds.push(z.isBoss ? 'boss' : 'zombie'); detail.push(z.zombieType); }
        const it = ItemStore.get(entity);
        if (it) { kinds.push('item'); detail.push(it.itemType); }
        const d = DeployableStore.get(entity);
        if (d) { kinds.push('deployable'); detail.push(JSON.stringify(d).slice(0, 80)); }
        if (ProjectileStore.has(entity)) kinds.push('projectile');
        if (GrenadeStore.has(entity)) kinds.push('grenade');
        if (BarricadeStore.has(entity)) kinds.push('barricade');
        if (ExplosiveBarrelStore.has(entity)) kinds.push('explosiveBarrel');
        if (DoorStore.has(entity)) kinds.push('door');
        if (LightSourceStore.has(entity)) kinds.push('light');
        if (kinds.length === 0) kinds.push('transform-only');
        out.push({
          id: entity, x: Math.round(t.x), y: Math.round(t.y),
          rotation: Math.round(t.rotation * 100) / 100,
          dist: Math.round(dist), kinds, detail: detail.join(' '),
        });
      }
      return out.sort((a, b) => a.dist - b.dist);
    },

    getEvents: (name?: string) => (name ? events.filter((e) => e.name === name) : [...events]),
    clearEvents: () => { events.length = 0; },

    firedBefore(a: string, b: string) {
      const firstA = events.find((e) => e.name === a);
      const firstB = events.find((e) => e.name === b);
      if (!firstA || !firstB) return false;
      return firstA.seq < firstB.seq;
    },

    skipToWave: (wave: number) => { waveSystem.skipToWave(wave); },
    markReady: () => { waveSystem.markReady(); },
    setGodMode: (enabled: boolean) => { setInvulnerable(world, playerId, enabled); },
    getBossVisuals: () => collectBossVisuals(world),
    hurtZombie: (entityId: number, amount: number) => {
      const health = HealthStore.get(entityId);
      if (health && health.current > 0) {
        health.current = Math.max(0, health.current - amount);
      }
    },

    spawnItem: (itemType: string, offsetX = 40, offsetY = 0) => {
      const playerTransform = TransformStore.get(playerId);
      if (!playerTransform) return null;
      const entity = world.createEntity();
      world.addComponent(entity, TransformStore, {
        x: playerTransform.x + offsetX,
        y: playerTransform.y + offsetY,
        rotation: 0,
      });
      world.addComponent(entity, ItemStore, { itemType, ttl: itemsConfig.despawnTime });
      eventBus.emit('item:spawned', {
        entityId: entity, itemType,
        x: playerTransform.x + offsetX, y: playerTransform.y + offsetY,
      });
      return entity;
    },
  };

  (window as unknown as { __zk_debug: ZkDebugApi }).__zk_debug = api;
  return api;
}
