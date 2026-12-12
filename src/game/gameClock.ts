import type { GameState } from './types';

/**
 * The game clock: how long a game has been going, as minutes and seconds. It starts when the game
 * starts and stops when the game is over. It is worked out from two times in the game itself, so
 * every player (and a bug report) sees the same time.
 */
export function gameElapsedMs(state: Pick<GameState, 'startedAt' | 'finishedAt' | 'paused' | 'pausedMs'>, now: number): number {
  if (state.startedAt === undefined) return 0;
  // While paused the clock stands still at the moment of the pause; time already spent paused is left out.
  const end = state.finishedAt ? Date.parse(state.finishedAt) : state.paused ? state.paused.at : now;
  return Math.max(0, (Number.isFinite(end) ? end : now) - state.startedAt - (state.pausedMs ?? 0));
}

/** 65 seconds is "01:05". After an hour the minutes simply go on: "75:03". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function gameSeconds(state: Pick<GameState, 'startedAt' | 'finishedAt' | 'paused' | 'pausedMs'>, now: number): number {
  return Math.round(gameElapsedMs(state, now) / 1000);
}
