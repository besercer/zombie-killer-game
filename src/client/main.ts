import { DIFFICULTY_PRESETS, getSavedDifficulty } from '@shared/config';
import { createProceduralMap, generateSeedCode } from '@shared/maps';
import 'pixi.js/unsafe-eval';
import { Application } from 'pixi.js';

import { loadGameAssets } from './assets/asset-manager';
import { installDebugHook } from './dev/debug-hook';
import { createCamera } from './game/camera';
import { initBrightness } from './game/rendering/brightness';
import { activateLocale } from './i18n/locales';
import { detectLocale, t } from './i18n/translator';
import { InputManager } from './input/input-manager';
import { TouchActionButtons } from './input/touch-action-buttons';
import { isTouchDevice } from './input/touch-detect';
import { VirtualJoystick } from './input/virtual-joystick';
import { createEffects } from './setup/create-effects';
import { createPlayerEntity } from './setup/create-player';
import { createRenderer } from './setup/create-renderer';
import { bindResizeHandler, createSystems } from './setup/create-systems';
import { createUI } from './setup/create-ui';
import { createWorld } from './setup/create-world';
import './ui/styles/global.css';

const CANVAS_BG = 0x2a2a3e;

async function init(): Promise<void> {
  // i18n — only the active locale is fetched; the other is a lazy chunk (#599)
  await activateLocale(detectLocale());

  // Apply saved brightness (fog darkness) before any rendering starts
  initBrightness();

  // Restore colorblind mode from localStorage
  const savedCbMode = localStorage.getItem('zk-colorblind-mode');
  if (savedCbMode && savedCbMode !== 'off') {
    document.body.classList.add(`colorblind-${savedCbMode}`);
  } else if (localStorage.getItem('zk-colorblind') === 'true') {
    // Migration from old boolean toggle
    document.body.classList.add('colorblind-deuteranopia');
    localStorage.setItem('zk-colorblind-mode', 'deuteranopia');
    localStorage.removeItem('zk-colorblind');
  }

  // PixiJS application
  const app = new Application();
  await app.init({
    background: CANVAS_BG,
    resizeTo: window,
    antialias: true,
    resolution: window.devicePixelRatio,
    autoDensity: true,
  });

  const container = document.getElementById('game-container');
  if (!container) throw new Error('Game container element not found');
  container.appendChild(app.canvas);
  if (!(app.canvas instanceof HTMLCanvasElement)) {
    throw new Error('Expected HTMLCanvasElement from PixiJS');
  }

  // Load generated textures (optional — procedural fallback on failure).
  // Indicator only becomes visible after 250ms (CSS delay) to avoid flicker.
  const loadingEl = document.createElement('div');
  loadingEl.className = 'asset-loading';
  loadingEl.setAttribute('role', 'status');
  loadingEl.textContent = t('loading.assets');
  document.body.appendChild(loadingEl);
  await loadGameAssets();
  loadingEl.remove();

  // Core setup — procedural map from seed (URL param or random)
  const urlSeed = new URLSearchParams(window.location.search).get('seed');
  const initialSeed = urlSeed ?? generateSeedCode();
  if (urlSeed) {
    // Clean URL to prevent re-use on refresh
    window.history.replaceState({}, '', window.location.pathname);
  }
  const tileMap = createProceduralMap(initialSeed);
  const camera = createCamera(tileMap.playerSpawn.x, tileMap.playerSpawn.y);
  const input = new InputManager(app.canvas);
  if (isTouchDevice()) {
    input.joystick = new VirtualJoystick();
    input.touchActions = new TouchActionButtons();
  }
  const world = createWorld();

  // Systems
  const systems = createSystems(
    world, tileMap, input, camera, app.screen.width, app.screen.height,
  );

  // Player (with initial difficulty-aware starting currency)
  const initialDifficulty = DIFFICULTY_PRESETS[getSavedDifficulty()];
  const playerId = createPlayerEntity(world, tileMap.playerSpawn.x, tileMap.playerSpawn.y, initialDifficulty);

  // Effects (audio, particles, screen shake, hitmarker, damage numbers)
  const effects = createEffects({
    eventBus: systems.eventBus,
    waveSystem: systems.waveSystem,
    sessionStats: systems.sessionStats,
    playerId,
    world,
    tileMap,
  });

  // UI (needs effects for settings toggles + audio unlock on Start)
  const uiBundle = createUI(systems, world, playerId, tileMap, effects, initialSeed, input);

  // Rendering
  createRenderer(
    app, world, tileMap, playerId, camera, input,
    uiBundle.gameState, systems.waveSystem, systems.eventBus, uiBundle.hud, uiBundle.shop,
    effects, uiBundle, systems.sessionStats,
  );

  // Viewport resize
  bindResizeHandler(app, systems);

  // Read-only debug hook for automated verification. Dev server only.
  // __ZK_DEV__ is a literal injected by vite.config (`command === 'serve'`), so in
  // production this becomes `if (false)` and Rollup drops the call plus the
  // statically imported module. Two things that do NOT work here, both verified by
  // `npm run check:debug-hook` against real build output:
  //   - `import.meta.env.DEV` did not fold to a literal -> call shipped unguarded
  //   - `await import()` emits its own chunk before dead-code elimination
  if (__ZK_DEV__) {
    installDebugHook({
      app, world, camera, playerId,
      eventBus: systems.eventBus,
      waveSystem: systems.waveSystem,
    });
  }
}

init().catch((err: unknown) => {
  console.error('[zombie-killer] Failed to initialize:', err);
});
