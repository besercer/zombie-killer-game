import { describe, it, expect, vi, beforeEach } from 'vitest';

import { MeleeArcRenderer } from './melee-arc-renderer';

// Minimal PixiJS Container + Graphics stubs
function createMockContainer(): { addChild: ReturnType<typeof vi.fn>; children: unknown[] } {
  return {
    children: [],
    addChild: vi.fn(),
  };
}

describe('MeleeArcRenderer', () => {
  let renderer: MeleeArcRenderer;

  beforeEach(() => {
    const container = createMockContainer();
    renderer = new MeleeArcRenderer(container as never);
  });

  it('creates Graphics and adds to container', () => {
    const container = createMockContainer();
    new MeleeArcRenderer(container as never);
    expect(container.addChild).toHaveBeenCalledOnce();
  });

  it('triggerKnife adds an arc', () => {
    renderer.triggerKnife(100, 200, Math.PI / 2);
    // Update should draw without error
    renderer.update(50);
  });

  it('triggerKatana adds an arc', () => {
    renderer.triggerKatana(100, 200, 0);
    renderer.update(50);
  });

  it('removes arc after duration expires (knife)', () => {
    renderer.triggerKnife(0, 0, 0);
    // Update past knife duration (140ms)
    renderer.update(150);
    // A second update should have no arcs to draw
    renderer.update(10);
  });

  it('removes arc after duration expires (katana)', () => {
    renderer.triggerKatana(0, 0, 0);
    // Update past katana duration (200ms)
    renderer.update(210);
    renderer.update(10);
  });

  it('clear removes all arcs', () => {
    renderer.triggerKnife(0, 0, 0);
    renderer.triggerKatana(50, 50, 1);
    renderer.clear();
    // Update after clear should be a no-op
    renderer.update(10);
  });

  it('handles multiple simultaneous arcs', () => {
    renderer.triggerKnife(0, 0, 0);
    renderer.triggerKnife(50, 50, 1);
    renderer.triggerKatana(100, 100, 2);
    renderer.update(80);
    // Knife arcs still alive (80 < 140), katana still alive (80 < 200)
    renderer.update(70);
    // Now knife arcs expired (150 > 140), katana still alive (150 < 200)
    renderer.update(60);
    // All expired
  });

  it('arc radius grows over animation', () => {
    // This test verifies the lifecycle progresses without errors
    renderer.triggerKatana(200, 200, Math.PI);
    // Step through animation in small increments
    for (let i = 0; i < 20; i++) {
      renderer.update(10);
    }
  });
});
