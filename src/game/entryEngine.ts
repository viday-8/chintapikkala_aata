/**
 * Entry rules (PRD 6.3).
 *
 * Power throws (5, 6, 7, 11, 14) can draw coins from the home semicircle onto the home
 * place (the player's entry cell), or move a coin on the board. A power throw gives another throw.
 * Confirmed: 11 draws two coins, 14 draws three.
 * Assumed (not yet confirmed): 5, 6, 7 draw one coin each.
 * Special case (move engine): with only one coin left at home, 11 or 14 brings it out and
 * moves it to the nearest X cell on the track.
 */
export const DEFAULT_ENTRY_COUNTS: Readonly<Record<number, number>> = {
  5: 1,
  6: 1,
  7: 1,
  11: 2,
  14: 3,
};

export interface EntryPolicy {
  /** How many coins an entry throw draws, keyed by throw value. */
  entryCounts: Readonly<Record<number, number>>;
  /**
   * When true, an entry throw must draw before any other move. Off by default: the owner
   * confirmed that entry values can also move coins on the board.
   */
  mustEnterFirst: boolean;
}

export interface ExtraTurnPolicy {
  grantingValues: readonly number[];
}

export const ENTRY_VALUES: readonly number[] = Object.keys(DEFAULT_ENTRY_COUNTS).map(Number);

export const DEFAULT_ENTRY_POLICY: EntryPolicy = {
  entryCounts: DEFAULT_ENTRY_COUNTS,
  // Power numbers must draw coins while any are still at home (owner's rule).
  mustEnterFirst: true,
};

/**
 * Confirmed by the owner: a power throw (5, 6, 7, 11, 14) gives another throw, and so
 * does a capture. The capture part is handled in the game engine.
 */
export const DEFAULT_EXTRA_TURN_POLICY: ExtraTurnPolicy = { grantingValues: [5, 6, 7, 11, 14] };

export function entryCountFor(value: number, policy: EntryPolicy): number {
  return policy.entryCounts[value] ?? 0;
}

export function canEnterWith(value: number, policy: EntryPolicy): boolean {
  return entryCountFor(value, policy) > 0;
}

export function grantsExtraTurn(value: number, policy: ExtraTurnPolicy): boolean {
  return policy.grantingValues.includes(value);
}
