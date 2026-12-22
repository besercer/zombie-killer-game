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
import { System } from '@shared/game/ecs/System';
import type { World } from '@shared/game/ecs/World';
import type { ProjectileManager } from '@shared/game/entities/projectile';
import type { EventBus } from '@shared/game/events/event-bus';
import { gameRandom } from '@shared/game/rng';
import { applyDamage } from '@shared/game/systems/health-system';

import type { InputManager } from '../../input/input-manager';
import type { Camera } from '../camera';

const LEFT_MOUSE = 0;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Handles shooting mechanics: fire rate limiting, semi/auto fire,
 * magazine tracking, and reload.
 *
 * @see STORY-3.2
 */
export class ShootingSystem extends System {
  readonly priority = 15; // After movement (10), before projectile movement (20)

  constructor(
    private readonly input: InputManager,
    private readonly camera: Camera,
    private readonly projectileManager: ProjectileManager,
    private viewportWidth: number,
    private viewportHeight: number,
    private readonly eventBus?: EventBus,
    private readonly weaponsConfig?: Record<string, WeaponConfig>,
  ) {
    super();
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
  }

  update(world: World, dt: number): void {
    for (const [entity, transform, weapon, , health] of world.query(
      TransformStore,
      WeaponStore,
      PlayerTagStore,
      HealthStore,
    )) {
      // Dead players cannot attack
      if (health.current <= 0) continue;

      // Tick down fire cooldown
      if (weapon.fireCooldownTimer > 0) {
        weapon.fireCooldownTimer = Math.max(0, weapon.fireCooldownTimer - dt);
      }

      if (weapon.isMelee) {
        this.updateMelee(world, entity, transform, weapon);
      } else {
        this.updateRanged(world, entity, transform, weapon, dt);
      }
    }
  }

  /** Handle melee attack: no ammo/reload, instant damage to nearby zombies. */
  private updateMelee(
    world: World,
    entity: number,
    transform: { x: number; y: number; rotation: number },
    weapon: Weapon,
  ): void {
    const wantsFire = this.input.isMouseJustDown(LEFT_MOUSE);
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
      transform.x, transform.y, transform.rotation,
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
        angle: transform.rotation,
      });
    }

    // Emit shot:fired for stats (1 swing = 1 shot)
    this.eventBus?.emit('shot:fired', {
      pellets: 1,
      x: transform.x,
      y: transform.y,
      angle: transform.rotation,
      weaponType: weapon.weaponType,
    });

    weapon.fireCooldownTimer = weapon.fireCooldownMs;
  }

  /** Handle ranged weapon: ammo, reload, projectile spawning. */
  private updateRanged(
    world: World,
    entity: number,
    transform: { x: number; y: number; rotation: number },
    weapon: Weapon,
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

    // Manual reload (R key) — only if magazine not full AND reserve has ammo
    if (
      this.input.isKeyJustDown('r') &&
      weapon.ammoInMag < weapon.magazineSize &&
      weapon.reserveAmmo > 0
    ) {
      weapon.reloadTimer = weapon.reloadTimeMs;
      this.eventBus?.emit('weapon:reloadStart', { reloadTimeMs: weapon.reloadTimeMs });
      return;
    }

    // Determine if we should fire
    const wantsFire = weapon.automatic
      ? this.input.isMouseDown(LEFT_MOUSE)
      : this.input.isMouseJustDown(LEFT_MOUSE);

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

    // Calculate aim angle from player to mouse (world coords)
    const mouseScreen = this.input.mousePosition;
    const worldMouseX =
      mouseScreen.x + this.camera.x - this.viewportWidth / 2;
    const worldMouseY =
      mouseScreen.y + this.camera.y - this.viewportHeight / 2;
    const baseAngle = Math.atan2(
      worldMouseY - transform.y,
      worldMouseX - transform.x,
    );

    // Deployable weapons: place/throw a trap instead of firing projectiles
    if (weapon.isDeployable) {
      this.spawnDeployable(world, entity, transform, weapon, baseAngle);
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
    this.eventBus?.emit('shot:fired', { pellets: weapon.pellets, x: transform.x, y: transform.y, angle: baseAngle, weaponType: weapon.weaponType });

    // Consume ammo and start fire cooldown
    weapon.ammoInMag--;
    weapon.fireCooldownTimer = weapon.fireCooldownMs;
  }

  /** Spawn a deployable trap entity (mine, banana, firecracker). */
  private spawnDeployable(
    world: World,
    ownerEntity: number,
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
