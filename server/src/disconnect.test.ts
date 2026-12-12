import { RoomCore } from './roomCore';

function room3() {
  const room = RoomCore.create({ roomId: 'ABCDEF', totalSeats: 3, humanCount: 3, names: [], botLevel: 'mixed', teamMode: false }, 1000);
  const t = ['Ann', 'Bob', 'Cat'].map((n) => {
    const j = room.join(undefined, n, 1000);
    if (!j.ok) throw new Error('join');
    return j.token;
  });
  return { room, t };
}

describe('Online rooms: a player disconnects', () => {
  it('marks the seat disconnected, and the game plays on while two or more remain', () => {
    const { room, t } = room3();
    expect(room.offlineSeats([t[0], t[1], t[2]])).toEqual([]);
    expect(room.offlineSeats([t[0], t[1]])).toEqual([2]);
    expect(room.stalled([t[0], t[1]])).toBe(false);
    // Seat 0 is up and present: no auto play. If seat 0 left, the game plays its turn.
    expect(room.needsBotStep([t[0], t[1]])).toBe(false);
    expect(room.needsBotStep([t[1], t[2]])).toBe(true);
    expect(room.botStep(2000, [t[1], t[2]])).toBe(true);
  });

  it('waits for an invited player when only one is left', () => {
    const { room, t } = room3();
    expect(room.stalled([t[0]])).toBe(true);
    expect(room.needsBotStep([t[1]])).toBe(false);
  });

  it('an invited player takes the place of one who left; a full room still refuses', () => {
    const { room, t } = room3();
    const full = room.join(undefined, 'Dan', 3000, [t[0], t[1], t[2]]);
    expect(full.ok).toBe(false);
    const j = room.join(undefined, 'Dan', 3000, [t[0], t[1]]);
    expect(j.ok && j.seat).toBe(2);
    expect(room.state().config.seats[2].name).toBe('Dan');
    if (j.ok) expect(room.offlineSeats([t[0], t[1], j.token])).toEqual([]);
  });
});
