import { clearTransientEntities, relocatePlayersToSpawn } from '@shared/game/map-rotation';
import { themeForWave } from '@shared/map/themes';

import { t } from '../i18n/translator';

import { rebuildMapForWave, type RebuildMapDeps } from './rebuild-map';

/**
 * Map rotation with the "descend" fiction: fade to black, swap the world
 * underneath the players, fade back in over the new theme.
 *
 * The swap happens at the fully-black midpoint so nobody ever sees geometry
 * pop. With `prefers-reduced-motion` the fade is skipped entirely and the
 * swap is immediate — the banner still announces what happened.
 */

/** Time until the screen is fully black and the world can be swapped. */
export const DESCEND_FADE_TO_BLACK_MS = 800;
/** Total fade lifetime (in → hold → out); must match the CSS keyframes. */
export const DESCEND_FADE_TOTAL_MS = 2000;
/** How long the descend banner stays up. */
const DESCEND_BANNER_MS = 3000;

const FADE_CLASS = 'theme-descend-fade';

/** Renderers that draw on top of the old layout and must not survive it. */
export interface RotationVisualRefs {
  bloodDecals?: { clear(): void } | undefined;
  bloodWallDecals?: { clear(): void } | undefined;
  corpseDecals?: { clear(): void } | undefined;
  wallDecals?: { clear(): void } | undefined;
}

export interface MapRotationDeps extends RebuildMapDeps {
  projectileManager: { despawnAll(): void };
  poisonPuddles?: { reset(): void } | undefined;
  visuals?: RotationVisualRefs | undefined;
  showBanner?: ((text: string, durationMs?: number) => void) | undefined;
}

/**
 * Rotate to the wave's theme if it differs from the map's current one.
 * Returns true when a rotation was started (or performed synchronously).
 *
 * Safe to call from more than one trigger for the same boundary: while a
 * fade is in flight the DOM carries the overlay, and once the swap has run
 * the themes match — either way the second call is a no-op.
 */
export function maybeRotateMapForWave(deps: MapRotationDeps, seedCode: string, wave: number): boolean {
  if (themeForWave(wave) === deps.tileMap.theme) return false;
  if (typeof document !== 'undefined' && document.querySelector(`.${FADE_CLASS}`)) return false;
  rotateMapForWave(deps, seedCode, wave);
  return true;
}

/** Unconditionally rotate to the wave's map, wrapped in the descend fade. */
export function rotateMapForWave(deps: MapRotationDeps, seedCode: string, wave: number): void {
  const theme = themeForWave(wave);

  const performSwap = (): void => {
    clearTransientEntities(deps.world);
    deps.projectileManager.despawnAll();
    rebuildMapForWave(deps, seedCode, wave);
    relocatePlayersToSpawn(deps.world, deps.tileMap);

    deps.visuals?.bloodDecals?.clear();
    deps.visuals?.bloodWallDecals?.clear();
    deps.visuals?.corpseDecals?.clear();
    deps.visuals?.wallDecals?.clear();
    deps.poisonPuddles?.reset();

    deps.showBanner?.(
      t('theme.descend', { name: t(`theme.${theme}.name`) }),
      DESCEND_BANNER_MS,
    );
  };

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // The trigger fires from inside world.update() (WaveSystem emits mid-tick),
  // and the swap itself calls world.update(0). Even the "immediate" path must
  // therefore leave the current tick before touching the world — a swap that
  // runs synchronously here would re-enter the system loop.
  if (reducedMotion || typeof document === 'undefined') {
    setTimeout(performSwap, 0);
    return;
  }

  const fade = document.createElement('div');
  fade.className = FADE_CLASS;
  document.body.appendChild(fade);

  // Swap at the black midpoint; remove the overlay when the fade has run out.
  // setTimeout (not animationend) so jsdom tests and dropped animations both
  // still converge on a clean DOM.
  window.setTimeout(performSwap, DESCEND_FADE_TO_BLACK_MS);
  window.setTimeout(() => { fade.remove(); }, DESCEND_FADE_TOTAL_MS);
}
