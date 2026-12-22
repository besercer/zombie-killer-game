import { TILE_SIZE } from '@shared/constants';
import { DoorStore } from '@shared/game/components/door';
import { resetAllComponentStores } from '@shared/game/components/registry';
import { World } from '@shared/game/ecs/World';
import { EventBus } from '@shared/game/events/event-bus';
import { Container } from 'pixi.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DoorRenderer } from './door-renderer';

vi.mock('pixi.js', () => {
  class MockGraphics {
    x = 0;
    y = 0;
    clear = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    roundRect = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    destroy = vi.fn();
  }
  class MockText {
    text = '';
    x = 0;
    y = 0;
    visible = false;
    anchor = { set: vi.fn() };
    destroy = vi.fn();
  }
  class MockContainer {
    children: unknown[] = [];
    addChild = vi.fn((child: unknown) => { this.children.push(child); });
    removeChild = vi.fn((child: unknown) => {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
    });
  }
  return { Graphics: MockGraphics, Text: MockText, Container: MockContainer };
});

describe('DoorRenderer', () => {
  let world: World;
  let eventBus: EventBus;
  let parent: Container;

  beforeEach(() => {
    resetAllComponentStores();
    world = new World();
    world.registerStore(DoorStore);
    eventBus = new EventBus();
    parent = new Container();
  });

  function createDoor(tileX: number, tileY: number, hp = 80, isOpen = false): number {
    const entity = world.createEntity();
    world.addComponent(entity, DoorStore, { tileX, tileY, currentHp: hp, maxHp: 80, isOpen });
    return entity;
  }

  it('creates a sprite for each door entity at construction', () => {
    createDoor(3, 4);
    createDoor(7, 2);
    new DoorRenderer(parent, world, eventBus);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(parent.addChild).toHaveBeenCalledTimes(6); // 2 doors × 2 layers (glow+sprite) + promptGfx + promptLabel
  });

  it('positions sprites at tile world coordinates', () => {
    createDoor(5, 5);
    new DoorRenderer(parent, world, eventBus);
    // children[0] = glow, children[1] = sprite, children[2] = promptGfx, children[3] = promptLabel
    const sprites = (parent as unknown as { children: Array<{ x: number; y: number }> }).children;
    expect(sprites[1]?.x).toBe(5 * TILE_SIZE);
    expect(sprites[1]?.y).toBe(5 * TILE_SIZE);
  });

  it('draws closed door (calls rect for panel) on construction', () => {
    createDoor(1, 1, 80, false);
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ rect: ReturnType<typeof vi.fn> }> }).children;
    expect(sprites[1]?.rect).toHaveBeenCalled();
  });

  it('redraws on door:stateChanged event', () => {
    const entity = createDoor(2, 2, 80, false);
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ clear: ReturnType<typeof vi.fn> }> }).children;
    const callsBefore = (sprites[1]?.clear as ReturnType<typeof vi.fn>).mock.calls.length;

    eventBus.emit('door:stateChanged', { entityId: entity, tileX: 2, tileY: 2, isOpen: true });

    expect((sprites[1]?.clear as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('does nothing on stateChanged for unknown entityId', () => {
    createDoor(1, 1);
    new DoorRenderer(parent, world, eventBus);

    // Should not throw
    expect(() => {
      eventBus.emit('door:stateChanged', { entityId: 9999, tileX: 0, tileY: 0, isOpen: true });
    }).not.toThrow();
  });

  it('creates no sprites when no door entities exist', () => {
    new DoorRenderer(parent, world, eventBus);
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(parent.addChild).toHaveBeenCalledTimes(2); // only promptGfx + promptLabel
  });

  it('handles multiple doors independently', () => {
    const e1 = createDoor(0, 0);
    const e2 = createDoor(3, 3);
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ clear: ReturnType<typeof vi.fn> }> }).children;

    // Trigger change only on first door — children[0]=glow1, [1]=sprite1, [2]=glow2, [3]=sprite2
    eventBus.emit('door:stateChanged', { entityId: e1, tileX: 0, tileY: 0, isOpen: true });
    const calls0 = (sprites[1]?.clear as ReturnType<typeof vi.fn>).mock.calls.length;
    const calls1 = (sprites[3]?.clear as ReturnType<typeof vi.fn>).mock.calls.length;

    // Only e1's sprite was redrawn after construction draw
    expect(calls0).toBeGreaterThan(calls1);

    void e2; // suppress unused warning
  });

  it('destroy() removes all door sprites from container', () => {
    createDoor(1, 1);
    createDoor(2, 2);
    const renderer = new DoorRenderer(parent, world, eventBus);
    renderer.destroy();
    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(parent.removeChild).toHaveBeenCalledTimes(4); // glow+sprite × 2 doors
  });

  it('destroy() unsubscribes from eventBus (no redraw after destroy)', () => {
    const entity = createDoor(1, 1);
    const renderer = new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ clear: ReturnType<typeof vi.fn> }> }).children;
    // Capture sprite reference BEFORE destroy() removes it from children — [0]=glow, [1]=door sprite
    const sprite = sprites[1] as { clear: ReturnType<typeof vi.fn> };
    renderer.destroy();
    const callsAfterDestroy = sprite.clear.mock.calls.length;

    eventBus.emit('door:stateChanged', { entityId: entity, tileX: 1, tileY: 1, isOpen: true });

    // No additional clear calls after destroy (unsubscribed)
    expect(sprite.clear.mock.calls.length).toBe(callsAfterDestroy);
  });

  it('HP bar drawn when door has taken damage', () => {
    createDoor(1, 1, 40, false); // half HP
    new DoorRenderer(parent, world, eventBus);
    // rect is called for background + fill — just ensure it was called (HP bar uses rect)
    const sprites = (parent as unknown as { children: Array<{ rect: ReturnType<typeof vi.fn> }> }).children;
    // rect calls: panel + rail top + rail bottom + hp bar bg + hp bar fill = at least 5
    expect((sprites[1]?.rect as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(3);
  });

  it('HP bar NOT drawn when door is at full HP (fewer rect calls than damaged)', () => {
    createDoor(1, 1, 80, false); // full HP
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ rect: ReturnType<typeof vi.fn> }> }).children;
    const fullHpRectCalls = (sprites[1]?.rect as ReturnType<typeof vi.fn>).mock.calls.length;

    resetAllComponentStores();
    const parent2 = new Container();
    world = new World();
    world.registerStore(DoorStore);
    createDoor(1, 1, 40, false); // damaged — HP bar expected
    new DoorRenderer(parent2, world, eventBus);
    const sprites2 = (parent2 as unknown as { children: Array<{ rect: ReturnType<typeof vi.fn> }> }).children;
    const damagedRectCalls = (sprites2[1]?.rect as ReturnType<typeof vi.fn>).mock.calls.length;

    // Damaged door draws HP bar (2 extra rect calls for bg + fill)
    expect(damagedRectCalls).toBe(fullHpRectCalls + 2);
  });

  it('draws crack lines at medium damage (33-65% HP)', () => {
    createDoor(1, 1, 40, false); // 50% HP = medium damage
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ lineTo: ReturnType<typeof vi.fn> }> }).children;
    // Medium damage: grain lines + 2 crack lines = more lineTo calls than undamaged
    const lineToCount = (sprites[1]?.lineTo as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(lineToCount).toBeGreaterThanOrEqual(5); // 3 grain + 2 cracks
  });

  it('draws more crack lines at heavy damage (< 33% HP)', () => {
    createDoor(1, 1, 20, false); // 25% HP = heavy damage
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ lineTo: ReturnType<typeof vi.fn> }> }).children;
    // Heavy damage: grain + medium cracks + heavy cracks
    const lineToCount = (sprites[1]?.lineTo as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(lineToCount).toBeGreaterThanOrEqual(7); // 3 grain + 2 medium + 2 heavy
  });

  it('redraws on door:damaged event', () => {
    const entity = createDoor(2, 2, 80, false);
    new DoorRenderer(parent, world, eventBus);
    const sprites = (parent as unknown as { children: Array<{ clear: ReturnType<typeof vi.fn> }> }).children;
    const callsBefore = (sprites[1]?.clear as ReturnType<typeof vi.fn>).mock.calls.length;

    eventBus.emit('door:damaged', { entityId: entity, tileX: 2, tileY: 2, currentHp: 40, maxHp: 80 });

    expect((sprites[1]?.clear as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(callsBefore);
  });

  it('update(dt, x, y) shows [E] when player is near a door', () => {
    createDoor(5, 5);
    const renderer = new DoorRenderer(parent, world, eventBus);
    const children = (parent as unknown as { children: Array<{ visible: boolean | undefined; clear: ReturnType<typeof vi.fn> }> }).children;
    // prompt gfx is second-to-last child (glow + sprite per door, then promptGfx, promptLabel)
    // Use === false (not !c.visible) to skip MockGraphics instances with no visible property (undefined)
    const promptGfx = children.find(c => c.visible === false);

    // Player right next to door center
    renderer.update(16, 5 * TILE_SIZE + TILE_SIZE / 2, 5 * TILE_SIZE + TILE_SIZE / 2);
    // prompt should now be visible
    expect(promptGfx?.visible).toBe(true);
  });

  it('update(dt, x, y) hides [E] when player is far from all doors', () => {
    createDoor(5, 5);
    const renderer = new DoorRenderer(parent, world, eventBus);
    const children = (parent as unknown as { children: Array<{ visible: boolean | undefined }> }).children;
    const promptGfx = children.find(c => c.visible === false);

    // Player very far away
    renderer.update(16, 0, 0);
    expect(promptGfx?.visible).toBe(false);
  });
});
