# Performance Baseline — Sprint 42 (Post Visual Overhaul)

Measured: 2026-03-07
Updated: 2026-03-08 (post Sprint 56-57 audit)

## Bundle Size (gzipped) — Sprint 42 Baseline

| Chunk | Size (gzip) | Budget | Status |
|-------|-------------|--------|--------|
| game.js | 107.49 KB | < 200 KB | PASS |
| pixi.js | 139.57 KB | < 200 KB | PASS |
| socket-io.js | 12.95 KB | < 50 KB | PASS |
| game.css | 10.26 KB | < 30 KB | PASS |
| landing.css | 7.98 KB | < 15 KB | PASS |
| landing.js | 5.10 KB | < 20 KB | PASS |
| **Total initial** | **~276 KB** | **< 500 KB** | **PASS** |

## Bundle Size (raw uncompressed) — Sprint 56-57 Update

From `npm run check:bundle` (2026-03-08):

| Chunk | Raw Size | Budget | Status |
|-------|----------|--------|--------|
| game.js | 457 KB | 450 KB | WARN (+7KB over raw budget) |
| landing.js | 17 KB | 40 KB | PASS |
| pixi.js | 490 KB | 550 KB | PASS |
| socket-io.js | 41 KB | 60 KB | PASS |
| escape-html.js | 40 KB | (no budget) | — |
| **Total JS (raw)** | **1021 KB** | **1100 KB** | **PASS** |

> Note: game.js is 7KB over the raw chunk budget (450KB), but gzipped is well under the overall 500KB target. The gzipped total of ~276KB means the overall budget remains PASS. The chunk budget may need adjustment as game code grows.

## Map Generation

| Metric | Value | Budget | Status |
|--------|-------|--------|--------|
| Avg time per map (100 seeds) | ~5 ms | < 50 ms | PASS |
| Max time per map | ~15 ms | < 100 ms | PASS |
| Min rooms per map | 5 | ≥ 5 | PASS |
| Min floor tiles | 500+ | ≥ 500 | PASS |

## Test Suite — Sprint 56-57 Update

| Metric | Sprint 42 | Sprint 56-57 | Delta |
|--------|-----------|--------------|-------|
| Unit tests | 2011 | 2128 | +117 |
| Test files | 115 | 126 | +11 |
| E2E tests | 64 | 64 | — |
| Full suite time | ~10s | ~10s | — |

## Runtime (requires manual measurement in browser)

| Metric | Budget | Notes |
|--------|--------|-------|
| FPS with 100+ zombies | ≥ 50 fps | Measure in Chrome DevTools |
| Minimap update | < 2 ms/frame at 4Hz | Canvas2D render |
| Fog overlay render | < 3 ms/frame | Canvas2D with light sources |
| HUD update | 0 forced reflows | CSS transform only |

## Notes
- Bundle well under 500KB gzipped budget (276KB total)
- game.js raw size (457KB) slightly exceeds the 450KB chunk budget — monitor as features grow
- Map generation is ~10x faster than budget (5ms avg vs 50ms budget)
- Runtime metrics require browser profiling — documented budgets for manual verification
- 117 additional unit tests added since Sprint 42 baseline (2011 → 2128)
