import { HOME_SIDES, type HomeSide } from './boardConfig';

export type SeatKind = 'human' | 'bot';
/** 'mixed' is the default: priority rules first, then the Hard safety-and-progress scoring. */
export type BotLevel = 'easy' | 'normal' | 'hard' | 'mixed';
export type SeatCount = 2 | 3 | 4;

export const COINS_PER_SEAT = 7;
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard', 'mixed'];

/**
 * Home sides used for each seat count (PRD section 4.2 asks for a documented,
 * consistent allocation). Seat 1 is always the top home.
 * PENDING GATE G4: the owner should confirm this allocation.
 */
export const SEAT_SIDES: Readonly<Record<SeatCount, readonly HomeSide[]>> = {
  2: ['top', 'bottom'],
  3: ['top', 'right', 'bottom'],
  4: HOME_SIDES,
};

export const SEAT_COLORS: readonly string[] = ['#b03a2e', '#1f618d', '#1e8449', '#b9770e'];

const STANDARD_COLORS = ['#b03a2e', '#1f618d', '#1e8449', '#b9770e'];
/** Colours that stay apart for people with red-green or blue-yellow colour blindness (Okabe-Ito). */
const COLOUR_BLIND_COLORS = ['#d55e00', '#0072b2', '#009e73', '#cc79a7'];

/** Switches the four seat colours to the colour-blind-safe set (or back). Coins also keep a different shape per seat. */
export function setColourBlindPalette(on: boolean): void {
  (SEAT_COLORS as string[]).splice(0, 4, ...(on ? COLOUR_BLIND_COLORS : STANDARD_COLORS));
}

export interface SeatConfig {
  seat: number; // 0-based index into the turn order
  name: string;
  kind: SeatKind;
  botLevel: BotLevel;
  side: HomeSide;
  teamId: string | null;
  /** Team Up: the names of the players in this team, shown stacked on the team's card. */
  members?: string[];
  /** Team Up: the player numbers behind `members`, in the same order (used to tell whose turn it is within the team). */
  memberIds?: number[];
}

export interface SetupRequest {
  totalSeats: SeatCount;
  humanCount: number;
  names: string[];
  botLevel: BotLevel;
  teamMode: boolean;
}

export function botCountFor(totalSeats: number, humanCount: number): number {
  if (!Number.isInteger(humanCount) || humanCount < 1 || humanCount > totalSeats) {
    throw new Error(`Human players must be between 1 and ${totalSeats}.`);
  }
  return totalSeats - humanCount;
}

/** Longest name a player can type. */
export const MAX_NAME_LENGTH = 16;

/** A typed name, tidied: single spaces, trimmed, and at most MAX_NAME_LENGTH characters. */
export function cleanPlayerName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

export function defaultSeatName(seat: number, kind: SeatKind): string {
  return kind === 'bot' ? `Bot ${seat + 1}` : `Player ${seat + 1}`;
}

export function validateSetup(req: SetupRequest): string[] {
  const problems: string[] = [];
  if (![2, 3, 4].includes(req.totalSeats)) problems.push('Total seats must be 2, 3 or 4.');
  if (req.humanCount < 1 || req.humanCount > req.totalSeats) {
    problems.push(`Human players must be between 1 and ${req.totalSeats}.`);
  }
  if (!BOT_LEVELS.includes(req.botLevel)) problems.push('Unknown bot level.');
  if (req.teamMode) {
    problems.push('Team Up games are set up with the team layout (see teamSeats.ts).');
  }
  return problems;
}

/** Humans take the first seats. Bots fill the rest. */
export function buildSeats(req: SetupRequest): SeatConfig[] {
  const problems = validateSetup(req);
  if (problems.length) throw new Error(problems.join(' '));
  const sides = SEAT_SIDES[req.totalSeats];
  return sides.map((side, seat) => {
    const kind: SeatKind = seat < req.humanCount ? 'human' : 'bot';
    const typed = (req.names[seat] ?? '').trim();
    return {
      seat,
      name: typed || defaultSeatName(seat, kind),
      kind,
      botLevel: req.botLevel,
      side,
      teamId: req.teamMode ? (seat % 2 === 0 ? 'A' : 'B') : null,
    };
  });
}
