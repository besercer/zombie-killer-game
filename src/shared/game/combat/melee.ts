/**
 * Melee target selection, shared by the client (solo authority) and the server.
 *
 * Both used to damage *every* zombie within range, in a full circle — so the
 * knife was already a crowd-clearer and the katana had nothing left to be. The
 * arc gives them separate jobs: the knife commits to one target, the katana
 * sweeps a group in front of you.
 */

export interface MeleeCandidate {
  entity: number;
  x: number;
  y: number;
}

/** Shortest signed distance between two angles, in radians. */
function angleDelta(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Which candidates a swing connects with.
 *
 * @param arcDeg - full swing width in degrees. 0 selects the single nearest
 * target in range; anything larger selects every candidate inside the arc.
 */
export function selectMeleeTargets(
  originX: number,
  originY: number,
  rotation: number,
  range: number,
  arcDeg: number,
  candidates: readonly MeleeCandidate[],
): MeleeCandidate[] {
  const inRange: { candidate: MeleeCandidate; dist: number }[] = [];

  for (const candidate of candidates) {
    const dx = candidate.x - originX;
    const dy = candidate.y - originY;
    const dist = Math.hypot(dx, dy);
    if (dist > range) continue;

    if (arcDeg > 0) {
      // Overlapping bodies have no meaningful direction — always connect.
      if (dist > 1e-6) {
        const halfArc = (arcDeg * Math.PI) / 360;
        if (Math.abs(angleDelta(Math.atan2(dy, dx), rotation)) > halfArc) continue;
      }
    }
    inRange.push({ candidate, dist });
  }

  if (arcDeg > 0) return inRange.map((e) => e.candidate);

  // Single-target: the closest one.
  let nearest: { candidate: MeleeCandidate; dist: number } | undefined;
  for (const entry of inRange) {
    if (!nearest || entry.dist < nearest.dist) nearest = entry;
  }
  return nearest ? [nearest.candidate] : [];
}
