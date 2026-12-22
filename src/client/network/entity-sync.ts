/**
 * Entity sync helpers for StateSync.
 *
 * Each entity type follows the same pattern:
 * 1. Build set of server IDs from snapshot
 * 2. Create local entity if not in map, update existing ones
 * 3. Remove stale entities no longer in snapshot
 */

import { TILE_SIZE } from '@shared/constants';
import { BarricadeStore } from '@shared/game/components/barricade';
import { DeployableStore } from '@shared/game/components/deployable';
import { DoorStore } from '@shared/game/components/door';
import { GrenadeStore } from '@shared/game/components/grenade';
import { ItemStore } from '@shared/game/components/item';
import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import type { EntityId } from '@shared/game/ecs/Entity';
import type { World } from '@shared/game/ecs/World';
import type { EventBus } from '@shared/game/events/event-bus';
import type { NavGrid } from '@shared/game/pathfinding/nav-grid';
import { TileType } from '@shared/map/game-map-data';
import type { TileMap } from '@shared/map/tile-map';
import type {
  BarricadeState,
  DeployableState,
  DoorState,
  GrenadeState,
  ItemState,
  ProjectileState,
} from '@shared/network/protocol';

// ── Projectile Sync ──

export function syncProjectiles(
  world: World,
  entityMap: Map<number, EntityId>,
  projectiles: ProjectileState[],
): void {
  const serverIds = new Set<number>();

  for (const pState of projectiles) {
    serverIds.add(pState.entityId);

    let localId = entityMap.get(pState.entityId);
    if (localId === undefined) {
      localId = createProjectileEntity(world, pState);
      entityMap.set(pState.entityId, localId);
    }

    // Direct position update (no interpolation for fast-moving projectiles)
    const transform = world.getComponent(localId, TransformStore);
    if (transform) {
      transform.x = pState.x;
      transform.y = pState.y;
    }

    const projectile = world.getComponent(localId, ProjectileStore);
    if (projectile) {
      projectile.vx = pState.vx;
      projectile.vy = pState.vy;
    }
  }

  // Remove projectiles no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createProjectileEntity(world: World, state: ProjectileState): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.x,
    y: state.y,
    rotation: Math.atan2(state.vy, state.vx),
  });
  world.addComponent(entity, ProjectileStore, {
    vx: state.vx,
    vy: state.vy,
    damage: 0,
    distanceTraveled: 0,
    maxRange: Infinity,
    ownerId: 0,
    weaponType: state.weaponType,
    hitsPlayers: state.hitsPlayers ?? false,
    isPiercing: false,
    piercedEntities: new Set(),
    isExplosive: false,
    explosionRadius: 0,
    explosionDamage: 0,
  });

  return entity;
}

// ── Grenade Sync ──

export function syncGrenades(
  world: World,
  entityMap: Map<number, EntityId>,
  grenades: GrenadeState[],
): void {
  const serverIds = new Set<number>();

  for (const gState of grenades) {
    serverIds.add(gState.entityId);

    let localId = entityMap.get(gState.entityId);
    if (localId === undefined) {
      localId = createGrenadeEntity(world, gState);
      entityMap.set(gState.entityId, localId);
    }

    // Direct position update
    const transform = world.getComponent(localId, TransformStore);
    if (transform) {
      transform.x = gState.x;
      transform.y = gState.y;
    }

    const grenade = world.getComponent(localId, GrenadeStore);
    if (grenade) {
      grenade.vx = gState.vx;
      grenade.vy = gState.vy;
      grenade.landed = gState.landed;
    }
  }

  // Remove grenades no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createGrenadeEntity(world: World, state: GrenadeState): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.x,
    y: state.y,
    rotation: 0,
  });
  world.addComponent(entity, GrenadeStore, {
    vx: state.vx,
    vy: state.vy,
    distanceTraveled: 0,
    maxRange: Infinity,
    fuseTimer: 0,
    landed: state.landed,
    explosionRadius: 0,
    maxDamage: 0,
    ownerId: 0,
  });

  return entity;
}

// ── Barricade Sync ──

export function syncBarricades(
  world: World,
  entityMap: Map<number, EntityId>,
  barricades: BarricadeState[],
): void {
  const serverIds = new Set<number>();

  for (const bState of barricades) {
    serverIds.add(bState.entityId);

    let localId = entityMap.get(bState.entityId);
    if (localId === undefined) {
      localId = createBarricadeEntity(world, bState);
      entityMap.set(bState.entityId, localId);
    }

    // Update HP from server
    const barricade = world.getComponent(localId, BarricadeStore);
    if (barricade) {
      barricade.currentHp = bState.hp;
      barricade.maxHp = bState.maxHp;
    }
  }

  // Remove barricades no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createBarricadeEntity(world: World, state: BarricadeState): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.tileX * 32, // TILE_SIZE
    y: state.tileY * 32,
    rotation: 0,
  });
  world.addComponent(entity, BarricadeStore, {
    tileX: state.tileX,
    tileY: state.tileY,
    currentHp: state.hp,
    maxHp: state.maxHp,
    destroyed: state.hp <= 0,
  });

  return entity;
}

