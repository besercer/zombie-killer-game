import { ComponentStore } from '../ecs/Component';

/**
 * An environmental damage-over-time hazard — currently spore poison puddles
 * baked into "spores" sectors at map generation (see
 * map-generator/features.ts `placePoisonPuddles`), but generic enough for any
 * future hazard zone.
 */
export interface Hazard {
  x: number;
  y: number;
  radius: number;
  /** Damage per second applied to anything caught inside `radius`. */
  dps: number;
  /** Remaining lifetime in ms. Absent = permanent, never expires (map puddles live for the whole map). */
  ttlMs?: number;
}

export const HazardStore = new ComponentStore<Hazard>();
