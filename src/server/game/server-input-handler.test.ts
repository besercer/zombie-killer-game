import type { EntityId } from '@shared/game/ecs/Entity';
import type { InputMessage } from '@shared/network/protocol';
import { describe, expect, it } from 'vitest';

import { createEmptyInput, processInputQueues } from './server-input-handler';
import type { ServerInputState } from './server-input-handler';

/** Helper: create a minimal InputMessage. */
function createInput(overrides: Partial<InputMessage> = {}): InputMessage {
  return {
    seq: 1,
    keys: [],
    mouseAngle: 0,
    mouseDown: false,
    actions: [],
    ...overrides,
  };
}

describe('createEmptyInput', () => {
  it('returns default state with all fields zeroed', () => {
    const state = createEmptyInput();

    expect(state.keys).toEqual([]);
    expect(state.mouseAngle).toBe(0);
    expect(state.mouseDown).toBe(false);
    expect(state.mouseJustDown).toBe(false);
    expect(state.wantsReload).toBe(false);
    expect(state.wantsInteract).toBe(false);
    expect(state.grenadeAngle).toBeNull();
    expect(state.weaponSlot).toBeNull();
    expect(state.lastSeq).toBe(0);
  });

  it('returns a new object each call', () => {
    const a = createEmptyInput();
    const b = createEmptyInput();
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });
});

