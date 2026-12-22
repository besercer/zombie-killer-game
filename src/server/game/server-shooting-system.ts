import type { WeaponConfig } from '@shared/config';
import type { MeleeCandidate } from '@shared/game/combat/melee';
import { selectMeleeTargets } from '@shared/game/combat/melee';
import { DeployableStore } from '@shared/game/components/deployable';
import { HealthStore } from '@shared/game/components/health';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import type { Weapon } from '@shared/game/components/weapon';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import { composeOutgoingDamage } from '@shared/game/damage-composition';
import type { EntityId } from '@shared/game/ecs/Entity';
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import type { ProjectileManager } from '@shared/game/entities/projectile';
import type { EventBus } from '@shared/game/events/event-bus';
import { gameRandom } from '@shared/game/rng';
import { applyDamage } from '@shared/game/systems/health-system';

import type { ServerInputState } from './server-game-instance';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Server-side shooting system.
 * Reads mouse state from network InputState.
 *
 * @see ShootingSystem (client)
 */
export class ServerShootingSystem extends System {
  readonly priority = 15;

  constructor(
    private readonly getInput: (entityId: EntityId) => ServerInputState | undefined,
    private readonly projectileManager: ProjectileManager,
    private readonly eventBus?: EventBus,
    private readonly weaponsConfig?: Record<string, WeaponConfig>,
  ) {
    super();
  }

  update(world: World, dt: number): void {
    for (const [entity, transform, weapon] of world.query(
      TransformStore,
      WeaponStore,
      PlayerTagStore,
    )) {
      const input = this.getInput(entity);
      if (!input) continue;

      // Tick down fire cooldown
      if (weapon.fireCooldownTimer > 0) {
        weapon.fireCooldownTimer = Math.max(0, weapon.fireCooldownTimer - dt);
      }

      if (weapon.isMelee) {
        this.updateMelee(world, entity, transform, weapon, input);
      } else {
        this.updateRanged(world, entity, transform, weapon, input, dt);
      }
    }
  }

  /** Handle melee attack: no ammo/reload, instant damage to nearby zombies. */
  private updateMelee(
    world: World,
    entity: EntityId,
    transform: { x: number; y: number; rotation: number },
    weapon: Weapon,
    input: ServerInputState,
  ): void {
    const wantsFire = input.mouseJustDown;
    if (!wantsFire) return;
    if (weapon.fireCooldownTimer > 0) return;

    const candidates: MeleeCandidate[] = [];
    for (const [zombieEntity, zombieTransform, , health] of world.query(
      TransformStore,
      ZombieTagStore,
      HealthStore,
    )) {
      if (health.current <= 0) continue;
      candidates.push({ entity: zombieEntity, x: zombieTransform.x, y: zombieTransform.y });
    }

    // Read the shooter's damage buff at hit time rather than baking it into
    // weapon.damage — client prediction and the server must derive the same
    // number from the same inputs (base damage + the buff's live timer).
    const damage = composeOutgoingDamage(entity, weapon.damage);

    for (const target of selectMeleeTargets(
      transform.x, transform.y, input.mouseAngle,
      weapon.meleeRange, weapon.meleeArc, candidates,
    )) {
      const health = HealthStore.get(target.entity);
      if (!health) continue;
      applyDamage(health, damage);
      this.eventBus?.emit('projectile:hit', {
        damage,
        x: target.x,
        y: target.y,
        ownerEntityId: entity,
        isMelee: true,
      });
    }

    // Emit shot:fired for stats (1 swing = 1 shot)
    this.eventBus?.emit('shot:fired', {
      pellets: 1,
      x: transform.x,
      y: transform.y,
      angle: input.mouseAngle,
      weaponType: weapon.weaponType,
      ownerEntityId: entity,
    });

    weapon.fireCooldownTimer = weapon.fireCooldownMs;
  }

