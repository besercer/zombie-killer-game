/// <reference types="vite/client" />

/**
 * True only when running under the Vite dev server (`command === 'serve'`).
 * Injected as a literal by `vite.config.ts` → `define`, so production builds see
 * `false` and Rollup eliminates any branch guarded by it.
 *
 * Use this — not `import.meta.env.DEV` — to gate dev-only code that must never
 * ship. `import.meta.env.DEV` did not fold to a literal in this project's build,
 * which silently shipped the debug hook as an unconditional call.
 * `npm run check:debug-hook` enforces the guarantee against the built output.
 */
declare const __ZK_DEV__: boolean;
