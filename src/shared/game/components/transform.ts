import { ComponentStore } from '../ecs/Component';

/** Position and facing direction of an entity in world space. */
export interface Transform {
  x: number;
  y: number;
  /** Facing direction in radians. 0 = right, increases clockwise. */
  rotation: number;
}

export const TransformStore = new ComponentStore<Transform>();
