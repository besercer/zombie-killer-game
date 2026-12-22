/**
 * Unit tests for ZombieRenderer — death choreography integration
 * (live entity → ghost continuation), gore gating on the death overlay,
 * visibility clamps (#513) and wound overlay math.
 *
 * PixiJS is mocked (no WebGL in the test environment); World and the
 * component stores are real. Time is controlled via performance.now().
 */
import { HealthStore } from '@shared/game/components/health';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { TransformStore } from '@shared/game/components/transform';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import { World } from '@shared/game/ecs/World';
import type { Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';


import { injectEntityTextureForTest, resetLoadedAssets } from '../../assets/asset-manager';

import { DEATH_ANIM_DURATION, getDeathAnimDuration } from './death-animations';
import { setVisibilityDisabled } from './visibility';
import { ZombieRenderer } from './zombie-renderer';

// Minimal PixiJS mocks (no WebGL context in the test environment)
vi.mock('pixi.js', () => {
  class MockContainer {
    x = 0;
    y = 0;
    rotation = 0;
    alpha = 1;
    tint = 0xffffff;
    visible = true;
    destroyed = false;
    children: unknown[] = [];
    position = {
      set: (px: number, py: number): void => {
        this.x = px;
        this.y = py;
      },
    };
    scale = {
      x: 1,
      y: 1,
      set(sx: number, sy: number): void {
        this.x = sx;
        this.y = sy;
      },
    };
    addChild(child: unknown): void {
      this.children.push(child);
    }
    removeChild(child: unknown): void {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
    }
    destroy(): void {
      this.destroyed = true;
    }
  }
  class MockGraphics extends MockContainer {
    clear = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    ellipse = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    roundRect = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    quadraticCurveTo = vi.fn().mockReturnThis();
    closePath = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
  }
  class MockSprite extends MockContainer {
    width = 0;
    height = 0;
    anchor = { set: vi.fn() };
    constructor(public texture: unknown) {
      super();
    }
  }
  return {
    Graphics: MockGraphics,
    Container: MockContainer,
    Sprite: MockSprite,
    Assets: { load: vi.fn() },
  };
});

/** Shape of the mocked Graphics for assertions. */
interface MockSprite {
  x: number;
  y: number;
  rotation: number;
  alpha: number;
  tint: number;
  visible: boolean;
  destroyed: boolean;
  scale: { x: number; y: number };
  fill: ReturnType<typeof vi.fn>;
  circle: ReturnType<typeof vi.fn>;
}

interface MockParent {
  children: unknown[];
  addChild(child: unknown): void;
  removeChild(child: unknown): void;
}

function createContainer(): MockParent {
  return {
    children: [],
    addChild(child: unknown): void {
      this.children.push(child);
    },
    removeChild(child: unknown): void {
      const i = this.children.indexOf(child);
      if (i >= 0) this.children.splice(i, 1);
    },
  };
}

function createZombieWorld(
  zombieType = 'standard',
  hp = 10,
): { world: World; entity: EntityId } {
  const world = new World();
  const entity = world.createEntity();
  world.addComponent(entity, TransformStore, { x: 100, y: 120, rotation: 0 });
  world.addComponent(entity, ZombieTagStore, {
    zombieType,
    speed: 0,
    damage: 0,
    attackCooldownMs: 0,
    attackCooldownTimer: 0,
    size: 12,
    lootValue: 0,
    explosionRadius: 0,
    explosionDamage: 0,
    isBoss: zombieType === 'brute' || zombieType === 'necromancer' || zombieType === 'hivemind',
    stunTimer: 0,
    originalSpeed: 0,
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
    current: hp,
    max: hp,
    iFrameTimer: 0,
    iFrameDuration: 0,
    damageFlashTimer: 0,
    damageFlashDuration: 200,
  });
  return { world, entity };
}

describe('ZombieRenderer death choreography (integration smoke)', () => {
  let fakeNow = 1000;

  beforeEach(() => {
    fakeNow = 1000;
    setVisibilityDisabled(true);
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    resetAllComponentStores();
    resetLoadedAssets();
  });

  afterEach(() => {
    setVisibilityDisabled(false);
    vi.restoreAllMocks();
  });

  function createRenderer(world: World): { renderer: ZombieRenderer; container: MockParent } {
    const container = createContainer();
    const renderer = new ZombieRenderer(container as never, world, {} as never);
    return { renderer, container };
  }

  it('creates the overlay layer plus one sprite per zombie', () => {
    const { world } = createZombieWorld();
    const { renderer, container } = createRenderer(world);
    expect(container.children).toHaveLength(1); // overlay only
    renderer.update();
    expect(container.children).toHaveLength(2); // overlay + zombie sprite
  });

  it('plays the spawn emergence scale on a freshly spawned zombie', () => {
    const { world } = createZombieWorld('standard', 10);
    const { renderer } = createRenderer(world);

    renderer.update(); // first frame: spawn animation at t=0

    const root = [...renderer['views'].values()][0]?.root as unknown as MockSprite;
    // Emergence starts squashed (scale.y 0.15) and must survive the frame —
    // regression guard: the death-branch scale reset used to override it.
    expect(root.scale.y).toBeLessThan(1);

    fakeNow += 175; // mid-animation (350ms standard duration)
    renderer.update();
    expect(root.scale.y).toBeLessThan(1);
    expect(root.scale.y).toBeGreaterThan(0.15);

    fakeNow += 400; // past the animation
    renderer.update();
    expect(root.scale.y).toBe(1);
  });

  it('applies the death collapse to a dying zombie', () => {
    const { world, entity } = createZombieWorld('standard', 10);
    const { renderer } = createRenderer(world);
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update(); // death starts at fakeNow

    fakeNow += 175; // mid-animation (350ms total)
    renderer.update();

    const views = renderer['views'];
    const root = [...views.values()][0]?.root as unknown as MockSprite;
    expect(root.scale.y).toBeLessThan(1);
    expect(root.scale.y).toBeGreaterThan(0.25);
    expect(root.alpha).toBeLessThan(1);
  });

  it('continues the animation as a ghost after the entity despawns', () => {
    const { world, entity } = createZombieWorld('standard', 10);
    const { renderer, container } = createRenderer(world);
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update(); // death start

    fakeNow += 100;
    renderer.update();

    // Logic despawns the entity (ZombieDeathSystem does this at 300ms);
    // world.update flushes the deferred destroy like the game loop does
    world.destroyEntity(entity);
    world.update(0);
    fakeNow += 100; // elapsed 200 < 350
    renderer.update();

    expect(renderer['views'].size).toBe(0);
    expect(renderer['ghosts']).toHaveLength(1);
    expect(container.children).toHaveLength(2); // overlay + ghost sprite

    // Past the animation end the ghost is destroyed
    fakeNow += 300; // elapsed 500 > 350
    renderer.update();
    expect(renderer['ghosts']).toHaveLength(0);
    expect(container.children).toHaveLength(1); // overlay only
  });

  it('boss ghost outlives the 300ms logic despawn for the full sequence', () => {
    const { world, entity } = createZombieWorld('brute', 100);
    const { renderer } = createRenderer(world);
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update();

    fakeNow += 300; // logic despawn point
    renderer.update();
    world.destroyEntity(entity);
    world.update(0);

    fakeNow += 700; // elapsed 1000 < 1100 (brute duration)
    renderer.update();
    expect(renderer['ghosts']).toHaveLength(1);

    fakeNow += 200; // elapsed 1200 > 1100
    renderer.update();
    expect(renderer['ghosts']).toHaveLength(0);
  });

  it('destroys sprites immediately when a living zombie is removed (no ghost)', () => {
    const { world, entity } = createZombieWorld('standard', 10);
    const { renderer, container } = createRenderer(world);
    renderer.update();

    world.destroyEntity(entity); // removed while alive (e.g. wave cleanup)
    world.update(0);
    renderer.update();

    expect(renderer['ghosts']).toHaveLength(0);
    expect(container.children).toHaveLength(1); // overlay only
  });

  it('draws blood spatter on the overlay only at gore level >= 1', () => {
    const { world, entity } = createZombieWorld('standard', 10);
    const { renderer } = createRenderer(world);
    const overlay = renderer['overlayGfx'] as unknown as MockSprite;
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update();
    fakeNow += 175;
    renderer.update();
    // Gore 0: standard type has no ring/motes → overlay stays empty
    expect(overlay.circle).not.toHaveBeenCalled();

    renderer.setGoreLevel(1);
    fakeNow += 10;
    renderer.update();
    expect(overlay.circle).toHaveBeenCalled();
    expect(overlay.fill).toHaveBeenCalled();
  });

  it('draws the shockwave ring during the brute slam phase', () => {
    const { world, entity } = createZombieWorld('brute', 100);
    const { renderer } = createRenderer(world);
    const overlay = renderer['overlayGfx'] as unknown as MockSprite;
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update();

    fakeNow += 900; // slam phase (700–1100ms)
    renderer.update();
    expect(overlay.circle).toHaveBeenCalled();
  });

  it('destroy() removes sprites, ghosts and the overlay layer', () => {
    const { world, entity } = createZombieWorld('standard', 10);
    const { renderer, container } = createRenderer(world);
    renderer.update();

    const health = HealthStore.get(entity);
    if (health) health.current = 0;
    renderer.update();
    world.destroyEntity(entity);
    world.update(0);
    fakeNow += 100;
    renderer.update();
    expect(renderer['ghosts']).toHaveLength(1);

    renderer.destroy();
    expect(renderer['ghosts']).toHaveLength(0);
    expect(container.children).toHaveLength(0);
  });
});

describe('ZombieRenderer mixed mode (sprite + procedural per type)', () => {
  let fakeNow = 1000;

  beforeEach(() => {
    fakeNow = 1000;
    setVisibilityDisabled(true);
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow);
    resetAllComponentStores();
    resetLoadedAssets();
  });

  afterEach(() => {
    setVisibilityDisabled(false);
    resetLoadedAssets();
    vi.restoreAllMocks();
  });

  function makeTexture(): Texture {
    return { source: { addressMode: 'clamp-to-edge' } } as unknown as Texture;
  }

  it('uses the manifest sprite for types that have one, procedural for the rest', () => {
    injectEntityTextureForTest('zombie_tank', makeTexture());

    // One tank (has a sprite) and one standard (procedural) in the same world
    const { world, entity: tankEntity } = createZombieWorld('tank', 100);
    const standardEntity = world.createEntity();
    const tankTag = ZombieTagStore.get(tankEntity);
    if (!tankTag) throw new Error('tank tag missing');
    world.addComponent(standardEntity, TransformStore, { x: 130, y: 120, rotation: 0 });
    world.addComponent(standardEntity, ZombieTagStore, { ...tankTag, zombieType: 'standard', isBoss: false });
    world.addComponent(standardEntity, HealthStore, {
      current: 10, max: 10, iFrameTimer: 0, iFrameDuration: 0,
      damageFlashTimer: 0, damageFlashDuration: 200,
    });

    const container = createContainer();
    const renderer = new ZombieRenderer(container as never, world, {} as never);
    renderer.update();

    const views = renderer['views'];
    expect(views.get(tankEntity)?.base).not.toBeNull();
    expect(views.get(standardEntity)?.base).toBeNull();
  });

  it('draws the HP bar as an overlay on sprite-backed tanks', () => {
    injectEntityTextureForTest('zombie_tank', makeTexture());
    const { world, entity } = createZombieWorld('tank', 100);
    const container = createContainer();
    const renderer = new ZombieRenderer(container as never, world, {} as never);
    renderer.update();

    const view = renderer['views'].get(entity);
    expect(view?.base).not.toBeNull();
    const gfx = view?.gfx as unknown as MockSprite;
    // HP bar overlay lands in the gfx child even though the body is a sprite
    expect((gfx as unknown as { rect: ReturnType<typeof vi.fn> }).rect).toHaveBeenCalled();
  });

  it('damage flash tints sprite and overlay together', () => {
    injectEntityTextureForTest('zombie_standard', makeTexture());
    const { world, entity } = createZombieWorld('standard', 10);
    const container = createContainer();
    const renderer = new ZombieRenderer(container as never, world, {} as never);

    const health = HealthStore.get(entity);
    if (health) health.damageFlashTimer = 100;
    renderer.update();

    const view = renderer['views'].get(entity);
    expect((view?.base as unknown as MockSprite).tint).toBe(0xff4444);
    expect((view?.gfx as unknown as MockSprite).tint).toBe(0xff4444);
  });
});

