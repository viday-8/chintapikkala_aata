import type { BoardSeat } from '../Board';
import { isSafeCell, HOME_SIDE_TURNS } from '../../game/boardConfig';
import { routeOfSeat } from '../../game/boardState';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from '../../game/entryEngine';
import { createGame } from '../../game/gameEngine';
import { buildSeats } from '../../game/playerConfig';
import type { SeedFace } from '../../game/seedEngine';
import type { Coin, GameConfig, GameState } from '../../game/types';
import { normaliseTurns } from '../../game/coords';

/* Shared by the Practice screen, the How to play session and the Rules demos: a two-player game on the real board and engine. */

export const TUTORIAL_CONFIG: GameConfig = {
  seats: buildSeats({ totalSeats: 2, humanCount: 2, names: ['You', 'Opponent'], botLevel: 'mixed', teamMode: false }),
  entryPolicy: DEFAULT_ENTRY_POLICY,
  extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
  allowTestThrows: true,
  passDevice: false,
  teamMode: false,
};

export const ME = 0;
export const BOARD_SEATS: BoardSeat[] = TUTORIAL_CONFIG.seats.map((s) => ({ seat: s.seat, name: s.name, side: s.side }));
/** Quarter turns that bring your home to the bottom, as in a real game. */
export const TURNS = normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[TUTORIAL_CONFIG.seats[ME].side]);
export const MY_ROUTE = routeOfSeat(TUTORIAL_CONFIG, ME);
export const OPP_ROUTE = routeOfSeat(TUTORIAL_CONFIG, 1);

/** A game where you must use the given numbers, with some coins placed where the lesson needs them. */
export function scene(place: (coins: Coin[]) => Coin[], pending: number[], kills = 0): GameState {
  const base = createGame(TUTORIAL_CONFIG);
  return { ...base, captures: [kills, 0], coins: place(base.coins), phase: 'AWAIT_MOVE', pending, turnThrows: pending, rolling: false };
}

export const onTrack = (coins: Coin[], id: string, pathIndex: number): Coin[] =>
  coins.map((c) => (c.id === id ? { ...c, state: 'ON_BOARD' as const, pathIndex, everDrawn: true } : c));

/** Your index of the first safe (X) cell from `from` on. */
export const safeIndex = (from: number) => MY_ROUTE.findIndex((id, i) => i >= from && isSafeCell(id));
/** Your index of the first ordinary cell from `from` on. */
export const plainIndex = (from: number) => MY_ROUTE.findIndex((id, i) => i >= from && !isSafeCell(id));

/** Seven seed faces that score `value` (cream faces: 2 to 7 count themselves, 1 is 11, none is 14). */
export function facesFor(value: number): SeedFace[] {
  const bright = value === 14 ? 0 : value === 11 ? 1 : value;
  const faces: SeedFace[] = Array.from({ length: 7 }, (_, i) => (i < bright ? 'bright' : 'dark'));
  for (let i = faces.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [faces[i], faces[j]] = [faces[j], faces[i]];
  }
  return faces;
}
