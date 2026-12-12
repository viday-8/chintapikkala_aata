import { flushSync } from 'react-dom';

/**
 * Runs a screen change inside a View Transition, so the board can grow from its setup size
 * to its game size. Where the browser has no View Transitions, or the user prefers reduced
 * motion, the change happens at once.
 */
/**
 * How a screen change moves, so depth reads correctly:
 *   forward   : deeper in. The old screen drifts away to the left, the new one glides in from the right,
 *               and the background moves more slowly than either (parallax).
 *   back      : the same, mirrored.
 *   game      : into a game. The table pushes in: the old screen recedes, the game comes up from the front.
 *   game-exit : out of a game. The reverse of that push.
 *   fade      : a plain cross-fade.
 */
export type NavKind = 'forward' | 'back' | 'game' | 'game-exit' | 'fade';

const DEPTH: Record<string, number> = { home: 0, teamup: 2, teamonline: 2, lobby: 2, practice: 2 };

/** The kind of movement for going from one screen to another. */
export function navKind(from: string, to: string): NavKind {
  if (from === to) return 'fade';
  if (to === 'game') return 'game';
  if (from === 'game') return 'game-exit';
  const a = DEPTH[from] ?? 1;
  const b = DEPTH[to] ?? 1;
  return b < a ? 'back' : 'forward';
}

export function withViewTransition(update: () => void, kind: NavKind = 'fade'): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  const reduce = typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  const root = document.documentElement;
  root.dataset.nav = kind;
  const transition = doc.startViewTransition(() => flushSync(update)) as
    | { ready?: Promise<unknown>; finished?: Promise<unknown>; updateCallbackDone?: Promise<unknown> }
    | undefined;
  // A transition that is cut short by the next screen change is normal, not an error.
  transition?.finished?.then(() => delete root.dataset.nav, () => delete root.dataset.nav);
  for (const promise of [transition?.ready, transition?.finished, transition?.updateCallbackDone]) promise?.catch(() => {});
}

/** Pause that lets the setup controls slide away before the screen changes. */
export const SETUP_EXIT_MS = 420;
/** Pause that lets the game's seats and menu fade out before the screen changes. */
export const GAME_EXIT_MS = 420;
