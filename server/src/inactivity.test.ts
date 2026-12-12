import { RoomCore } from './roomCore';
import { INACTIVE_MS, PAUSED_MAX_MS } from '../../src/game/inactivity';
import { facesFor } from '../../src/ui/screens/tutorialScene';

function startedRoom(now: number) {
  const room = RoomCore.create({ roomId: 'ABCDEF', totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false }, now);
  const a = room.join(undefined, 'Ann', now);
  const b = room.join(undefined, 'Bob', now);
  if (!a.ok || !b.ok) throw new Error('join failed');
  return { room, a, b };
}

describe('Online rooms: inactivity and pause', () => {
  it('a game in progress closes after 2 minutes without anyone doing anything', () => {
    const { room } = startedRoom(1000);
    expect(room.expiryAt()).toBe(1000 + INACTIVE_MS);
  });

  it('a throw the game makes for an absent player does not keep the room alive', () => {
    const { room, a } = startedRoom(1000);
    const auto = room.actionFor(a.token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: facesFor(3) }, auto: true }, 50_000);
    expect(auto.ok).toBe(true);
    expect(room.expiryAt()).toBe(1000 + INACTIVE_MS);
    expect(room.state().autoSeats).toEqual([0]);
  });

  it('pause keeps the room longer, and no one can throw while it is paused', () => {
    const { room, a, b } = startedRoom(1000);
    const paused = room.actionFor(b.token, room.state().version, { type: 'PAUSE' }, 5000);
    expect(paused.ok).toBe(true);
    expect(room.expiryAt()).toBe(5000 + PAUSED_MAX_MS);
    const blocked = room.actionFor(a.token, room.state().version, { type: 'THROW', source: { kind: 'seeds', faces: facesFor(3) } }, 6000);
    expect(blocked.ok).toBe(false);
    expect(room.needsBotStep()).toBe(false);
    expect(room.actionFor(a.token, room.state().version, { type: 'RESUME' }, 7000).ok).toBe(true);
    expect(room.expiryAt()).toBe(7000 + INACTIVE_MS);
  });
});