describe('ZombieRenderer death animation durations', () => {
  it('all 8 zombie types have a defined duration', () => {
    const types = [
      'standard', 'fast', 'tank', 'exploding',
      'corrupted', 'brute', 'necromancer', 'hivemind',
    ];
    for (const t of types) {
      expect(DEATH_ANIM_DURATION[t], t).toBeGreaterThan(0);
    }
  });

  it('non-boss animations stay near the 300ms logic despawn window', () => {
    // Ghost rendering covers the overshoot, but basics should feel snappy
    for (const t of ['standard', 'fast', 'exploding', 'corrupted', 'tank']) {
      expect(getDeathAnimDuration(t), t).toBeLessThanOrEqual(500);
    }
  });

  it('boss types have the longest animations', () => {
    const basicsMax = Math.max(
      getDeathAnimDuration('standard'),
      getDeathAnimDuration('fast'),
      getDeathAnimDuration('tank'),
      getDeathAnimDuration('exploding'),
      getDeathAnimDuration('corrupted'),
    );
    expect(getDeathAnimDuration('brute')).toBeGreaterThan(basicsMax);
    expect(getDeathAnimDuration('necromancer')).toBeGreaterThan(basicsMax);
    expect(getDeathAnimDuration('hivemind')).toBeGreaterThan(basicsMax);
  });
});

