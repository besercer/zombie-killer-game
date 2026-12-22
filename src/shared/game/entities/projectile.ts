import type { Projectile } from '../components/projectile';
import { ProjectileStore } from '../components/projectile';
import { TransformStore } from '../components/transform';
import type { EntityId } from '../ecs/Entity';
import type { World } from '../ecs/World';
import { ObjectPool } from '../pool/object-pool';

const POOL_INITIAL = 200;
const POOL_MAX = 500;

/** Spawn parameters for a single projectile. */
interface ProjectileSpawnParams {
  x: number;
  y: number;
  angle: number;
  speed: number;
  damage: number;
  range: number;
  ownerId: number;
  weaponType?: string;
  hitsPlayers?: boolean;
  isPiercing?: boolean;
  isExplosive?: boolean;
  explosionRadius?: number;
  explosionDamage?: number;
}

/** Manages projectile entity lifecycle with object pooling. */
export class ProjectileManager {
  private readonly pool: ObjectPool<Projectile>;
  private readonly activeEntities = new Map<EntityId, Projectile>();

  constructor(private readonly world: World) {
    this.pool = new ObjectPool<Projectile>({
      factory: (): Projectile => ({
        vx: 0,
        vy: 0,
        damage: 0,
        distanceTraveled: 0,
        maxRange: 0,
        ownerId: 0,
        weaponType: '',
        hitsPlayers: false,
        isPiercing: false,
        piercedEntities: new Set(),
        isExplosive: false,
        explosionRadius: 0,
        explosionDamage: 0,
      }),
      reset: (p: Projectile): void => {
        p.vx = 0;
        p.vy = 0;
        p.damage = 0;
        p.distanceTraveled = 0;
        p.maxRange = 0;
        p.ownerId = 0;
        p.weaponType = '';
        p.hitsPlayers = false;
        p.isPiercing = false;
        p.piercedEntities.clear();
        p.isExplosive = false;
        p.explosionRadius = 0;
        p.explosionDamage = 0;
      },
      initialSize: POOL_INITIAL,
      maxSize: POOL_MAX,
    });
  }

  /** Spawn a projectile from the pool. Returns the entity ID, or undefined if pool exhausted. */
  spawn(params: ProjectileSpawnParams): EntityId | undefined {
    const projectile = this.pool.acquire();
    if (!projectile) {
      console.warn('[ProjectileManager] Pool exhausted, cannot spawn projectile');
      return undefined;
    }

    projectile.vx = Math.cos(params.angle) * params.speed;
    projectile.vy = Math.sin(params.angle) * params.speed;
    projectile.damage = params.damage;
    projectile.distanceTraveled = 0;
    projectile.maxRange = params.range;
    projectile.ownerId = params.ownerId;
    projectile.weaponType = params.weaponType ?? '';
    projectile.hitsPlayers = params.hitsPlayers ?? false;
    projectile.isPiercing = params.isPiercing ?? false;
    projectile.piercedEntities.clear();
    projectile.isExplosive = params.isExplosive ?? false;
    projectile.explosionRadius = params.explosionRadius ?? 0;
    projectile.explosionDamage = params.explosionDamage ?? 0;

    const entity = this.world.createEntity();
    this.world.addComponent(entity, TransformStore, {
      x: params.x,
      y: params.y,
      rotation: params.angle,
    });
    this.world.addComponent(entity, ProjectileStore, projectile);
    this.activeEntities.set(entity, projectile);

    return entity;
  }

  /** Despawn a projectile — return component to pool, destroy entity. */
  despawn(entity: EntityId): void {
    const projectile = this.activeEntities.get(entity);
    if (projectile) {
      this.pool.release(projectile);
      this.activeEntities.delete(entity);
    }
    this.world.destroyEntity(entity);
  }

  /** Despawn all active projectiles — return components to pool, destroy entities. */
  despawnAll(): void {
    for (const [entity, projectile] of this.activeEntities) {
      this.pool.release(projectile);
      this.world.destroyEntity(entity);
    }
    this.activeEntities.clear();
  }

  /** Number of active projectiles. */
  get activeCount(): number {
    return this.activeEntities.size;
  }

  /** Number of available pool slots. */
  get availableCount(): number {
    return this.pool.available;
  }
}
