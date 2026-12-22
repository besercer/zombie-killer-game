import { describe, expect, it } from 'vitest';

import { Mulberry32 } from '../mulberry32';

import { createBspNode } from './bsp';
import { createEmptyGrid, isWall } from './grid';
import { assignRoomType, carveRoom, createRooms, getRoom } from './rooms';
import type { BspNode, RoomRect, RoomType } from './types';
import { MIN_ROOM, ROOM_LOOT_BIAS, ROOM_PADDING } from './types';

describe('createRooms', () => {
  it('creates a room in a leaf node', () => {
    const rng = new Mulberry32(42);
    const leaf: BspNode = createBspNode(2, 2, 20, 15);
    const rooms: RoomRect[] = [];

    createRooms(leaf, rng, rooms);

    expect(rooms).toHaveLength(1);
    expect(leaf.room).toBeDefined();
  });

  it('room respects padding from node edges', () => {
    const rng = new Mulberry32(42);
    const leaf: BspNode = createBspNode(5, 5, 20, 15);
    const rooms: RoomRect[] = [];

    createRooms(leaf, rng, rooms);

    const room = rooms[0];
    expect(room).toBeDefined();
    expect(room?.x).toBeGreaterThanOrEqual(leaf.x + ROOM_PADDING);
    expect(room?.y).toBeGreaterThanOrEqual(leaf.y + ROOM_PADDING);
    expect((room?.x ?? 0) + (room?.w ?? 0)).toBeLessThanOrEqual(leaf.x + leaf.w - ROOM_PADDING);
    expect((room?.y ?? 0) + (room?.h ?? 0)).toBeLessThanOrEqual(leaf.y + leaf.h - ROOM_PADDING);
  });

  it('room meets minimum size', () => {
    const rng = new Mulberry32(42);
    const leaf: BspNode = createBspNode(0, 0, 20, 15);
    const rooms: RoomRect[] = [];

    createRooms(leaf, rng, rooms);

    const room = rooms[0];
    expect(room).toBeDefined();
    expect(room?.w).toBeGreaterThanOrEqual(MIN_ROOM);
    expect(room?.h).toBeGreaterThanOrEqual(MIN_ROOM);
  });

  it('recurses into non-leaf nodes', () => {
    const rng = new Mulberry32(42);
    const parent: BspNode = createBspNode(0, 0, 40, 30);
    parent.left = createBspNode(0, 0, 20, 30);
    parent.right = createBspNode(20, 0, 20, 30);
    const rooms: RoomRect[] = [];

    createRooms(parent, rng, rooms);

    expect(rooms).toHaveLength(2);
    expect(parent.room).toBeUndefined();
    expect(parent.left.room).toBeDefined();
    expect(parent.right.room).toBeDefined();
  });

  it('is deterministic with same seed', () => {
    const leaf1: BspNode = createBspNode(0, 0, 25, 20);
    const leaf2: BspNode = createBspNode(0, 0, 25, 20);
    const rooms1: RoomRect[] = [];
    const rooms2: RoomRect[] = [];

    createRooms(leaf1, new Mulberry32(100), rooms1);
    createRooms(leaf2, new Mulberry32(100), rooms2);

    expect(rooms1).toEqual(rooms2);
  });
});

describe('ROOM_LOOT_BIAS', () => {
  it('has an entry for every room type', () => {
    const roomTypes: RoomType[] = ['storage', 'lab', 'office', 'hallway', 'armory', 'medbay'];
    for (const rt of roomTypes) {
      expect(ROOM_LOOT_BIAS[rt]).toBeDefined();
    }
  });

  it('armory heavily favors ammo and grenades', () => {
    const bias = ROOM_LOOT_BIAS['armory'];
    expect(bias.ammo).toBeGreaterThan(1);
    expect(bias.grenade).toBeGreaterThan(1);
    expect(bias.medkit).toBeLessThan(1);
  });

  it('medbay heavily favors medkits', () => {
    const bias = ROOM_LOOT_BIAS['medbay'];
    expect(bias.medkit).toBeGreaterThan(2);
    expect(bias.ammo).toBeLessThan(1);
  });
});

describe('carveRoom', () => {
  it('sets room tiles to floor', () => {
    const tiles = createEmptyGrid();
    const room: RoomRect = { x: 5, y: 5, w: 4, h: 3 };

    carveRoom(tiles, room);

    for (let y = 5; y < 8; y++) {
      for (let x = 5; x < 9; x++) {
        expect(isWall(tiles, x, y)).toBe(false);
      }
    }
  });

  it('does not affect tiles outside the room', () => {
    const tiles = createEmptyGrid();
    const room: RoomRect = { x: 5, y: 5, w: 3, h: 3 };

    carveRoom(tiles, room);

    // Adjacent tiles should still be walls
    expect(isWall(tiles, 4, 5)).toBe(true);
    expect(isWall(tiles, 8, 5)).toBe(true);
    expect(isWall(tiles, 5, 4)).toBe(true);
    expect(isWall(tiles, 5, 8)).toBe(true);
  });
});

