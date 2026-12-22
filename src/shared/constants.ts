/** Fixed timestep tick rate (ticks per second) */
const TICK_RATE = 60;

/** Duration of a single tick in milliseconds */
export const TICK_DURATION = 1000 / TICK_RATE;

/** Maximum ticks per frame — prevents spiral of death at low FPS */
export const MAX_TICKS_PER_FRAME = 4;

/** Spatial hash grid cell size in pixels */
export const GRID_CELL_SIZE = 64;

/** Map tile size in pixels */
export const TILE_SIZE = 32;

/** Default server port */
export const SERVER_PORT = 3001;
