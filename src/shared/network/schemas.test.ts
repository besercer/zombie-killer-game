import { describe, expect, it } from 'vitest';

import {
  inputMessageSchema,
  lobbyCreateSchema,
  lobbyJoinSchema,
  nicknameSchema,
  playerActionSchema,
} from './schemas';

describe('nicknameSchema', () => {
  it('accepts valid nicknames', () => {
    expect(nicknameSchema.safeParse('Bob').success).toBe(true);
    expect(nicknameSchema.safeParse('Player_123').success).toBe(true);
    expect(nicknameSchema.safeParse('Müller').success).toBe(true);
    expect(nicknameSchema.safeParse('ÄÖÜäöüß').success).toBe(true);
  });

  it('rejects too short nicknames', () => {
    expect(nicknameSchema.safeParse('AB').success).toBe(false);
    expect(nicknameSchema.safeParse('').success).toBe(false);
  });

  it('rejects too long nicknames', () => {
    expect(nicknameSchema.safeParse('A'.repeat(17)).success).toBe(false);
  });

  it('rejects invalid characters', () => {
    expect(nicknameSchema.safeParse('Bob!').success).toBe(false);
    expect(nicknameSchema.safeParse('Bob Smith').success).toBe(false);
    expect(nicknameSchema.safeParse('<script>').success).toBe(false);
  });
});

describe('playerActionSchema', () => {
  it('validates reload action', () => {
    expect(playerActionSchema.safeParse({ type: 'reload' }).success).toBe(true);
  });

  it('validates grenade action', () => {
    expect(playerActionSchema.safeParse({ type: 'grenade', angle: 1.5 }).success).toBe(true);
  });

  it('validates interact action', () => {
    expect(playerActionSchema.safeParse({ type: 'interact' }).success).toBe(true);
  });

  it('validates weaponSwitch action', () => {
    expect(playerActionSchema.safeParse({ type: 'weaponSwitch', slot: 0 }).success).toBe(true);
    expect(playerActionSchema.safeParse({ type: 'weaponSwitch', slot: 3 }).success).toBe(true);
  });

  it('rejects weaponSwitch with invalid slot', () => {
    expect(playerActionSchema.safeParse({ type: 'weaponSwitch', slot: -1 }).success).toBe(false);
    expect(playerActionSchema.safeParse({ type: 'weaponSwitch', slot: 4 }).success).toBe(false);
  });

  it('validates shopPurchase action', () => {
    const result = playerActionSchema.safeParse({
      type: 'shopPurchase',
      category: 'weapons',
      itemId: 'shotgun',
    });
    expect(result.success).toBe(true);
  });

  it('validates shopUpgrade action', () => {
    const result = playerActionSchema.safeParse({
      type: 'shopUpgrade',
      weaponType: 'pistol',
      stat: 'damage',
    });
    expect(result.success).toBe(true);
  });

  it('validates ready action', () => {
    expect(playerActionSchema.safeParse({ type: 'ready' }).success).toBe(true);
  });

  it('accepts shopPurchase with empty itemId (non-weapon supplies)', () => {
    const result = playerActionSchema.safeParse({
      type: 'shopPurchase',
      category: 'ammo',
      itemId: '',
    });
    expect(result.success).toBe(true);
  });

  it('rejects shopPurchase with empty category', () => {
    const result = playerActionSchema.safeParse({
      type: 'shopPurchase',
      category: '',
      itemId: 'pistol',
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown action type', () => {
    expect(playerActionSchema.safeParse({ type: 'fly' }).success).toBe(false);
  });
});

describe('inputMessageSchema', () => {
  it('validates a complete input message', () => {
    const result = inputMessageSchema.safeParse({
      seq: 42,
      keys: ['w', 'a'],
      mouseAngle: 1.234,
      mouseDown: true,
      actions: [{ type: 'reload' }],
    });
    expect(result.success).toBe(true);
  });

  it('validates minimal input message (no actions)', () => {
    const result = inputMessageSchema.safeParse({
      seq: 0,
      keys: [],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    });
    expect(result.success).toBe(true);
  });

  it('rejects negative sequence number', () => {
    const result = inputMessageSchema.safeParse({
      seq: -1,
      keys: [],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects too many keys', () => {
    const result = inputMessageSchema.safeParse({
      seq: 0,
      keys: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
      mouseAngle: 0,
      mouseDown: false,
      actions: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects too many actions', () => {
    const actions = Array.from({ length: 9 }, () => ({ type: 'reload' as const }));
    const result = inputMessageSchema.safeParse({
      seq: 0,
      keys: [],
      mouseAngle: 0,
      mouseDown: false,
      actions,
    });
    expect(result.success).toBe(false);
  });

  it('rejects NaN mouseAngle', () => {
    const result = inputMessageSchema.safeParse({
      seq: 0,
      keys: [],
      mouseAngle: NaN,
      mouseDown: false,
      actions: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects Infinity mouseAngle', () => {
    const result = inputMessageSchema.safeParse({
      seq: 0,
      keys: [],
      mouseAngle: Infinity,
      mouseDown: false,
      actions: [],
    });
    expect(result.success).toBe(false);
  });
});

describe('lobbyCreateSchema', () => {
  it('validates create with nickname', () => {
    expect(lobbyCreateSchema.safeParse({ nickname: 'Alice' }).success).toBe(true);
  });

  it('rejects missing nickname', () => {
    expect(lobbyCreateSchema.safeParse({}).success).toBe(false);
  });
});

describe('lobbyJoinSchema', () => {
  it('validates join with nickname and room code', () => {
    const result = lobbyJoinSchema.safeParse({ nickname: 'Bob', roomCode: 'ABC123' });
    expect(result.success).toBe(true);
  });

  it('rejects lowercase room code', () => {
    const result = lobbyJoinSchema.safeParse({ nickname: 'Bob', roomCode: 'abc123' });
    expect(result.success).toBe(false);
  });

  it('rejects wrong length room code', () => {
    expect(lobbyJoinSchema.safeParse({ nickname: 'Bob', roomCode: 'ABC' }).success).toBe(false);
    expect(lobbyJoinSchema.safeParse({ nickname: 'Bob', roomCode: 'ABCDEFGH' }).success).toBe(false);
  });
});
