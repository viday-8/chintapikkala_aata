import { applyAction, createGame } from './gameEngine';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from './entryEngine';
import { activeMemberIndex, buildTeamSeats } from './teamSeats';
import type { GameState } from './types';

function teamGame(): GameState {
  // Team 1: players 0 and 1. Team 2: players 2 and 3.
  const layout = { teamSize: 2, slots: [[0, 1], [2, 3], [], []] };
  return createGame({
    seats: buildTeamSeats(layout),
    entryPolicy: DEFAULT_ENTRY_POLICY,
    extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
    allowTestThrows: true,
    passDevice: true,
    teamMode: true,
  });
}

/** Whose turn it is, as a player number. */
function playerToAct(g: GameState): number {
  const seat = g.config.seats[g.currentSeat];
  return seat.memberIds![activeMemberIndex(seat, g.teamTurns, g.currentSeat)];
}

/** A 2 with every coin at home has no move, so the turn ends at once. */
function passTurn(g: GameState): GameState {
  const r = applyAction(g, { type: 'THROW', seat: g.currentSeat, source: { kind: 'test', value: 2 } });
  if (!r.ok) throw new Error(r.error);
  let s = r.state;
  if (s.phase === 'PASS_DEVICE') {
    const a = applyAction(s, { type: 'ACK_PASS', seat: s.passTo ?? s.currentSeat });
    if (!a.ok) throw new Error(a.error);
    s = a.state;
  }
  return s;
}

describe('Team Up: the members of each team take turns in order', () => {
  it('two teams of two play P1, P3, P2, P4, then P1 again', () => {
    let g = teamGame();
    const order: number[] = [];
    for (let i = 0; i < 6; i++) {
      order.push(playerToAct(g) + 1);
      g = passTurn(g);
    }
    expect(order).toEqual([1, 3, 2, 4, 1, 3]);
  });
});
