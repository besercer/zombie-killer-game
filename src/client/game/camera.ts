/**
 * Camera state for viewport tracking.
 * Position represents the center of the viewport in world space.
 */
export interface Camera {
  x: number;
  y: number;
}

/**
 * Create a camera centered at the given world position.
 */
export function createCamera(x: number, y: number): Camera {
  return { x, y };
}
