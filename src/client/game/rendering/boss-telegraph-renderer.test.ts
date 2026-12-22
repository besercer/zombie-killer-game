import type { BossVisual, TelegraphVisual } from '@shared/game/systems/boss-visual-state';
import { describe, it, expect, beforeEach } from 'vitest';

import { BossHazardRenderer } from './boss-hazard-renderer';
import { BossTelegraphRenderer } from './boss-telegraph-renderer';

function makeVisual(overrides: Partial<BossVisual> = {}): BossVisual {
  return {
    entityId: 1,
    bossType: 'brute',
    aiPhase: 'PURSUE',
    enraged: false,
    telegraph: null,
    hazards: [],
    ...overrides,
  };
}

function makeTelegraph(overrides: Partial<TelegraphVisual> = {}): TelegraphVisual {
  return {
    kind: 'slam',
    progress: 0.5,
    x: 100,
    y: 200,
    radius: 120,
    ...overrides,
  };
}

describe('BossTelegraphRenderer', () => {
  let renderer: BossTelegraphRenderer;

  beforeEach(() => {
    renderer = new BossTelegraphRenderer();
  });

  it('creates its Graphics container with culling enabled', () => {
    expect(renderer.container).toBeDefined();
    expect(renderer.container.cullable).toBe(true);
  });

  it('draws nothing for a boss without a telegraph', () => {
    renderer.update(16, [makeVisual()]);
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });

  it('draws every telegraph kind without errors', () => {
    const kinds: TelegraphVisual[] = [
      makeTelegraph({ kind: 'slam' }),
      makeTelegraph({ kind: 'shockwave', radius: 140 }),
      makeTelegraph({ kind: 'charge', dirX: 0.6, dirY: 0.8, length: 400, width: 96 }),
      makeTelegraph({
        kind: 'tentacle',
        radius: 80,
        points: [
          { x: 150, y: 220, radius: 80 },
          { x: 60, y: 180, radius: 80 },
        ],
      }),
      makeTelegraph({ kind: 'summon', radius: 120 }),
      makeTelegraph({ kind: 'teleport', radius: 120 }),
    ];

    for (const telegraph of kinds) {
      renderer.update(16, [makeVisual({ telegraph })]);
      // A drawn telegraph produces non-empty geometry
      expect(renderer.container.bounds.width).toBeGreaterThan(0);
    }
  });

  it('covers the slam impact zone footprint', () => {
    renderer.update(16, [makeVisual({ telegraph: makeTelegraph({ kind: 'slam', progress: 0 }) })]);
    // At progress 0 the contracting ring is at 1.4x radius → footprint ≥ 2 * 1.4 * 120
    expect(renderer.container.bounds.width).toBeGreaterThanOrEqual(2 * 1.4 * 120);
  });

  it('clears geometry between frames without telegraphs', () => {
    renderer.update(16, [makeVisual({ telegraph: makeTelegraph() })]);
    expect(renderer.container.bounds.width).toBeGreaterThan(0);

    renderer.update(16, []);
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });

  it('clear() empties the container', () => {
    renderer.update(16, [makeVisual({ telegraph: makeTelegraph() })]);
    renderer.clear();
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });
});

describe('BossHazardRenderer', () => {
  let renderer: BossHazardRenderer;

  beforeEach(() => {
    renderer = new BossHazardRenderer();
  });

  it('draws poison clouds and tentacle fields', () => {
    renderer.update(16, [makeVisual({
      hazards: [
        { kind: 'poison', x: 100, y: 100, radius: 120, remaining: 0.8 },
        { kind: 'tentacle', x: 400, y: 300, radius: 80, remaining: 0.5 },
      ],
    })]);

    // Both zones drawn → footprint spans from poison left edge to tentacle right edge
    expect(renderer.container.bounds.width).toBeGreaterThanOrEqual(400 + 80 - (100 - 120));
  });

  it('draws nothing without hazards', () => {
    renderer.update(16, [makeVisual()]);
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });

  it('clears stale hazards when they expire from the descriptor', () => {
    renderer.update(16, [makeVisual({
      hazards: [{ kind: 'poison', x: 100, y: 100, radius: 120, remaining: 0.8 }],
    })]);
    expect(renderer.container.bounds.width).toBeGreaterThan(0);

    renderer.update(16, [makeVisual({ hazards: [] })]);
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });

  it('clear() empties the container', () => {
    renderer.update(16, [makeVisual({
      hazards: [{ kind: 'tentacle', x: 0, y: 0, radius: 80, remaining: 1 }],
    })]);
    renderer.clear();
    expect(renderer.container.bounds.width).toBeLessThanOrEqual(0);
  });
});
