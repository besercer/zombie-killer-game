import type { EntityId } from '@shared/game/ecs/Entity';
import type { InputMessage, PlayerAction } from '@shared/network/protocol';

/**
 * Per-player input state processed from InputMessage.
 * Updated each tick before systems run.
 */
export interface ServerInputState {
  /** Currently held movement keys. */
  keys: string[];
  /** Mouse aim angle in radians. */
  mouseAngle: number;
  /** Whether mouse button is currently held. */
  mouseDown: boolean;
  /** Whether mouse button was just pressed this tick. */
  mouseJustDown: boolean;
  /** Whether player wants to reload this tick. */
  wantsReload: boolean;
  /** Whether player wants to interact (E key) this tick. */
  wantsInteract: boolean;
  /** Grenade throw angle, or null if not throwing. */
  grenadeAngle: number | null;
  /** Weapon slot to switch to, or null. */
  weaponSlot: number | null;
  /** Scroll wheel weapon cycle direction: -1 = prev, +1 = next, 0 = none. */
  weaponScrollDir: number;
  /** Whether player signals ready for next wave. */
  wantsReady: boolean;
  /** Last processed input sequence number. */
  lastSeq: number;
  /** Shop purchase requests queued this tick (processed during PREP phase). */
  shopPurchases: Array<{ category: string; itemId: string }>;
  /** Shop upgrade requests queued this tick (processed during PREP phase). */
  shopUpgrades: Array<{ weaponType: string; stat: string }>;
}

/** Create an empty input state with default values. */
export function createEmptyInput(): ServerInputState {
  return {
    keys: [],
    mouseAngle: 0,
    mouseDown: false,
    mouseJustDown: false,
    wantsReload: false,
    wantsInteract: false,
    grenadeAngle: null,
    weaponSlot: null,
    weaponScrollDir: 0,
    wantsReady: false,
    lastSeq: 0,
    shopPurchases: [],
    shopUpgrades: [],
  };
}

/** Process all queued input messages into per-entity InputState. */
export function processInputQueues(
  inputQueues: Map<string, InputMessage[]>,
  players: ReadonlyMap<string, { entityId: EntityId }>,
  inputStates: Map<EntityId, ServerInputState>,
  prevMouseDown: Map<EntityId, boolean>,
): void {
  for (const [playerId, queue] of inputQueues) {
    const entry = players.get(playerId);
    if (!entry) continue;

    const state = inputStates.get(entry.entityId);
    if (!state) continue;

    // Reset per-tick transient state
    state.wantsReload = false;
    state.wantsInteract = false;
    state.grenadeAngle = null;
    state.weaponSlot = null;
    state.weaponScrollDir = 0;
    state.wantsReady = false;
    state.mouseJustDown = false;
    state.shopPurchases = [];
    state.shopUpgrades = [];

    if (queue.length === 0) continue;

    // Process all queued messages, apply the latest continuous state
    const prevDown = prevMouseDown.get(entry.entityId) ?? false;

    for (const msg of queue) {
      state.keys = msg.keys;
      state.mouseAngle = msg.mouseAngle;
      state.mouseDown = msg.mouseDown;
      state.lastSeq = msg.seq;

      // Process discrete actions
      for (const action of msg.actions) {
        processAction(state, action);
      }
    }

    // Detect mouseJustDown: was not down last tick, is down now
    if (state.mouseDown && !prevDown) {
      state.mouseJustDown = true;
    }

    prevMouseDown.set(entry.entityId, state.mouseDown);

    // Clear queue
    queue.length = 0;
  }
}

/** Process a single PlayerAction into the input state. */
function processAction(state: ServerInputState, action: PlayerAction): void {
  switch (action.type) {
    case 'reload':
      state.wantsReload = true;
      break;
    case 'grenade':
      state.grenadeAngle = action.angle;
      break;
    case 'interact':
      state.wantsInteract = true;
      break;
    case 'weaponSwitch':
      state.weaponSlot = action.slot;
      break;
    case 'weaponScroll':
      state.weaponScrollDir = action.direction > 0 ? 1 : -1;
      break;
    case 'ready':
      state.wantsReady = true;
      break;
    case 'shopPurchase':
      state.shopPurchases.push({ category: action.category, itemId: action.itemId });
      break;
    case 'shopUpgrade':
      state.shopUpgrades.push({ weaponType: action.weaponType, stat: action.stat });
      break;
  }
}
