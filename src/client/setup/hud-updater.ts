import { BossStateStore } from '@shared/game/components/boss-state';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { HealthStore } from '@shared/game/components/health';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { ZombieTagStore } from '@shared/game/components/zombie-tag';
import type { World } from '@shared/game/ecs/World';
import { REVIVE_RANGE } from '@shared/game/systems/revive-system';
import type { WaveSystem } from '@shared/game/systems/wave-system';

import { t } from '../i18n/translator';
import type { HudOverlay } from '../ui/hud/hud-overlay';
import type { ShopManager } from '../ui/shop/shop-manager';

import type { SessionStats } from './create-systems';
import type { UIBundle } from './create-ui';

interface HudUpdaterDeps {
  world: World;
  playerId: number;
  waveSystem: WaveSystem;
  hud: HudOverlay;
  shop: ShopManager;
  uiBundle: UIBundle;
  sessionStats: SessionStats;
}

/** Create the per-frame HUD update function. */
export function createHudUpdater(deps: HudUpdaterDeps): (deltaMS: number) => void {
  const { world, playerId, waveSystem, hud, shop, uiBundle, sessionStats } = deps;

  return function updateHud(deltaMS: number): void {
    const health = world.getComponent(playerId, HealthStore);
    const weapon = world.getComponent(playerId, WeaponStore);
    const currency = world.getComponent(playerId, CurrencyStore);
    const upgrades = world.getComponent(playerId, UpgradeStore);
    const localInfo = world.getComponent(playerId, PlayerInfoStore);
    const grenadeInv = world.getComponent(playerId, GrenadeInventoryStore);
    const weaponType = weapon?.weaponType ?? '';

    // Collect remote player data for multi-player HUD mini bars
    const remotePlayers: {
      nickname: string;
      colorIndex: number;
      currentHp: number;
      maxHp: number;
      isDowned: boolean;
    }[] = [];
    for (const [entity] of world.query(PlayerTagStore)) {
      if (entity === playerId) continue;
      const rInfo = PlayerInfoStore.get(entity);
      const rHealth = HealthStore.get(entity);
      if (!rInfo || !rHealth) continue;
      remotePlayers.push({
        nickname: rInfo.nickname,
        colorIndex: rInfo.colorIndex,
        currentHp: rHealth.current,
        maxHp: rHealth.max,
        isDowned: rInfo.isDowned,
      });
    }

    const isLocalDowned = localInfo?.isDowned ?? false;
    const showRevivePrompt = !isLocalDowned
      && hasDownedPlayerNearby(world, playerId);

    // Use server wave info when in multiplayer (local WaveSystem is disabled)
    const waveInfo = uiBundle.stateSync?.lastWaveInfo;
    const hudWaveNumber = waveInfo?.waveNumber ?? waveSystem.waveNumber;
    const hudZombiesRemaining = waveInfo?.zombiesRemaining ?? waveSystem.zombiesRemaining;
    const hudZombiesTotal = waveInfo?.zombiesTotal ?? waveSystem.zombiesTotal;
    const hudKillCount = waveInfo
      ? (waveInfo.zombiesTotal - waveInfo.zombiesRemaining)
      : waveSystem.zombiesKilled;

    const hudWaveState = waveInfo?.waveState ?? waveSystem.state;
    const hudPrepTimerMs = waveInfo ? waveInfo.prepTimeLeft * 1000 : waveSystem.timer;

    // Find active boss for HUD HP bar
    let bossName: string | undefined;
    let bossHp: number | undefined;
    let bossMaxHp: number | undefined;
    let bossEnraged: boolean | undefined;
    for (const [entity, zombie] of world.query(ZombieTagStore)) {
      if (!zombie.isBoss) continue;
      const bossHealth = HealthStore.get(entity);
      if (bossHealth && bossHealth.current > 0) {
        bossName = t(`boss.${zombie.zombieType}.name`);
        bossHp = bossHealth.current;
        bossMaxHp = bossHealth.max;
        // SP: BossStateStore; MP: snapshot descriptor (store is never filled there)
        bossEnraged = BossStateStore.get(entity)?.enraged
          ?? uiBundle.stateSync?.getBossVisuals().get(entity)?.enraged
          ?? false;
      }
      break; // Only one boss at a time
    }

    // Campaign objective status for HUD display
    const campaignObjective = uiBundle.campaignState.isActive
      ? uiBundle.campaignState.getObjectiveStatus()
      : null;

    hud.update({
      currentHp: health?.current ?? 0,
      maxHp: health?.max ?? 100,
      shield: health?.shield ?? 0,
      shieldMax: health?.shieldMax ?? 0,
      ammoInMag: weapon?.ammoInMag ?? 0,
      reserveAmmo: weapon?.reserveAmmo ?? 0,
      magazineSize: weapon?.magazineSize ?? 0,
      weaponName: weaponType ? (t(`shop.weapon.${weaponType}`) || weaponType) : '',
      weaponType,
      reloadTimer: weapon?.reloadTimer ?? 0,
      reloadTimeMs: weapon?.reloadTimeMs ?? 0,
      waveNumber: hudWaveNumber,
      zombiesRemaining: hudZombiesRemaining,
      zombiesTotal: hudZombiesTotal,
      currency: currency?.amount ?? 0,
      grenadeCount: grenadeInv?.count ?? 0,
      killCount: hudKillCount,
      shotsFired: sessionStats.shotsFired,
      shotsHit: sessionStats.shotsHit,
      damageDealt: sessionStats.damageDealt,
      gameStartTime: sessionStats.gameStartTime,
      upgradeLevels: weaponType && upgrades ? upgrades.levels[weaponType] : undefined,
      remotePlayers,
      isDowned: isLocalDowned,
      showRevivePrompt,
      waveState: hudWaveState,
      prepTimerMs: hudPrepTimerMs,
      seedCode: uiBundle.mapSeed,
      bossName,
      bossHp,
      bossMaxHp,
      bossEnraged,
      deltaMs: deltaMS,
      campaignObjective,
    });

    // Update shop prep timer while visible
    if (shop.isVisible) {
      shop.updatePrepTimer(waveSystem.timer / 1000);
    }

    // Update ping display (only relevant in multiplayer)
    hud.updatePing(uiBundle.connection.ping, deltaMS);
  };
}

/** Returns true if any downed player is within revive range of the given entity. */
function hasDownedPlayerNearby(world: World, entityId: number): boolean {
  const myTransform = TransformStore.get(entityId);
  if (!myTransform) return false;

  for (const [entity] of world.query(PlayerTagStore)) {
    if (entity === entityId) continue;
    const info = PlayerInfoStore.get(entity);
    if (!info?.isDowned) continue;
    const dTransform = TransformStore.get(entity);
    if (!dTransform) continue;
    const dx = myTransform.x - dTransform.x;
    const dy = myTransform.y - dTransform.y;
    if (Math.sqrt(dx * dx + dy * dy) <= REVIVE_RANGE) return true;
  }
  return false;
}