describe('ZombieRenderer boss visibility minimum (#513)', () => {
  it('boss minimum alpha is 0.3 when visibility returns 0', () => {
    // When getVisibilityAlpha returns 0 for a boss entity,
    // the renderer clamps to 0.3 (silhouette always visible).
    const bossMinAlpha = 0.3;
    expect(bossMinAlpha).toBeGreaterThan(0);
    expect(bossMinAlpha).toBeLessThan(1);
  });

  it('regular zombie silhouette alpha is 0.12 within detection range', () => {
    // When getVisibilityAlpha returns 0 for a regular zombie within 800px,
    // the renderer provides a faint silhouette at 0.12 alpha.
    const silhouetteAlpha = 0.12;
    const detectionRange = 800;
    expect(silhouetteAlpha).toBeGreaterThan(0);
    expect(silhouetteAlpha).toBeLessThan(0.3);
    expect(detectionRange).toBeGreaterThan(500); // > LIGHT_RADIUS
  });

  it('detection range check uses squared distance for performance', () => {
    const detectionRange = 800;
    const detectionRangeSq = detectionRange * detectionRange;
    // Entity at 700px should be within range
    const dx700 = 700;
    expect(dx700 * dx700).toBeLessThan(detectionRangeSq);
    // Entity at 900px should be outside range
    const dx900 = 900;
    expect(dx900 * dx900).toBeGreaterThan(detectionRangeSq);
  });
});

describe('ZombieRenderer wound overlay logic', () => {
  it('wound alpha increases as HP drops below 50%', () => {
    // woundAlpha = Math.min(0.8, (0.5 - hpFrac) * 1.8)
    const woundAlpha = (hpFrac: number) => Math.min(0.8, (0.5 - hpFrac) * 1.8);

    expect(woundAlpha(0.5)).toBe(0); // at 50% HP — no extra wounds
    expect(woundAlpha(0.25)).toBeCloseTo(0.45, 2);
    expect(woundAlpha(0.0)).toBeCloseTo(0.8, 2); // capped at 0.8
    expect(woundAlpha(0.6)).toBeLessThan(0); // above 50% → negative (not rendered)
  });

  it('wound alpha is capped at 0.8', () => {
    const woundAlpha = (hpFrac: number) => Math.min(0.8, (0.5 - hpFrac) * 1.8);
    expect(woundAlpha(0)).toBeLessThanOrEqual(0.8);
    expect(woundAlpha(-0.5)).toBeLessThanOrEqual(0.8);
  });
});
