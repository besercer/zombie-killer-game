import { ComponentStore } from '../ecs/Component';

/** A toggleable light source on the map (wall lamp, barrel fire, etc.). */
export interface LightSource {
  tileX: number;
  tileY: number;
  /** World-space position (center of tile). */
  worldX: number;
  worldY: number;
  /** Light radius in pixels. */
  radius: number;
  /** Whether the light is currently on. */
  active: boolean;
  /** Whether the player can toggle this light (false = always on). */
  interactable: boolean;
  /** Visual type for rendering. */
  type: LightSourceType;
  /** Flicker intensity (0 = steady, 1 = strong flicker). */
  flicker: number;
  /** Glow color (hex). */
  glowColor: number;
  /** True when this light was rolled as "broken" at map generation — sparks
   *  (damage + VFX) periodically at runtime, see BrokenLightSparkSystem. */
  broken: boolean;
}

export type LightSourceType = 'barrel_fire' | 'wall_lamp' | 'ceiling_light';

export const LightSourceStore = new ComponentStore<LightSource>();
