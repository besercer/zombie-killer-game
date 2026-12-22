import { TILE_SIZE } from '@shared/constants';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TileMap } from '@shared/map/tile-map';
import { tileMapFromJSON } from '@shared/map/tile-map-from-json';
import { beforeEach, describe, expect, it } from 'vitest';

import { HealthStore } from '../components/health';
import { TransformStore } from '../components/transform';
import { ZombieTagStore } from '../components/zombie-tag';
import { System } from '../ecs/System';
import { World } from '../ecs/World';

import { WallGuardSystem } from './wall-guard-system';

/** 12x8 room: solid border, one solid pillar at tile (5,4), open otherwise. */
function makeMap(): TileMap {
  const width = 12;
  const height = 8;
  const rows: string[] = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const pillar = x === 5 && y === 4;
      row += border || pillar ? 'W' : '.';
    }
    rows.push(row);
  }
  return tileMapFromJSON({
    name: 'WallGuardTest',
    width,
    height,
    terrain: rows,
    playerSpawn: { x: 2, y: 2 },
    spawnPoints: [{ x: 2, y: 2, weight: 1 }],
    barricades: [],
  });
}

/** Centre of a tile, in world pixels. */
function centre(tileX: number, tileY: number): { x: number; y: number } {
  return { x: tileX * TILE_SIZE + TILE_SIZE / 2, y: tileY * TILE_SIZE + TILE_SIZE / 2 };
}

describe('WallGuardSystem', () => {
  let world: World;
  let map: TileMap;
  let system: WallGuardSystem;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(TransformStore);
    world.registerStore(HealthStore);
    world.registerStore(ZombieTagStore);
    map = makeMap();
    system = new WallGuardSystem(map);
    world.addSystem(system);
  });

  interface ZombieOpts {
    x: number;
    y: number;
    size?: number;
    hp?: number;
    isBoss?: boolean;
    stunTimer?: number;
  }

  function addZombie(opts: ZombieOpts): number {
    const entity = world.createEntity();
    world.addComponent(entity, TransformStore, { x: opts.x, y: opts.y, rotation: 0 });
    world.addComponent(entity, ZombieTagStore, {
      zombieType: opts.isBoss === true ? 'brute' : 'tank',
      speed: 45,
      damage: 25,
      attackCooldownMs: 1500,
      attackCooldownTimer: 0,
      size: opts.size ?? 24,
      lootValue: 50,
      explosionRadius: 0,
      explosionDamage: 0,
      isBoss: opts.isBoss ?? false,
      stunTimer: opts.stunTimer ?? 0,
      originalSpeed: 45,
      dropChance: 0,
      dropTable: [],
      knockbackVx: 0,
      knockbackVy: 0,
      boltCooldownMs: 0,
      boltCooldownTimer: 0,
      boltSpeed: 0,
      boltDamage: 0,
      boltRange: 0,
    });
    world.addComponent(entity, HealthStore, {
      current: opts.hp ?? 500,
      max: 500,
      iFrameTimer: 0,
      iFrameDuration: 0,
      damageFlashTimer: 0,
      damageFlashDuration: 0,
    });
    return entity;
  }

  function tileOf(entity: number): { x: number; y: number } {
    const t = TransformStore.get(entity);
    if (!t) throw new Error('no transform');
    return { x: Math.floor(t.x / TILE_SIZE), y: Math.floor(t.y / TILE_SIZE) };
  }

  function isBuried(entity: number): boolean {
    const tile = tileOf(entity);
    return map.isSolid(tile.x, tile.y);
  }

  it('runs after the last transform writer', () => {
    // Separation (36) is the last system to move zombies. A guard that runs
    // before it gets undone in the same tick, which is precisely how #616
    // survived having a rescue helper in the codebase already.
    expect(system.priority).toBe(37);
  });

  it('leaves a body on open ground untouched', () => {
    const pos = centre(3, 3);
    const z = addZombie(pos);

    world.update(16);

    const t = TransformStore.get(z);
    expect(t?.x).toBe(pos.x);
    expect(t?.y).toBe(pos.y);
    expect(system.rescueCount).toBe(0);
  });

  it('pulls a buried body back onto open ground', () => {
    const z = addZombie(centre(5, 4)); // inside the pillar
    expect(isBuried(z)).toBe(true);

    world.update(16);

    expect(isBuried(z)).toBe(false);
    expect(system.rescueCount).toBe(1);
  });

  it('rescues a STUNNED body — ZombieAI would have skipped it', () => {
    // The old in-loop call sat behind `if (zombie.stunTimer > 0) continue`.
    const z = addZombie({ ...centre(5, 4), stunTimer: 2000 });

    world.update(16);

    expect(isBuried(z)).toBe(false);
  });

  it('rescues with zero players alive — ZombieAI would have returned early', () => {
    // The old call sat after `if (players.length === 0) return`. This world has
    // no player entity at all, which is the same situation.
    const z = addZombie(centre(5, 4));

    world.update(16);

    expect(isBuried(z)).toBe(false);
  });

  it('rescues a boss — ZombieAI skipped bosses entirely', () => {
    const z = addZombie({ ...centre(5, 4), isBoss: true, size: 40 });

    world.update(16);

    expect(isBuried(z)).toBe(false);
  });

  it('leaves a corpse where it died', () => {
    // Dead bodies are mid-despawn; rescuing one is a visible teleport for nothing.
    const pos = centre(5, 4);
    const z = addZombie({ ...pos, hp: 0 });

    world.update(16);

    const t = TransformStore.get(z);
    expect(t?.x).toBe(pos.x);
    expect(system.rescueCount).toBe(0);
  });

  it('keeps counting across ticks and resets on demand', () => {
    const z = addZombie(centre(5, 4));
    world.update(16);
    expect(system.rescueCount).toBe(1);

    // Put it back in the pillar; the guard must catch it again.
    const t = TransformStore.get(z);
    if (t) {
      t.x = centre(5, 4).x;
      t.y = centre(5, 4).y;
    }
    world.update(16);
    expect(system.rescueCount).toBe(2);

    system.reset();
    expect(system.rescueCount).toBe(0);
  });

  it('cleans up after a writer that runs at the same tick, not before it', () => {
    // The ordering claim, proved by behaviour instead of by asserting the number.
    // This stand-in buries a body at priority 36 — the slot SeparationSystem
    // occupies, and also roughly where the necromancer's summon ring and the
    // hivemind's teleport write raw positions. A guard placed before it would see
    // a clean world, "fix" nothing, and leave the body buried until the next tick;
    // set WallGuardSystem.priority below 36 and this test goes red.
    class BuryingWriter extends System {
      readonly priority = 36;
      constructor(private readonly target: number) {
        super();
      }
      update(): void {
        const t = TransformStore.get(this.target);
        if (t) {
          t.x = centre(5, 4).x;
          t.y = centre(5, 4).y;
        }
      }
    }

    const z = addZombie(centre(3, 3));
    world.addSystem(new BuryingWriter(z));

    world.update(16);

    expect(isBuried(z)).toBe(false);
    expect(system.rescueCount).toBe(1);
  });

  it('does nothing without a tile map', () => {
    const mapless = new WallGuardSystem();
    const pos = centre(5, 4);
    const z = addZombie(pos);

    mapless.update(world, 16);

    expect(TransformStore.get(z)?.x).toBe(pos.x);
  });
});
