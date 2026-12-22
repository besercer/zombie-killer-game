import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';

/** Redirect `/` to `/landing.html` in dev mode so the landing page is shown first. */
function landingRedirectPlugin(): Plugin {
  return {
    name: 'landing-redirect',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/' || req.url === '/index.html') {
          req.url = '/landing.html';
        }
        next();
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  // Explicit dev flag instead of `import.meta.env.DEV`. The latter did not fold to
  // a literal `false` here, so the dev debug hook was emitted as an unconditional
  // call in the production bundle. `command === 'serve'` is unambiguous (dev server
  // only) and lets Rollup drop the whole branch. Enforced by check:debug-hook.
  define: {
    __ZK_DEV__: JSON.stringify(command === 'serve'),
  },
  plugins: [landingRedirectPlugin()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'src/shared'),
      '@client': path.resolve(__dirname, 'src/client'),
    },
    // main.ts imports both `pixi.js` and the `pixi.js/unsafe-eval` subpath.
    // Without deduping, the dev server can end up with two copies of Pixi's
    // module graph, and the second one throws
    // "Extension type environment already has a handler" during init.
    dedupe: ['pixi.js'],
  },
  optimizeDeps: {
    // Discover BOTH Pixi entry points in a single pre-bundling pass. If the
    // subpath is found later, Vite re-optimizes and the browser then mixes
    // modules from two optimization generations — same double-registration
    // crash, which leaves the menu empty and boots no canvas.
    include: ['pixi.js', 'pixi.js/unsafe-eval'],
  },
  build: {
    outDir: 'dist/client',
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      input: {
        landing: path.resolve(__dirname, 'landing.html'),
        game: path.resolve(__dirname, 'index.html'),
        admin: path.resolve(__dirname, 'admin.html'),
        impressum: path.resolve(__dirname, 'impressum.html'),
        datenschutz: path.resolve(__dirname, 'datenschutz.html'),
      },
      output: {
        manualChunks(id) {
          // Vite's `__vitePreload` helper is a virtual module. Unassigned, Rollup
          // parks it in whichever chunk it likes — it chose `pixi`, so the moment
          // the landing page gained its first dynamic import it began statically
          // importing 502 kB of renderer to reach a 30-line helper. Its own chunk
          // keeps the helper the size it looks like. Caught by the initial-load
          // budget in scripts/check-bundle-size.ts (#599).
          if (id.includes('vite/preload-helper')) {
            return 'vite-preload';
          }
          if (id.includes('node_modules/socket.io') || id.includes('node_modules/engine.io')) {
            return 'socket-io';
          }
          if (id.includes('node_modules/pixi.js') || id.includes('node_modules/@pixi')) {
            return 'pixi';
          }
          // Zod is the largest single module in the game chunk (132 kB of source,
          // 128 kB of it zod/v3/types.js) and it is pure config validation — it has
          // no reason to share a cache entry with gameplay code that changes daily.
          if (id.includes('node_modules/zod')) {
            return 'zod';
          }
        },
      },
    },
  },
  server: {
    port: 3000,
    /**
     * Fail instead of picking the next free port.
     *
     * Without this Vite silently walks 3000 -> 3001 -> ... when the port is taken,
     * and 3001 is the GAME server's port — the one this config proxies to. Measured
     * on 2026-07-30: three Vite instances were live (3000, 3001, 3008), the one on
     * 3001 bound to `::1` while the game server held `::`, and because Windows
     * resolves `localhost` to `::1` first, every `localhost:3001` request reached
     * Vite instead of the API.
     *
     * That is not a cosmetic collision. `GET /health` then answers 200 with
     * index.html, so Playwright's readiness probe reports "game server up" while the
     * game server is not even running, and the E2E suite fails in three places that
     * all look like application bugs (#631). A dev server that quietly takes the API
     * port must not start at all.
     */
    strictPort: true,
    open: '/',
    proxy: {
      '/api': 'http://localhost:3001',
      '/socket.io': {
        target: 'http://localhost:3001',
        ws: true,
      },
    },
  },
}));