describe('processInputQueues', () => {
  // Helpers to build the Maps the function expects
  function setup(playerCount = 1) {
    const inputQueues = new Map<string, InputMessage[]>();
    const players = new Map<string, { entityId: EntityId }>();
    const inputStates = new Map<EntityId, ServerInputState>();
    const prevMouseDown = new Map<EntityId, boolean>();

    for (let i = 0; i < playerCount; i++) {
      const playerId = `p${String(i)}`;
      const entityId: EntityId = 100 + i;
      inputQueues.set(playerId, []);
      players.set(playerId, { entityId });
      inputStates.set(entityId, createEmptyInput());
      prevMouseDown.set(entityId, false);
    }

    return { inputQueues, players, inputStates, prevMouseDown };
  }

  it('resets transient state each tick even with empty queue', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const state = inputStates.get(100 as EntityId);

    // Set transient fields to non-default values
    expect(state).toBeDefined();
    if (state) {
      state.wantsReload = true;
      state.wantsInteract = true;
      state.grenadeAngle = 1.5;
      state.weaponSlot = 2;
      state.mouseJustDown = true;

      processInputQueues(inputQueues, players, inputStates, prevMouseDown);

      expect(state.wantsReload).toBe(false);
      expect(state.wantsInteract).toBe(false);
      expect(state.grenadeAngle).toBeNull();
      expect(state.weaponSlot).toBeNull();
      expect(state.mouseJustDown).toBe(false);
    }
  });

  it('applies movement keys from input message', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ keys: ['w', 'a'], seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.keys).toEqual(['w', 'a']);
    expect(state?.lastSeq).toBe(1);
  });

  it('applies mouse angle from input message', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ mouseAngle: Math.PI / 2, seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.mouseAngle).toBeCloseTo(Math.PI / 2);
  });

  it('uses latest values when multiple messages queued', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ keys: ['w'], mouseAngle: 0.5, seq: 1 }));
    queue?.push(createInput({ keys: ['a'], mouseAngle: 1.5, seq: 2 }));
    queue?.push(createInput({ keys: ['d'], mouseAngle: 2.5, seq: 3 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    // Last message wins for continuous state
    expect(state?.keys).toEqual(['d']);
    expect(state?.mouseAngle).toBeCloseTo(2.5);
    expect(state?.lastSeq).toBe(3);
  });

  it('clears the queue after processing', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ seq: 1 }));
    queue?.push(createInput({ seq: 2 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    expect(queue).toHaveLength(0);
  });

  // ── mouseJustDown edge detection ──

  it('detects mouseJustDown when mouse transitions from up to down', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    prevMouseDown.set(100 as EntityId, false);
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ mouseDown: true, seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.mouseDown).toBe(true);
    expect(state?.mouseJustDown).toBe(true);
  });

  it('does not set mouseJustDown when mouse was already down', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    prevMouseDown.set(100 as EntityId, true);
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ mouseDown: true, seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.mouseDown).toBe(true);
    expect(state?.mouseJustDown).toBe(false);
  });

  it('does not set mouseJustDown when mouse is not down', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    prevMouseDown.set(100 as EntityId, false);
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ mouseDown: false, seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.mouseJustDown).toBe(false);
  });

  it('updates prevMouseDown after processing', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    prevMouseDown.set(100 as EntityId, false);
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({ mouseDown: true, seq: 1 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    expect(prevMouseDown.get(100 as EntityId)).toBe(true);
  });

  // ── Action processing ──

  it('processes reload action', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'reload' }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.wantsReload).toBe(true);
  });

  it('processes interact action', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'interact' }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.wantsInteract).toBe(true);
  });

  it('processes grenade action with angle', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'grenade', angle: 1.23 }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.grenadeAngle).toBeCloseTo(1.23);
  });

  it('processes weaponSwitch action with slot', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'weaponSwitch', slot: 3 }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.weaponSlot).toBe(3);
  });

  it('stores shopPurchase action in shopPurchases array', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'shotgun' }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.shopPurchases).toEqual([{ category: 'weapon', itemId: 'shotgun' }]);
    // Other transient state unaffected
    expect(state?.wantsReload).toBe(false);
    expect(state?.wantsInteract).toBe(false);
    expect(state?.grenadeAngle).toBeNull();
    expect(state?.weaponSlot).toBeNull();
  });

  it('stores shopUpgrade action in shopUpgrades array', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'shopUpgrade', weaponType: 'pistol', stat: 'damage' }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.shopUpgrades).toEqual([{ weaponType: 'pistol', stat: 'damage' }]);
  });

  it('accumulates multiple shop actions from multiple messages in one tick', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'mg' }],
    }));
    queue?.push(createInput({
      seq: 2,
      actions: [{ type: 'shopPurchase', category: 'ammo', itemId: '' }],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.shopPurchases).toEqual([
      { category: 'weapon', itemId: 'mg' },
      { category: 'ammo', itemId: '' },
    ]);
  });

  it('resets shopPurchases and shopUpgrades each tick', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [{ type: 'shopPurchase', category: 'weapon', itemId: 'shotgun' }],
    }));

    // Tick 1: fills shop arrays
    processInputQueues(inputQueues, players, inputStates, prevMouseDown);
    const state = inputStates.get(100 as EntityId);
    expect(state?.shopPurchases).toHaveLength(1);

    // Tick 2: empty queue — arrays must be cleared
    processInputQueues(inputQueues, players, inputStates, prevMouseDown);
    expect(state?.shopPurchases).toHaveLength(0);
    expect(state?.shopUpgrades).toHaveLength(0);
  });

  it('processes multiple actions from a single message', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup();
    const queue = inputQueues.get('p0');
    expect(queue).toBeDefined();
    queue?.push(createInput({
      seq: 1,
      actions: [
        { type: 'reload' },
        { type: 'interact' },
        { type: 'grenade', angle: 0.5 },
        { type: 'weaponSwitch', slot: 2 },
      ],
    }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state = inputStates.get(100 as EntityId);
    expect(state?.wantsReload).toBe(true);
    expect(state?.wantsInteract).toBe(true);
    expect(state?.grenadeAngle).toBeCloseTo(0.5);
    expect(state?.weaponSlot).toBe(2);
  });

  // ── Edge cases ──

  it('skips players without a matching entry in players map', () => {
    const inputQueues = new Map<string, InputMessage[]>();
    const players = new Map<string, { entityId: EntityId }>();
    const inputStates = new Map<EntityId, ServerInputState>();
    const prevMouseDown = new Map<EntityId, boolean>();

    // Queue has a message but no player entry
    inputQueues.set('ghost', [createInput({ seq: 1 })]);

    // Should not throw
    processInputQueues(inputQueues, players, inputStates, prevMouseDown);
  });

  it('skips players without input state', () => {
    const inputQueues = new Map<string, InputMessage[]>();
    const players = new Map<string, { entityId: EntityId }>();
    const inputStates = new Map<EntityId, ServerInputState>();
    const prevMouseDown = new Map<EntityId, boolean>();

    inputQueues.set('p0', [createInput({ seq: 1 })]);
    players.set('p0', { entityId: 100 as EntityId });
    // No inputState for entity 100

    // Should not throw
    processInputQueues(inputQueues, players, inputStates, prevMouseDown);
  });

  it('handles multiple players independently', () => {
    const { inputQueues, players, inputStates, prevMouseDown } = setup(2);

    const queue0 = inputQueues.get('p0');
    const queue1 = inputQueues.get('p1');
    expect(queue0).toBeDefined();
    expect(queue1).toBeDefined();
    queue0?.push(createInput({ keys: ['w'], seq: 1 }));
    queue1?.push(createInput({ keys: ['s'], seq: 5 }));

    processInputQueues(inputQueues, players, inputStates, prevMouseDown);

    const state0 = inputStates.get(100 as EntityId);
    const state1 = inputStates.get(101 as EntityId);
    expect(state0?.keys).toEqual(['w']);
    expect(state0?.lastSeq).toBe(1);
    expect(state1?.keys).toEqual(['s']);
    expect(state1?.lastSeq).toBe(5);
  });
});
