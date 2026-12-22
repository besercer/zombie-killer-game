import { setFloor } from './grid';
import type { BspNode, Mulberry32, RoomRect, RoomType, TileGrid } from './types';
import { MIN_ROOM, ROOM_PADDING } from './types';

/** Recursively traverse BSP tree and create rooms in leaf nodes. */
export function createRooms(node: BspNode, rng: Mulberry32, rooms: RoomRect[]): void {
  if (node.left && node.right) {
    createRooms(node.left, rng, rooms);
    createRooms(node.right, rng, rooms);
    return;
  }

  // Leaf node: create room
  const roomW = rng.nextInt(MIN_ROOM, Math.max(MIN_ROOM, node.w - ROOM_PADDING * 2));
  const roomH = rng.nextInt(MIN_ROOM, Math.max(MIN_ROOM, node.h - ROOM_PADDING * 2));
  const roomX = rng.nextInt(node.x + ROOM_PADDING, Math.max(node.x + ROOM_PADDING, node.x + node.w - roomW - ROOM_PADDING));
  const roomY = rng.nextInt(node.y + ROOM_PADDING, Math.max(node.y + ROOM_PADDING, node.y + node.h - roomH - ROOM_PADDING));

  const roomType = assignRoomType(roomW, roomH, rng, rooms);
  node.room = { x: roomX, y: roomY, w: roomW, h: roomH, roomType };
  rooms.push(node.room);
}

/** Carve all floor tiles for a room rectangle. */
export function carveRoom(tiles: TileGrid, room: RoomRect): void {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      setFloor(tiles, x, y);
    }
  }
}

/**
 * Assign a room type based on room dimensions and existing room distribution.
 *
 * Rules:
 * - Narrow rooms (aspect ratio > 2:1) → 'hallway'
 * - Small rooms (area < 36) → 'storage' or 'office' (50/50)
 * - Large rooms (area >= 100) → weighted random: lab(30), armory(15), medbay(15), office(20), storage(20)
 * - Medium rooms → uniform random from all types except hallway
 * - Armory/medbay limited to 1 each per map
 */
export function assignRoomType(
  w: number,
  h: number,
  rng: Mulberry32,
  existingRooms: RoomRect[],
): RoomType {
  const area = w * h;
  const aspect = Math.max(w, h) / Math.min(w, h);

  // Narrow rooms are hallways
  if (aspect > 2.0) return 'hallway';

  const hasArmory = existingRooms.some((r) => r.roomType === 'armory');
  const hasMedbay = existingRooms.some((r) => r.roomType === 'medbay');

  // Small rooms (MIN_ROOM=9, so area ranges from 81 upward)
  if (area < 100) {
    return rng.chance(0.5) ? 'storage' : 'office';
  }

  // Build weighted pool based on what's still available
  const pool: { type: RoomType; weight: number }[] = [
    { type: 'lab', weight: 30 },
    { type: 'office', weight: 20 },
    { type: 'storage', weight: 20 },
  ];

  if (!hasArmory && area >= 120) pool.push({ type: 'armory', weight: 15 });
  if (!hasMedbay && area >= 100) pool.push({ type: 'medbay', weight: 15 });

  const totalWeight = pool.reduce((sum, p) => sum + p.weight, 0);
  let roll = rng.next() * totalWeight;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry.type;
  }

  return 'storage';
}

/** Find the first room in a BSP subtree (depth-first left). */
export function getRoom(node: BspNode): RoomRect | undefined {
  if (node.room) return node.room;
  if (node.left) {
    const r = getRoom(node.left);
    if (r) return r;
  }
  if (node.right) {
    const r = getRoom(node.right);
    if (r) return r;
  }
  return undefined;
}
