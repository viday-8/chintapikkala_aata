import type { EntryPolicy, ExtraTurnPolicy } from './entryEngine';
import type { SeatConfig } from './playerConfig';
import type { SeedFace } from './seedEngine';

export type CoinState = 'HOME' | 'ON_BOARD' | 'FINISHED';

export interface Coin {
  id: string;
  seat: number;
  state: CoinState;
  /** -1 in home, 0..LAST_TRACK_INDEX on the track, FINISHED_INDEX at the centre. */
  pathIndex: number;
  /** True once this coin has been drawn out of home at least once (stays true after a kill sends it home). */
  everDrawn?: boolean;
}

/** Recognition earned during a game (see badges.ts). */
export type BadgeId = 'first-draw' | 'first-kill' | 'first-pivot' | 'first-centre' | 'revenge';

export interface BadgeAward {
  id: BadgeId;
  seat: number;
  /** The turn it was earned on. */
  turn: number;
}

export type Phase = 'AWAIT_THROW' | 'AWAIT_MOVE' | 'PASS_DEVICE' | 'GAME_OVER';

export type ThrowSource =
  | { kind: 'random' }
  | { kind: 'seeds'; faces: SeedFace[] }
  | { kind: 'test'; value: number };

export interface ThrowResult {
  value: number;
  faces: SeedFace[] | null;
  source: 'random' | 'seeds' | 'test';
  /** The seat that threw (for display). */
  seat?: number;
  /**
   * Identifies this throw. Each throw has its own id, so the screen can tell a new throw from
   * the same throw arriving again in a later state (online updates are new objects each time).
   */
  id?: number;
}

/** Per-seat totals, in seat order. */
export interface GameStats {
  throws: number[];
  /** Power throws (a number that gives another throw). */
  powers: number[];
  /** Coins this seat lost to a kill. */
  lost: number[];
}

export interface LogEntry {
  text: string;
  seat: number | null;
  /** The rule this message applies (see rules.ts). */
  rule?: number;
}

export interface GameConfig {
  seats: SeatConfig[];
  entryPolicy: EntryPolicy;
  extraTurnPolicy: ExtraTurnPolicy;
  /** Test mode: lets a tester pick the throw value manually. */
  allowTestThrows: boolean;
  /** Show the pass-device screen between human turns (local play only). */
  passDevice: boolean;
  /** Team Up. Gameplay rules are pending, so this must stay false to start a game. */
  /** Team Up game: each seat is a team, and the seats take turns on one device or in one room. */
  teamMode: boolean;
}

export interface GameState {
  config: GameConfig;
  coins: Coin[];
  currentSeat: number;
  phase: Phase;
  /** The most recent throw (for display). */
  lastThrow: ThrowResult | null;
  /** Every throw this turn, in order (for display). */
  turnThrows: number[];
  /** Throws not yet used this turn, in order. The head is the next number to move with. */
  pending: number[];
  /** True while the player is still throwing (a power throw gives another throw). */
  rolling: boolean;
  /** A capture owes the player one more throw, after the queued numbers are used. */
  owed: boolean;
  /** The current throw is a kill throw: it was earned by a capture, not by a power number. */
  killThrow: boolean;
  captures: number[];
  /** Who has killed whose coins: kills[a][b] is how many of b's coins a has killed. Missing in older saves. */
  kills?: number[][];
  /** One-shot revenge chances: revengeReady[a][b] means seat a may avenge a kill by seat b. */
  revengeReady?: boolean[][];
  /** Badges earned so far in this game. Missing in older saves: treat as none. */
  badges?: BadgeAward[];
  /**
   * Coins each seat has brought into the pivot so far, counted by entry (a coin still inside, or already
   * at the centre, both count). Missing in older saves: treat as 0.
   */
  pivotEntries?: number[];
  /** When the game started (milliseconds). The game clock counts from here. Missing in older saves. */
  startedAt?: number;
  finishedAt: string | null;
  /** The seat that finished first (placings[0]). Null until the game is over. */
  winner: number | null;
  /**
   * Seats in finishing order: 1st, 2nd, and so on. A seat is added when all its coins reach the
   * centre. When one seat is left, it is added last. Missing in older saves: treat as [].
   */
  placings?: number[];
  /** Running totals for the game-over awards. Missing in older saves: treat as all zero. */
  stats?: GameStats;
  passTo: number | null;
  lastHumanSeat: number | null;
  turnNumber: number;
  /** Team Up: how many turns each seat (team) has finished. Its members take turns in order. Missing in older saves: 0. */
  teamTurns?: number[];
  /** Set while the game is paused: who paused it and when (milliseconds). No throws or moves are accepted. */
  paused?: { by: string; at: number } | null;
  /** Total time the game has spent paused so far (milliseconds), so the game clock skips it. */
  pausedMs?: number;
  /** Online: seats whose last throw was made by the game for them (they were away). Cleared when they throw themselves. */
  autoSeats?: number[];
  /** Increases on every accepted action. Used to reject stale online moves. */
  version: number;
  log: LogEntry[];
}

/** An action as sent by a client. The seat is filled in by the engine caller. */
export type ClientAction =
  | { type: 'THROW'; source: ThrowSource; /** The game threw for a player who did not (online). */ auto?: boolean }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'MOVE'; coinId: string; value?: number }
  | { type: 'ENTER'; value?: number }
  | { type: 'ACK_PASS' }
  | { type: 'TEST_FINISH_COIN'; coinId: string };

export type GameAction = ClientAction & { seat: number };

export interface Move {
  coinId: string;
  seat: number;
  from: number;
  to: number;
  destinationId: string;
  enters: boolean;
  finishes: boolean;
  capturedCoinId: string | null;
  /** Set on a draw move: the home coins that come out onto the home place. */
  draws?: string[];
  /** The thrown number this move uses. */
  value?: number;
}

export type ApplyResult =
  | { ok: true; state: GameState }
  | { ok: false; error: string };
