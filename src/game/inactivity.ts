/** A game in progress is closed after this long with nobody doing anything (pass and play, and online rooms). */
export const INACTIVE_MS = 2 * 60 * 1000;
/** A paused game is kept longer, but not forever. */
export const PAUSED_MAX_MS = 10 * 60 * 1000;
