import { charactersConfig, gameConfig, getSavedClass, shopConfig, weaponsConfig, type DifficultyPreset } from '@shared/config';
import { CurrencyStore } from '@shared/game/components/currency';
import { GrenadeInventoryStore } from '@shared/game/components/grenade';
import { PlayerInfoStore } from '@shared/game/components/player-info';
import { UpgradeStore } from '@shared/game/components/upgrade';
import { WeaponStore } from '@shared/game/components/weapon';
import { WeaponInventoryStore } from '@shared/game/components/weapon-inventory';
import type { World } from '@shared/game/ecs/World';
import { createPlayer } from '@shared/game/entities/player';
import { createWeaponData } from '@shared/game/entities/weapon-factory';
import { applyCharacterPassives } from '@shared/game/systems/character-passive-applicator';

/** Create the player entity with starting weapon, currency, and grenades. */
export function createPlayerEntity(world: World, spawnX: number, spawnY: number, difficulty?: DifficultyPreset): number {
  const { player } = gameConfig;

  const playerId = createPlayer(world, spawnX, spawnY, {
    speed: player.speed,
    maxHp: player.maxHp,
    iFrameDuration: player.iFrameDuration,
    damageFlashDuration: player.damageFlashDuration,
  });

  // Slot 0: knife (melee backup), Slot 1: pistol with limited ammo (active)
  const ammoMul = difficulty?.ammoMultiplier ?? 1;
  const knifeCfg = weaponsConfig['knife'];
  const knife = knifeCfg ? createWeaponData('knife', knifeCfg, ammoMul) : null;

  const pistolCfg = weaponsConfig['pistol'];
  const pistol = pistolCfg ? createWeaponData('pistol', pistolCfg, ammoMul) : null;
  // Limit starting ammo: scale base 18 reserve by difficulty ammo multiplier
  if (pistol) {
    pistol.reserveAmmo = Math.round(18 * ammoMul);
  }

  const activeWeapon = pistol ?? knife;
  const activeSlot = pistol ? 1 : 0;
  const inventory: (typeof knife)[] = [knife, pistol, null, null];

  if (activeWeapon) {
    world.addComponent(playerId, WeaponStore, { ...activeWeapon });
  }
  world.addComponent(playerId, WeaponInventoryStore, { slots: inventory, activeSlot });
  world.addComponent(playerId, CurrencyStore, { amount: difficulty?.startingCurrency ?? shopConfig.startingCurrency });
  world.addComponent(playerId, UpgradeStore, { levels: {} });
  world.addComponent(playerId, GrenadeInventoryStore, {
    count: gameConfig.grenade.startCount,
    cooldownTimer: 0,
    cooldownMs: gameConfig.grenade.cooldown * 1000,
  });

  // Player info (used by renderer for color/nickname)
  const savedColor = parseInt(localStorage.getItem('zk-playerColor') ?? '0', 10);
  const nickname = localStorage.getItem('zk-nickname') ?? '';
  world.addComponent(playerId, PlayerInfoStore, {
    playerId: 'local',
    nickname,
    colorIndex: isNaN(savedColor) ? 0 : savedColor,
    isDowned: false,
    downTimer: 0,
    reviveProgress: 0,
  });

  // Apply character class passives (movementSpeed, reloadSpeed, etc.)
  const classId = getSavedClass();
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const charClass = charactersConfig[classId]!;
  // Override startGrenades if class has more than default
  const startGrenades = charClass.passives.startGrenades;
  if (startGrenades !== undefined) {
    const inv = world.getComponent(playerId, GrenadeInventoryStore);
    if (inv) inv.count = Math.min(startGrenades, gameConfig.grenade.maxCount);
  }
  applyCharacterPassives(playerId, classId, charClass.passives, world);

  return playerId;
}
