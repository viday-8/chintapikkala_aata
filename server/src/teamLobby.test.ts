import { RoomCore } from './roomCore';

function lobbyRoom(players: number, teamSize: number, teamMode: boolean) {
  return RoomCore.create({
    roomId: 'LOBBY1',
    totalSeats: 2,
    humanCount: 2,
    names: [],
    botLevel: 'mixed',
    teamMode: false,
    lobby: { players, teamSize, teamMode },
  });
}

describe('Online board screen (lobby)', () => {
  it('players join in order; the first to join is the host (player 0)', () => {
    const room = lobbyRoom(3, 2, true);
    const a = room.join(undefined, 'Ann');
    const b = room.join(undefined, 'Bob');
    expect(a.ok && a.seat).toBe(0);
    expect(b.ok && b.seat).toBe(1);
    expect(room.lobbyView()?.players[0].name).toBe('Ann');
    expect(room.lobbyView()?.host).toBe(0);
  });

  it('a player moves only themselves to another team; the host cannot move others', () => {
    const room = lobbyRoom(3, 2, true);
    const host = room.join(undefined, 'Ann');
    const other = room.join(undefined, 'Bob');
    if (!host.ok || !other.ok) throw new Error('join failed');
    expect(room.moveInLobby(host.token, 1, 2).ok).toBe(false); // host cannot move Bob
    expect(room.moveInLobby(other.token, 1, 2).ok).toBe(true); // Bob moves himself into team 3
    expect(room.lobbyView()?.players[1].slot).toBe(2);
  });

  it('a full team refuses another player', () => {
    const room = lobbyRoom(4, 2, true);
    const a = room.join(undefined, 'Ann');
    if (!a.ok) throw new Error('join failed');
    expect(room.moveInLobby(a.token, 0, 1).ok).toBe(false); // team 2 (players 2 and 3) is full
  });

  it('the host starts with the players who have joined; only the host can', () => {
    const room = lobbyRoom(4, 2, true);
    const ann = room.join(undefined, 'Ann');
    const bob = room.join(undefined, 'Bob');
    const cy = room.join(undefined, 'Cy');
    if (!ann.ok || !bob.ok || !cy.ok) throw new Error('join failed');
    expect(room.startGame(bob.token).ok).toBe(false); // not the host
    expect(room.startGame(ann.token).ok).toBe(true); // 3 of 4 joined: teams [Ann, Bob] and [Cy]
    expect(room.lobbyView()?.started).toBe(true);
    expect(room.state().config.seats.map((s) => s.name)).toEqual(['Team 1', 'Team 2']);
    expect(room.state().config.teamMode).toBe(true);
    expect(room.seatOfPlayer(1)).toBe(0); // Bob plays from his team's seat
    expect(room.seatOfPlayer(2)).toBe(1);
    expect(room.seatOfPlayer(3)).toBeUndefined(); // Di never joined: no seat
  });

  it('a Team Up game needs two teams with players', () => {
    const room = lobbyRoom(4, 2, true);
    const ann = room.join(undefined, 'Ann');
    const bob = room.join(undefined, 'Bob');
    if (!ann.ok || !bob.ok) throw new Error('join failed');
    // Ann and Bob are both in team 1: only one team has players.
    expect(room.startGame(ann.token).ok).toBe(false);
  });

  it('a standard room starts with the joined players, each with their own seat named after them', () => {
    const room = lobbyRoom(3, 1, false);
    const ann = room.join(undefined, 'Ann');
    const bob = room.join(undefined, 'Bob');
    if (!ann.ok || !bob.ok) throw new Error('join failed');
    expect(room.startGame(ann.token).ok).toBe(true);
    expect(room.state().config.seats.map((s) => s.name)).toEqual(['Ann', 'Bob']);
    expect(room.state().config.teamMode).toBe(false);
  });

  it('a room cannot start with one player', () => {
    const room = lobbyRoom(2, 1, false);
    const ann = room.join(undefined, 'Ann');
    if (!ann.ok) throw new Error('join failed');
    expect(room.startGame(ann.token).ok).toBe(false);
  });

  it('a team layout that does not fit is refused', () => {
    expect(() => lobbyRoom(5, 1, true)).toThrow();
  });
});

describe('Online Team Up: teammates take turns', () => {
  it('a teammate whose turn it is not is refused', () => {
    const room = lobbyRoom(4, 2, true);
    const ann = room.join(undefined, 'Ann');
    const bob = room.join(undefined, 'Bob');
    const cy = room.join(undefined, 'Cy');
    const di = room.join(undefined, 'Di');
    if (!ann.ok || !bob.ok || !cy.ok || !di.ok) throw new Error('join failed');
    expect(room.startGame(ann.token).ok).toBe(true);
    const throwBy = (token: string) => room.actionFor(token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: [] } });
    // Team 1 is Ann and Bob. Ann goes first: Bob is refused.
    const early = throwBy(bob.token);
    expect(early.ok).toBe(false);
    expect(!early.ok && early.error).toMatch(/Ann/);
  });
});
