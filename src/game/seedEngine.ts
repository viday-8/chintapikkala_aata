/**
 * Seven tamarind seeds, each with a bright or dark side (PRD section 6.2).
 */
export type SeedFace = 'bright' | 'dark';

export const SEED_COUNT = 7;
/** Throw kinds, from the owner: normal 2, 3, 4 and power 5, 6, 7, 11, 14. */
export const NORMAL_THROWS: readonly number[] = [2, 3, 4];
export const POWER_THROWS: readonly number[] = [5, 6, 7, 11, 14];

/**
 * Confirmed by the owner (gate G2). The score is the number of CREAM ("bright") faces:
 *   0 cream → 14, 1 → 11, 2 → 2, 3 → 3, 4 → 4, 5 → 5, 6 → 6, 7 → 7.
 * Every combination of seven seeds has a score, so there are no unmapped results.
 */
export const SCORE_MAPPING: Readonly<Record<number, number>> = {
  0: 14,
  1: 11,
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
};

/** Every value the seeds can produce. */
export const THROW_VALUES: readonly number[] = [...new Set(Object.values(SCORE_MAPPING))].sort((a, b) => a - b);
export const MIN_THROW = Math.min(...THROW_VALUES);
export const MAX_THROW = Math.max(...THROW_VALUES);

export function throwKind(value: number): 'normal' | 'power' | null {
  if (NORMAL_THROWS.includes(value)) return 'normal';
  if (POWER_THROWS.includes(value)) return 'power';
  return null;
}

/** Faces are true for a bright (cream) seed. */
export function rollSeeds(rand: () => number = Math.random): SeedFace[] {
  return Array.from({ length: SEED_COUNT }, () => (rand() < 0.5 ? 'bright' : 'dark'));
}

export function brightCount(faces: readonly SeedFace[]): number {
  return faces.filter((f) => f === 'bright').length;
}

export function isValidSeedResult(faces: readonly SeedFace[]): boolean {
  return faces.length === SEED_COUNT && faces.every((f) => f === 'bright' || f === 'dark');
}

/** Returns the score, or null when the combination has no confirmed score. */
export function scoreSeeds(
  faces: readonly SeedFace[],
  mapping: Readonly<Record<number, number>> = SCORE_MAPPING,
): number | null {
  if (!isValidSeedResult(faces)) {
    throw new Error(`A seed result needs exactly ${SEED_COUNT} faces.`);
  }
  const score = mapping[brightCount(faces)];
  return score === undefined ? null : score;
}

/**
 * A random throw, uniform over the allowed values. Placeholder until the real
 * seed-to-throw mapping is confirmed (gate G2).
 */
export function rollThrowValue(rand: () => number = Math.random): number {
  const index = Math.min(THROW_VALUES.length - 1, Math.floor(rand() * THROW_VALUES.length));
  return THROW_VALUES[index];
}

export function isThrowValue(value: number): boolean {
  return THROW_VALUES.includes(value);
}