  /** Handle ranged weapon: ammo, reload, projectile spawning. */
  private updateRanged(
    _world: World,
    entity: EntityId,
    transform: { x: number; y: number; rotation: number },
    weapon: Weapon,
    input: ServerInputState,
    dt: number,
  ): void {
    // Handle reload
    if (weapon.reloadTimer > 0) {
      weapon.reloadTimer = Math.max(0, weapon.reloadTimer - dt);
      if (weapon.reloadTimer === 0) {
        // Fill magazine from reserve ammo
        const needed = weapon.magazineSize - weapon.ammoInMag;
        const loaded = Math.min(needed, weapon.reserveAmmo);
        weapon.ammoInMag += loaded;
        weapon.reserveAmmo -= loaded;
      }
      return; // Cannot fire while reloading
    }

    // Manual reload (from action) — only if reserve has ammo
    if (input.wantsReload && weapon.ammoInMag < weapon.magazineSize && weapon.reserveAmmo > 0) {
      weapon.reloadTimer = weapon.reloadTimeMs;
      this.eventBus?.emit('weapon:reloadStart', { reloadTimeMs: weapon.reloadTimeMs });
      return;
    }

    // Determine if we should fire
    const wantsFire = weapon.automatic
      ? input.mouseDown
      : input.mouseJustDown;

    if (!wantsFire) return;

    // Auto-reload when trying to fire with empty mag (only if reserve has ammo)
    if (weapon.ammoInMag <= 0) {
      if (weapon.reserveAmmo > 0) {
        weapon.reloadTimer = weapon.reloadTimeMs;
        this.eventBus?.emit('weapon:reloadStart', { reloadTimeMs: weapon.reloadTimeMs });
      }
      return;
    }

    // Fire rate limiting
    if (weapon.fireCooldownTimer > 0) return;

    // Use mouse angle directly (server already has world-space angle)
    const baseAngle = input.mouseAngle;

    // Deployable weapons: place/throw a trap instead of firing projectiles
    if (weapon.isDeployable) {
      this.spawnDeployable(_world, entity, transform, weapon, baseAngle);
    } else {
      // Read the shooter's damage buff once at fire time and bake it into the
      // projectile — never mutate weapon.damage itself. Read-time composition
      // keeps client prediction and the server's authoritative damage in sync.
      const damage = composeOutgoingDamage(entity, weapon.damage);

      // Spawn projectiles (multiple for shotgun pellets)
      for (let i = 0; i < weapon.pellets; i++) {
        let angle = baseAngle;
        if (weapon.spread > 0) {
          const spreadRad = weapon.spread * DEG_TO_RAD;
          angle += (gameRandom() - 0.5) * spreadRad;
        }

        this.projectileManager.spawn({
          x: transform.x,
          y: transform.y,
          angle,
          speed: weapon.projectileSpeed,
          damage,
          range: weapon.range,
          ownerId: entity,
          weaponType: weapon.weaponType,
          isPiercing: weapon.isPiercing,
          isExplosive: weapon.isExplosive,
          explosionRadius: weapon.explosionRadius,
          explosionDamage: weapon.explosionDamage,
        });
      }
    }

    // Notify stats tracker + effects
    this.eventBus?.emit('shot:fired', {
      pellets: weapon.pellets,
      x: transform.x,
      y: transform.y,
      angle: baseAngle,
      weaponType: weapon.weaponType,
      ownerEntityId: entity,
    });

    // Consume ammo and start fire cooldown
    weapon.ammoInMag--;
    weapon.fireCooldownTimer = weapon.fireCooldownMs;
  }

  /** Spawn a deployable trap entity (mine, banana, firecracker). */
  private spawnDeployable(
    world: World,
    ownerEntity: EntityId,
    transform: { x: number; y: number },
    weapon: Weapon,
    angle: number,
  ): void {
    const cfg = this.weaponsConfig?.[weapon.weaponType];
    const isThrown = weapon.projectileSpeed > 0 && weapon.range > 0;

    const deployEntity = world.createEntity();
    world.addComponent(deployEntity, TransformStore, {
      x: transform.x,
      y: transform.y,
      rotation: angle,
    });
    world.addComponent(deployEntity, DeployableStore, {
      deployableType: weapon.deployableType,
      trigger: cfg?.deployTrigger === 'timer' ? 'timer' : 'proximity',
      radius: cfg?.deployRadius ?? 48,
      duration: cfg?.deployDuration ?? 0,
      damage: cfg?.deployDamage ?? 0,
      ownerId: ownerEntity,
      fuseTimer: cfg?.deployTrigger === 'timer' ? (cfg.deployDuration ?? 5000) : 0,
      inFlight: isThrown,
      vx: isThrown ? Math.cos(angle) * weapon.projectileSpeed : 0,
      vy: isThrown ? Math.sin(angle) * weapon.projectileSpeed : 0,
      distanceTraveled: 0,
      maxRange: weapon.range,
      aliveTimer: 0,
    });
  }
}
