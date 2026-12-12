import { SEAT_SIDES, type BotLevel, type SeatConfig } from './playerConfig';
import { TEAM_SLOTS, type TeamLayout } from './teamLayout';

/**
 * Team Up in the game engine. Each team that has players is one seat: it shares one set of seven
 * coins, takes one turn at a time, and wins as one team (confirmed team rules). The teams in use
 * take the seats in order, so a team with no players has no seat.
 */
export interface TeamSeating {
  /** For each seat, the team slot (0 to 3) it belongs to. */
  slotOfSeat: number[];
  /** For each team slot, its seat, or -1 when the slot has no players. */
  seatOfSlot: number[];
}

export function teamSeating(layout: TeamLayout): TeamSeating {
  const slotOfSeat: number[] = [];
  const seatOfSlot: number[] = Array.from({ length: TEAM_SLOTS }, () => -1);
  layout.slots.forEach((members, slot) => {
    if (members.length === 0) return;
    seatOfSlot[slot] = slotOfSeat.length;
    slotOfSeat.push(slot);
  });
  return { slotOfSeat, seatOfSlot };
}

/** Seats for a Team Up game: one human seat per team in use. At least two teams are needed. */
export function buildTeamSeats(layout: TeamLayout, botLevel: BotLevel = 'mixed', nameOf: (player: number) => string = (p) => `Player ${p + 1}`): SeatConfig[] {
  const { slotOfSeat } = teamSeating(layout);
  if (slotOfSeat.length < 2) throw new Error('A Team Up game needs at least two teams with players.');
  const sides = SEAT_SIDES[slotOfSeat.length as 2 | 3 | 4];
  return slotOfSeat.map((slot, seat) => ({
    seat,
    name: `Team ${slot + 1}`,
    kind: 'human' as const,
    botLevel,
    side: sides[seat],
    teamId: `T${slot + 1}`,
    members: layout.slots[slot].map(nameOf),
    memberIds: [...layout.slots[slot]],
  }));
}

/**
 * Seats for a room that starts with the players who have joined. Team Up: one seat per team with
 * a joined player. Standard: one seat per joined player, named after them. Players who have not
 * joined take no seat. At least two seats are needed.
 */
export function buildLobbySeats(
  layout: TeamLayout,
  joined: ReadonlySet<number>,
  teamMode: boolean,
  namesOf: (player: number) => string,
  botLevel: BotLevel = 'mixed',
): SeatConfig[] {
  const present: TeamLayout = { teamSize: layout.teamSize, slots: layout.slots.map((s) => s.filter((p) => joined.has(p))) };
  const { slotOfSeat } = teamSeating(present);
  if (slotOfSeat.length < 2) throw new Error('A game needs at least two players or two teams with players.');
  const sides = SEAT_SIDES[slotOfSeat.length as 2 | 3 | 4];
  return slotOfSeat.map((slot, seat) => {
    const members = present.slots[slot];
    const name = teamMode ? `Team ${slot + 1}` : namesOf(members[0]);
    return {
      seat,
      name,
      kind: 'human' as const,
      botLevel,
      side: sides[seat],
      teamId: teamMode ? `T${slot + 1}` : null,
      ...(teamMode ? { members: members.map(namesOf), memberIds: [...members] } : {}),
    };
  });
}

/**
 * Team Up turn order within a team. Each team takes one turn at a time, and its members take turns in
 * order: with two teams of two, the turns go P1 (team A), P3 (team B), P2 (team A), P4 (team B), P1 again.
 * Returns the index (into the team's members) of the member who plays the seat's current or next turn.
 */
export function activeMemberIndex(seat: Pick<SeatConfig, 'members'>, teamTurns: readonly number[] | undefined, seatIndex: number): number {
  const n = seat.members?.length ?? 0;
  if (n < 2) return 0;
  return (teamTurns?.[seatIndex] ?? 0) % n;
}
