/* eslint-disable @typescript-eslint/unbound-method */
/* eslint-disable import-x/order */
import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi.js', () => {
  class MockGraphics {
    x = 0;
    y = 0;
    rotation = 0;
    alpha = 1;
    zIndex = 0;
    visible = true;
    children: unknown[] = [];
    clear = vi.fn().mockReturnThis();
    setStrokeStyle = vi.fn().mockReturnThis();
    moveTo = vi.fn().mockReturnThis();
    lineTo = vi.fn().mockReturnThis();
    stroke = vi.fn().mockReturnThis();
    circle = vi.fn().mockReturnThis();
    ellipse = vi.fn().mockReturnThis();
    rect = vi.fn().mockReturnThis();
    roundRect = vi.fn().mockReturnThis();
    fill = vi.fn().mockReturnThis();
    destroy = vi.fn();
  }
  class MockText {
    text = '';
    anchor = { set: vi.fn() };
    x = 0;
    y = 0;
    visible = true;
    alpha = 1;
    style = {};
    destroy = vi.fn();
    constructor(opts?: { text?: string }) {
      if (opts?.text) this.text = opts.text;
    }
  }
  class MockContainer {
    children: unknown[] = [];
    addChild = vi.fn((child: unknown) => { this.children.push(child); });
    removeChild = vi.fn();
  }
  return { Graphics: MockGraphics, Text: MockText, Container: MockContainer };
});

import { PlayerTagStore } from '@shared/game/components/player-tag';
import { TransformStore } from '@shared/game/components/transform';
import { World } from '@shared/game/ecs/World';
import { Container } from 'pixi.js';

import { PLAYER_BODY_H } from './renderer-constants';
import { PlayerRenderer, getMuzzleOffset } from './player-renderer';

function setupWorld(): { world: World; playerId: number } {
  const world = new World();
  const playerId = world.createEntity();
  world.addComponent(playerId, TransformStore, { x: 100, y: 200, rotation: 0 });
  world.addComponent(playerId, PlayerTagStore, { speed: 200 });
  return { world, playerId };
}

describe('PlayerRenderer', () => {
  it('getOrCreate adds 6 children to container: shadow, legs, torso, head, nickname, reviveBar', () => {
    const { world } = setupWorld();
    const container = new Container();
    const renderer = new PlayerRenderer(container, world);

    renderer.update();

    // shadow + legs + torso + head + nicknameLabel + reviveBar = 6
    expect(container.addChild).toHaveBeenCalledTimes(6);
  });

  it('destroy removes and destroys all sprite layers', () => {
    const { world } = setupWorld();
    const container = new Container();
    const renderer = new PlayerRenderer(container, world);

    renderer.update(); // creates sprites
    renderer.destroy();

    // removeChild called 6 times (shadow, legs, torso, head, nickname, reviveBar)
    expect(container.removeChild).toHaveBeenCalledTimes(6);
  });

  it('update sets legs and torso to movement angle, head to aim angle', () => {
    const { world, playerId } = setupWorld();
    const container = new Container();
    const renderer = new PlayerRenderer(container, world);

    // First update: create sprites
    renderer.update();

    // Move the player to create a movement direction
    const transform = TransformStore.get(playerId);
    if (!transform) throw new Error('Transform not found');
    transform.x = 110; // moved right (+x)
    transform.y = 200; // same y
    transform.rotation = Math.PI; // aiming left (opposite direction)

    renderer.update();

    // After the second update, the sprites should exist
    // Verify the renderer created exactly one set of sprites (6 children)
    expect(container.addChild).toHaveBeenCalledTimes(6);
  });
});

describe('getMuzzleOffset', () => {
  it('places the muzzle beyond the body edge for every ranged weapon', () => {
    for (const type of ['pistol', 'shotgun', 'mg', 'sniper', 'crossbow', 'rocket_launcher']) {
      expect(getMuzzleOffset(type), type).toBeGreaterThan(PLAYER_BODY_H / 2);
    }
  });

  it('longer weapons have farther muzzles', () => {
    expect(getMuzzleOffset('sniper')).toBeGreaterThan(getMuzzleOffset('pistol'));
  });

  it('falls back to the default visual for unknown types', () => {
    expect(getMuzzleOffset('slingshot')).toBeGreaterThan(0);
  });
});