describe('assignRoomType', () => {
  it('assigns hallway to narrow rooms (aspect > 2:1)', () => {
    const rng = new Mulberry32(42);
    expect(assignRoomType(10, 4, rng, [])).toBe('hallway');
    expect(assignRoomType(3, 8, rng, [])).toBe('hallway');
  });

  it('assigns storage or office to small rooms (area < 36)', () => {
    const results = new Set<string>();
    for (let seed = 0; seed < 50; seed++) {
      const rng = new Mulberry32(seed);
      results.add(assignRoomType(5, 6, rng, []));
    }
    expect(results.size).toBe(2);
    expect(results.has('storage')).toBe(true);
    expect(results.has('office')).toBe(true);
  });

  it('limits armory to 1 per map', () => {
    const existing: RoomRect[] = [{ x: 0, y: 0, w: 10, h: 10, roomType: 'armory' }];
    for (let seed = 0; seed < 100; seed++) {
      const rng = new Mulberry32(seed);
      expect(assignRoomType(10, 10, rng, existing)).not.toBe('armory');
    }
  });

  it('limits medbay to 1 per map', () => {
    const existing: RoomRect[] = [{ x: 0, y: 0, w: 10, h: 10, roomType: 'medbay' }];
    for (let seed = 0; seed < 100; seed++) {
      const rng = new Mulberry32(seed);
      expect(assignRoomType(10, 10, rng, existing)).not.toBe('medbay');
    }
  });

  it('is deterministic with same seed', () => {
    const r1 = assignRoomType(10, 10, new Mulberry32(42), []);
    const r2 = assignRoomType(10, 10, new Mulberry32(42), []);
    expect(r1).toBe(r2);
  });

  it('large rooms can produce lab, office, storage, armory, medbay', () => {
    const types = new Set<string>();
    for (let seed = 0; seed < 200; seed++) {
      const rng = new Mulberry32(seed);
      types.add(assignRoomType(12, 12, rng, []));
    }
    expect(types.has('lab')).toBe(true);
    expect(types.has('office')).toBe(true);
    expect(types.has('storage')).toBe(true);
    expect(types.has('armory')).toBe(true);
    expect(types.has('medbay')).toBe(true);
    expect(types.has('hallway')).toBe(false);
  });

  it('all rooms get a roomType via createRooms', () => {
    const rng = new Mulberry32(42);
    const parent: BspNode = createBspNode(0, 0, 50, 35);
    parent.left = createBspNode(0, 0, 25, 35);
    parent.right = createBspNode(25, 0, 25, 35);
    const rooms: RoomRect[] = [];
    createRooms(parent, rng, rooms);

    for (const room of rooms) {
      expect(room.roomType).toBeDefined();
    }
  });
});

describe('getRoom', () => {
  it('returns the room from a leaf node', () => {
    const node: BspNode = createBspNode(0, 0, 20, 15);
    node.room = { x: 2, y: 2, w: 10, h: 8 };

    expect(getRoom(node)).toEqual({ x: 2, y: 2, w: 10, h: 8 });
  });

  it('returns the first room from left subtree', () => {
    const parent: BspNode = createBspNode(0, 0, 40, 30);
    parent.left = createBspNode(0, 0, 20, 30);
    parent.right = createBspNode(20, 0, 20, 30);
    parent.left.room = { x: 2, y: 2, w: 8, h: 8 };
    parent.right.room = { x: 22, y: 2, w: 8, h: 8 };

    expect(getRoom(parent)).toEqual({ x: 2, y: 2, w: 8, h: 8 });
  });

  it('returns undefined for empty tree', () => {
    const node: BspNode = createBspNode(0, 0, 5, 5);

    expect(getRoom(node)).toBeUndefined();
  });

  it('finds room deep in the tree', () => {
    const root: BspNode = createBspNode(0, 0, 60, 40);
    root.left = createBspNode(0, 0, 30, 40);
    root.left.left = createBspNode(0, 0, 30, 20);
    root.left.left.room = { x: 3, y: 3, w: 10, h: 10 };

    expect(getRoom(root)).toEqual({ x: 3, y: 3, w: 10, h: 10 });
  });
});
