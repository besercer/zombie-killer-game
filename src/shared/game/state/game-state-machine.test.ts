import { EventBus } from '@shared/game/events/event-bus';
import type { GameState } from '@shared/types/game-state';
import { describe, expect, it, vi } from 'vitest';

import { GameStateMachine } from './game-state-machine';

describe('GameStateMachine', () => {
  it('starts in MAIN_MENU state', () => {
    const sm = new GameStateMachine();
    expect(sm.state).toBe('MAIN_MENU');
  });

  it('isPaused is true in MAIN_MENU', () => {
    const sm = new GameStateMachine();
    expect(sm.isPaused).toBe(true);
  });

  it('transitions MAIN_MENU → IN_GAME on startGame()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    expect(sm.state).toBe('IN_GAME');
    expect(sm.isPaused).toBe(false);
  });

  it('transitions IN_GAME → PAUSED on pause()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.pause();
    expect(sm.state).toBe('PAUSED');
    expect(sm.isPaused).toBe(true);
  });

  it('transitions PAUSED → IN_GAME on resume()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.pause();
    sm.resume();
    expect(sm.state).toBe('IN_GAME');
  });

  it('transitions PAUSED → MAIN_MENU on quitToMenu()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.pause();
    sm.quitToMenu();
    expect(sm.state).toBe('MAIN_MENU');
  });

  it('transitions IN_GAME → GAME_OVER on gameOver()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.gameOver();
    expect(sm.state).toBe('GAME_OVER');
    expect(sm.isPaused).toBe(true);
  });

  it('transitions GAME_OVER → IN_GAME on startGame()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.gameOver();
    sm.startGame();
    expect(sm.state).toBe('IN_GAME');
  });

  it('transitions GAME_OVER → MAIN_MENU on quitToMenu()', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.gameOver();
    sm.quitToMenu();
    expect(sm.state).toBe('MAIN_MENU');
  });

  it('togglePause: IN_GAME → PAUSED → IN_GAME', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.togglePause();
    expect(sm.state).toBe('PAUSED');
    sm.togglePause();
    expect(sm.state).toBe('IN_GAME');
  });

  it('ignores invalid transitions', () => {
    const sm = new GameStateMachine();
    // Cannot pause from MAIN_MENU
    sm.pause();
    expect(sm.state).toBe('MAIN_MENU');
    // Cannot resume from MAIN_MENU
    sm.resume();
    expect(sm.state).toBe('MAIN_MENU');
    // Cannot game over from MAIN_MENU
    sm.gameOver();
    expect(sm.state).toBe('MAIN_MENU');
  });

  it('ignores ESC (togglePause) in MAIN_MENU', () => {
    const sm = new GameStateMachine();
    sm.togglePause();
    expect(sm.state).toBe('MAIN_MENU');
  });

  it('ignores ESC (togglePause) in GAME_OVER', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.gameOver();
    sm.togglePause();
    expect(sm.state).toBe('GAME_OVER');
  });

  it('game over has priority over pause', () => {
    const sm = new GameStateMachine();
    sm.startGame();
    sm.pause();
    sm.gameOver();
    expect(sm.state).toBe('GAME_OVER');
  });

  it('emits game:stateChanged event', () => {
    const eventBus = new EventBus();
    const sm = new GameStateMachine(eventBus);
    const cb = vi.fn();
    eventBus.on('game:stateChanged', cb);

    sm.startGame();
    expect(cb).toHaveBeenCalledWith({ newState: 'IN_GAME', prevState: 'MAIN_MENU' });

    sm.pause();
    expect(cb).toHaveBeenCalledWith({ newState: 'PAUSED', prevState: 'IN_GAME' });

    sm.resume();
    expect(cb).toHaveBeenCalledWith({ newState: 'IN_GAME', prevState: 'PAUSED' });
  });

  it('does not emit event on invalid transition', () => {
    const eventBus = new EventBus();
    const sm = new GameStateMachine(eventBus);
    const cb = vi.fn();
    eventBus.on('game:stateChanged', cb);

    sm.pause(); // Invalid from MAIN_MENU
    expect(cb).not.toHaveBeenCalled();
  });

  it('full lifecycle: MAIN_MENU → play → die → play again → pause → quit', () => {
    const eventBus = new EventBus();
    const sm = new GameStateMachine(eventBus);
    const transitions: Array<[GameState, GameState]> = [];
    eventBus.on('game:stateChanged', ({ newState, prevState }) => {
      transitions.push([prevState, newState]);
    });

    sm.startGame();
    sm.gameOver();
    sm.startGame();
    sm.pause();
    sm.quitToMenu();

    expect(transitions).toEqual([
      ['MAIN_MENU', 'IN_GAME'],
      ['IN_GAME', 'GAME_OVER'],
      ['GAME_OVER', 'IN_GAME'],
      ['IN_GAME', 'PAUSED'],
      ['PAUSED', 'MAIN_MENU'],
    ]);
  });
});
