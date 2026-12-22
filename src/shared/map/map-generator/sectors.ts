import type { SectorProfile } from '../themes';

import type { BspNode, Mulberry32, RoomRect } from './types';

/**
 * Sector partition — carving the map into 2-3 contiguous zones with their own
 * visual and loot identity.
 *
 * Sectors are BSP subtrees: each one is an axis-aligned rectangle of the
 * original partition, so contiguity holds by construction — no flood-fill or
 * merge heuristics needed. Rooms belong to the subtree that contains them;
 * corridors carry no sector and read as neutral transition strips.
 */

export interface SectorInfo {
  id: number;
  profileId: string;
}

export interface SectorAssignment {
  sectors: SectorInfo[];
  /** Subtree rectangle per sector — used by tests to prove disjointness. */
  sectorRects: { x: number; y: number; w: number; h: number }[];
}

/** Rooms fully contained in a node's rectangle (BSP rooms never straddle). */
function roomsInNode(node: BspNode, rooms: readonly RoomRect[]): RoomRect[] {
  return rooms.filter(
    (r) =>
      r.x >= node.x && r.y >= node.y &&
      r.x + r.w <= node.x + node.w &&
      r.y + r.h <= node.y + node.h,
  );
}

/**
 * Partition the map's rooms into 2-3 sectors and stamp `sectorId` onto them.
 *
 * ≥ 6 rooms → 3 sectors, otherwise 2. Starting from the root, the node
 * holding the most rooms is repeatedly replaced by its two children until
 * enough non-empty subtrees exist. Profiles are drawn without replacement
 * from the theme's pool, so every sector looks distinct.
 *
 * Deterministic for a given (tree, rooms, rng) — callers pass a dedicated
 * rng so the main generation stream (and with it every existing layout)
 * stays untouched.
 */
export function partitionSectors(
  root: BspNode,
  rooms: RoomRect[],
  profiles: readonly SectorProfile[],
  rng: Mulberry32,
): SectorAssignment {
  const target = Math.min(rooms.length >= 6 ? 3 : 2, profiles.length);

  let nodes: BspNode[] = [root];
  for (;;) {
    const nonEmpty = nodes.filter((n) => roomsInNode(n, rooms).length > 0);
    if (nonEmpty.length >= target) break;

    // Split the fattest splittable node. Leaves hold at most one room, so a
    // node with 2+ rooms always has children.
    const candidate = nodes
      .filter((n) => n.left && n.right && roomsInNode(n, rooms).length >= 2)
      .sort((a, b) => roomsInNode(b, rooms).length - roomsInNode(a, rooms).length)[0];
    if (!candidate?.left || !candidate.right) break;

    nodes = nodes.flatMap((n) => (n === candidate ? [candidate.left as BspNode, candidate.right as BspNode] : [n]));
  }

  const sectorNodes = nodes.filter((n) => roomsInNode(n, rooms).length > 0);

  // Distinct profile per sector, drawn deterministically from the pool
  const pool = [...profiles];
  rng.shuffle(pool);

  const sectors: SectorInfo[] = [];
  const sectorRects: SectorAssignment['sectorRects'] = [];
  sectorNodes.forEach((node, index) => {
    const profile = pool[index % pool.length];
    if (!profile) return;
    sectors.push({ id: index, profileId: profile.id });
    sectorRects.push({ x: node.x, y: node.y, w: node.w, h: node.h });
    for (const room of roomsInNode(node, rooms)) {
      room.sectorId = index;
    }
  });

  return { sectors, sectorRects };
}
