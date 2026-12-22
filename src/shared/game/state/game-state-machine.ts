import type { EventBus } from '@shared/game/events/event-bus';
import type { GameState } from '@shared/types/game-state';

/**
 * Top-level game state machine controlling UI overlays and game loop pausing.
 *
 * States: MAIN_MENU → IN_GAME → PAUSED → GAME_OVER
 *
 * Only valid transitions are allowed:
 * - MAIN_MENU → IN_GAME (start game)
 * - IN_GAME → PAUSED (ESC)
 * - IN_GAME → GAME_OVER (all players dead)
 * - PAUSED → IN_GAME (resume)
 * - PAUSED → MAIN_MENU (quit)
 * - GAME_OVER → IN_GAME (play again)
 * - GAME_OVER → MAIN_MENU (quit)
 *
 * @see STORY-7.1
 */
export class GameStateMachine {
  private _state: GameState = 'MAIN_MENU';

  constructor(private readonly eventBus?: EventBus) {}

  get state(): GameState {
    return this._state;
  }

  get isPaused(): boolean {
    return this._state === 'PAUSED' || this._state === 'MAIN_MENU' || this._state === 'GAME_OVER';
  }

  startGame(): void {
    if (this._state !== 'MAIN_MENU' && this._state !== 'GAME_OVER') return;
    this.transition('IN_GAME');
  }

  pause(): void {
    if (this._state !== 'IN_GAME') return;
    this.transition('PAUSED');
  }

  resume(): void {
    if (this._state !== 'PAUSED') return;
    this.transition('IN_GAME');
  }

  quitToMenu(): void {
    if (this._state !== 'PAUSED' && this._state !== 'GAME_OVER') return;
    this.transition('MAIN_MENU');
  }

  gameOver(): void {
    if (this._state !== 'IN_GAME' && this._state !== 'PAUSED') return;
    this.transition('GAME_OVER');
  }

  togglePause(): void {
    if (this._state === 'IN_GAME') {
      this.pause();
    } else if (this._state === 'PAUSED') {
      this.resume();
    }
  }

  private transition(newState: GameState): void {
    const prev = this._state;
    this._state = newState;
    this.eventBus?.emit('game:stateChanged', { newState, prevState: prev });
  }
}
