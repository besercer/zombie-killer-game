import { BarricadeStore } from '@shared/game/components/barricade';
import { BossStateStore } from '@shared/game/components/boss-state';
import { CharacterClassStore } from '@shared/game/components/character-class';
import { CurrencyStore } from '@shared/game/components/currency';
import { DeployableStore } from '@shared/game/components/deployable';
import { DoorStore } from '@shared/game/components/door';
import { ExplosiveBarrelStore } from '@shared/game/components/explosive-barrel';
import { GrenadeStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { ItemStore } from '@shared/game/components/item';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { ProjectileStore } from '@shared/game/components/projectile';
import { TransformStore } from '@shared/game/components/transform';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { EntityId } from '@shared/game/ecs/Entity';
import type { World } from '@shared/game/ecs/World';
import { buildBossVisual } from '@shared/game/systems/boss-visual-state';
import { WaveState } from '@shared/game/systems/wave-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';
import type {
  BarricadeState,
  DeployableState,
  DoorState,
  ExplosiveBarrelState,
  GameStateSnapshot,
  GrenadeState,
  ItemState,
  PlayerState,
  ProjectileState,
  SnapshotEffect,
  WaveInfo,
  ZombieState,
} from '@shared/network/protocol';

import type { ServerInputState } from './server-input-handler';

interface PlayerEntry {
  playerId: string;
  nickname: string;
  entityId: EntityId;
}

/** Build a full GameStateSnapshot of the current world state. */
export function buildSnapshot(
  tick: number,
  players: ReadonlyMap<string, PlayerEntry>,
  inputStates: ReadonlyMap<EntityId, ServerInputState>,
  waveSystem: WaveSystem,
  world: World,
  /**
   * One-off presentation effects since the last broadcast. Copied, not aliased:
   * the collector reuses its array, and an idle tick omits the key entirely so
   * nothing is paid for when nothing happened.
   */
  effects: readonly SnapshotEffect[] = [],
): GameStateSnapshot {
  const lastProcessedInput: Record<string, number> = {};
  for (const [playerId, entry] of players) {
    const input = inputStates.get(entry.entityId);
    lastProcessedInput[playerId] = input?.lastSeq ?? 0;
  }

  return {
    tick,
    lastProcessedInput,
    gameState: getGameState(waveSystem),
    wave: getWaveInfo(waveSystem),
    players: getPlayerStates(players),
    zombies: getZombieStates(world),
    projectiles: getProjectileStates(world),
    barricades: getBarricadeStates(world),
    grenades: getGrenadeStates(world),
    items: getItemStates(world),
    explosiveBarrels: getExplosiveBarrelStates(world),
    deployables: getDeployableStates(world),
    doors: getDoorStates(world),
    ...(effects.length > 0 ? { effects: effects.map((e) => ({ ...e })) } : {}),
  };
}

function getGameState(waveSystem: WaveSystem): 'MAIN_MENU' | 'IN_GAME' | 'PAUSED' | 'GAME_OVER' {
  if (waveSystem.state === WaveState.GAME_OVER) {
    return 'GAME_OVER';
  }
  return 'IN_GAME';
}

function getWaveInfo(waveSystem: WaveSystem): WaveInfo {
  return {
    waveNumber: waveSystem.waveNumber,
    waveState: waveSystem.state,
    zombiesRemaining: waveSystem.zombiesRemaining,
    zombiesTotal: waveSystem.zombiesTotal,
    prepTimeLeft: waveSystem.state === WaveState.PREP
      ? waveSystem.timer
      : 0,
    isBossWave: waveSystem.currentWaveIsBoss,
    bossType: waveSystem.bossType,
    modifier: waveSystem.currentModifier,
    hordePhase: waveSystem.hordePhase,
  };
}

function getPlayerStates(players: ReadonlyMap<string, PlayerEntry>): PlayerState[] {
  const states: PlayerState[] = [];

  for (const [playerId, entry] of players) {
    const transform = TransformStore.get(entry.entityId);
    const health = HealthStore.get(entry.entityId);
    const weapon = WeaponStore.get(entry.entityId);
    const playerTag = PlayerTagStore.get(entry.entityId);
    const currency = CurrencyStore.get(entry.entityId);
    const info = PlayerInfoStore.get(entry.entityId);

    if (!transform || !health || !playerTag) continue;

    states.push({
      entityId: entry.entityId,
      playerId,
      nickname: entry.nickname,
      colorIndex: info?.colorIndex ?? 0,
      classId: CharacterClassStore.get(entry.entityId)?.classId ?? 'soldier',
      x: transform.x,
      y: transform.y,
      rotation: transform.rotation,
      hp: health.current,
      maxHp: health.max,
      shield: health.shield ?? 0,
      shieldMax: health.shieldMax ?? 0,
      speed: playerTag.speed,
      currency: currency?.amount ?? 0,
      activeWeapon: weapon?.weaponType ?? 'pistol',
      ammoInMag: weapon?.ammoInMag ?? 0,
      reserveAmmo: weapon?.reserveAmmo ?? 0,
      magazineSize: weapon?.magazineSize ?? 0,
      isReloading: weapon ? weapon.reloadTimer > 0 : false,
      isDowned: info?.isDowned ?? health.current <= 0,
    });
  }

  return states;
}

function getZombieStates(world: World): ZombieState[] {
  const states: ZombieState[] = [];

  for (const [entity, transform, zombie] of world.query(TransformStore, ZombieTagStore)) {
    const health = HealthStore.get(entity);
    if (!health) continue;

    const state: ZombieState = {
      entityId: entity,
      zombieType: zombie.zombieType,
      x: transform.x,
      y: transform.y,
      hp: health.current,
      maxHp: health.max,
    };

    // Bosses carry their visual descriptor so MP clients can render
    // telegraphs/hazards and synthesize boss:* events from deltas.
    if (zombie.isBoss) {
      const bossState = BossStateStore.get(entity);
      if (bossState) {
        state.boss = buildBossVisual(entity, zombie.zombieType, bossState, transform, zombie.size);
      }
    }

    states.push(state);
  }

  return states;
}

function getProjectileStates(world: World): ProjectileState[] {
  const states: ProjectileState[] = [];

  for (const [entity, transform, projectile] of world.query(TransformStore, ProjectileStore)) {
    states.push({
      entityId: entity,
      x: transform.x,
      y: transform.y,
      vx: projectile.vx,
      vy: projectile.vy,
      weaponType: projectile.weaponType,
      hitsPlayers: projectile.hitsPlayers || undefined,
    });
  }

  return states;
}

function getBarricadeStates(world: World): BarricadeState[] {
  const states: BarricadeState[] = [];

  for (const [entity, barricade] of world.query(BarricadeStore)) {
    states.push({
      entityId: entity,
      tileX: barricade.tileX,
      tileY: barricade.tileY,
      hp: barricade.currentHp,
      maxHp: barricade.maxHp,
    });
  }

  return states;
}

function getGrenadeStates(world: World): GrenadeState[] {
  const states: GrenadeState[] = [];

  for (const [entity, transform, grenade] of world.query(TransformStore, GrenadeStore)) {
    states.push({
      entityId: entity,
      x: transform.x,
      y: transform.y,
      vx: grenade.vx,
      vy: grenade.vy,
      landed: grenade.landed,
    });
  }

  return states;
}

function getItemStates(world: World): ItemState[] {
  const states: ItemState[] = [];

  for (const [entity, transform, item] of world.query(TransformStore, ItemStore)) {
    states.push({
      entityId: entity,
      x: transform.x,
      y: transform.y,
      itemType: item.itemType,
      ttl: item.ttl,
    });
  }

  return states;
}

function getExplosiveBarrelStates(world: World): ExplosiveBarrelState[] {
  const states: ExplosiveBarrelState[] = [];

  for (const [entity, transform] of world.query(TransformStore, ExplosiveBarrelStore)) {
    const health = HealthStore.get(entity);
    if (!health || health.current <= 0) continue;

    states.push({
      entityId: entity,
      x: transform.x,
      y: transform.y,
      hp: health.current,
      maxHp: health.max,
    });
  }

  return states;
}

function getDeployableStates(world: World): DeployableState[] {
  const states: DeployableState[] = [];

  for (const [entity, transform, deployable] of world.query(TransformStore, DeployableStore)) {
    states.push({
      entityId: entity,
      x: transform.x,
      y: transform.y,
      deployableType: deployable.deployableType,
      inFlight: deployable.inFlight,
    });
  }

  return states;
}

function getDoorStates(world: World): DoorState[] {
  const states: DoorState[] = [];

  for (const [entity, door] of world.query(DoorStore)) {
    states.push({
      entityId: entity,
      tileX: door.tileX,
      tileY: door.tileY,
      hp: door.currentHp,
      maxHp: door.maxHp,
      isOpen: door.isOpen,
    });
  }

  return states;
}