// ── Item Sync ──

export function syncItems(
  world: World,
  entityMap: Map<number, EntityId>,
  items: ItemState[],
): void {
  const serverIds = new Set<number>();

  for (const iState of items) {
    serverIds.add(iState.entityId);

    let localId = entityMap.get(iState.entityId);
    if (localId === undefined) {
      localId = createItemEntity(world, iState);
      entityMap.set(iState.entityId, localId);
    }

    // Update position and TTL from server
    const transform = world.getComponent(localId, TransformStore);
    if (transform) {
      transform.x = iState.x;
      transform.y = iState.y;
    }
    const item = world.getComponent(localId, ItemStore);
    if (item) {
      item.ttl = iState.ttl;
    }
  }

  // Remove items no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createItemEntity(world: World, state: ItemState): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.x,
    y: state.y,
    rotation: 0,
  });
  world.addComponent(entity, ItemStore, {
    itemType: state.itemType,
    ttl: state.ttl,
  });

  return entity;
}

// ── Deployable Sync ──

export function syncDeployables(
  world: World,
  entityMap: Map<number, EntityId>,
  deployables: DeployableState[],
): void {
  const serverIds = new Set<number>();

  for (const dState of deployables) {
    serverIds.add(dState.entityId);

    let localId = entityMap.get(dState.entityId);
    if (localId === undefined) {
      localId = createDeployableEntity(world, dState);
      entityMap.set(dState.entityId, localId);
    }

    // Direct position update
    const transform = world.getComponent(localId, TransformStore);
    if (transform) {
      transform.x = dState.x;
      transform.y = dState.y;
    }

    const deployable = world.getComponent(localId, DeployableStore);
    if (deployable) {
      deployable.inFlight = dState.inFlight;
    }
  }

  // Remove deployables no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createDeployableEntity(world: World, state: DeployableState): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.x,
    y: state.y,
    rotation: 0,
  });
  world.addComponent(entity, DeployableStore, {
    deployableType: state.deployableType,
    trigger: 'proximity',
    radius: 48,
    duration: 0,
    damage: 0,
    ownerId: 0,
    fuseTimer: 0,
    inFlight: state.inFlight,
    vx: 0,
    vy: 0,
    distanceTraveled: 0,
    maxRange: 0,
    aliveTimer: 0,
  });

  return entity;
}

// ── Door Sync ──

export function syncDoors(
  world: World,
  entityMap: Map<number, EntityId>,
  doors: DoorState[],
  tileMap?: TileMap,
  navGrid?: NavGrid,
  eventBus?: EventBus,
): void {
  const serverIds = new Set<number>();

  for (const dState of doors) {
    serverIds.add(dState.entityId);

    let localId = entityMap.get(dState.entityId);
    if (localId === undefined) {
      localId = createDoorEntity(world, dState, tileMap, navGrid);
      entityMap.set(dState.entityId, localId);
    }

    // Update door state from server
    const door = world.getComponent(localId, DoorStore);
    if (door) {
      const wasOpen = door.isOpen;
      door.currentHp = dState.hp;
      door.maxHp = dState.maxHp;
      door.isOpen = dState.isOpen;

      // Update TileMap + NavGrid when door state changes
      if (wasOpen !== dState.isOpen && tileMap && navGrid) {
        const tileType = dState.isOpen ? TileType.FLOOR : TileType.DOOR;
        tileMap.setTile(dState.tileX, dState.tileY, tileType);
        navGrid.setWalkable(dState.tileX, dState.tileY, dState.isOpen);
        eventBus?.emit('door:stateChanged', {
          entityId: localId,
          tileX: dState.tileX,
          tileY: dState.tileY,
          isOpen: dState.isOpen,
        });
      }
    }
  }

  // Remove doors no longer in snapshot
  for (const [serverEntityId, localEntityId] of entityMap) {
    if (!serverIds.has(serverEntityId)) {
      world.destroyEntity(localEntityId);
      entityMap.delete(serverEntityId);
    }
  }
}

function createDoorEntity(world: World, state: DoorState, tileMap?: TileMap, navGrid?: NavGrid): EntityId {
  const entity = world.createEntity();

  world.addComponent(entity, TransformStore, {
    x: state.tileX * TILE_SIZE + TILE_SIZE / 2,
    y: state.tileY * TILE_SIZE + TILE_SIZE / 2,
    rotation: 0,
  });
  world.addComponent(entity, DoorStore, {
    tileX: state.tileX,
    tileY: state.tileY,
    currentHp: state.hp,
    maxHp: state.maxHp,
    isOpen: state.isOpen,
  });

  // Apply initial tile state
  if (tileMap && navGrid) {
    const tileType = state.isOpen ? TileType.FLOOR : TileType.DOOR;
    tileMap.setTile(state.tileX, state.tileY, tileType);
    navGrid.setWalkable(state.tileX, state.tileY, state.isOpen);
  }

  return entity;
}
