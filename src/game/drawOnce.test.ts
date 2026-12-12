import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import { coinsYetToDraw, legalMovesFor, mustDraw } from './movementEngine';
import type { GameState } from './types';

describe('Every coin must come out of home once before power numbers can move running coins', () => {
  it('starts with all seven coins yet to draw', () => {
    const g = makeGame({ total: 2, humans: 2 });
    expect(coinsYetToDraw(g, 0)).toBe(7);
    expect(coinsYetToDraw(g, 1)).toBe(7);
  });

  it('a power number draws automatically, one coin at a time, and the count goes down', () => {
    let g = makeGame({ total: 2, humans: 2 });
    // A 6 gives another throw; when the throwing ends (a 2), the 6 is used: it draws a coin by itself.
    const first = applyAction(g, { type: 'THROW', seat: 0, source: { kind: 'test', value: 6 } });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const r = applyAction(first.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 2 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    g = r.state;
    expect(coinsYetToDraw(g, 0)).toBe(6);
    expect(g.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD')).toHaveLength(1);
  });

  it('until then, a power number cannot move a running coin: the draw is forced', () => {
    let g = makeGame({ total: 2, humans: 2 });
    g = placeCoin(g, 's0-c0', { state: 'ON_BOARD', pathIndex: 5, everDrawn: true });
    const moves = legalMovesFor(g, 0, 6);
    expect(mustDraw(g, 0, 6)).toBe(true);
    expect(moves).toHaveLength(1);
    expect(moves[0].draws).toBeDefined();
  });

  it('a coin that is killed and goes home again does not make the red dot come back', () => {
    let g: GameState = makeGame({ total: 2, humans: 2 });
    g = { ...g, coins: g.coins.map((c) => (c.seat === 0 ? { ...c, state: 'ON_BOARD' as const, pathIndex: 3, everDrawn: true } : c)) };
    expect(coinsYetToDraw(g, 0)).toBe(0);
    // Kill one: it is back at home, but it has been drawn before.
    g = { ...g, coins: g.coins.map((c) => (c.id === 's0-c0' ? { ...c, state: 'HOME' as const, pathIndex: -1 } : c)) };
    expect(coinsYetToDraw(g, 0)).toBe(0);
  });

  it('a killed coin back at home does not take the draw while a coin has never come out', () => {
    let g: GameState = makeGame({ total: 2, humans: 2 });
    // c0 was drawn once, then killed: it is home again. c1..c6 never came out.
    g = { ...g, coins: g.coins.map((c) => (c.id === 's0-c0' ? { ...c, everDrawn: true } : c)) };
    expect(coinsYetToDraw(g, 0)).toBe(6);
    const moves = legalMovesFor(g, 0, 6);
    expect(moves[0].draws).not.toContain('s0-c0');
    expect(moves[0].coinId).toBe('s0-c1');
  });

  it('once every coin has come out, a power number is the player\'s choice: draw or move a running coin', () => {
    let g = makeGame({ total: 2, humans: 2 });
    g = { ...g, coins: g.coins.map((c) => (c.seat === 0 ? { ...c, everDrawn: true } : c)) };
    // Six coins are running, one went home after being killed
    g = { ...g, coins: g.coins.map((c) => (c.seat === 0 && c.id !== 's0-c0' ? { ...c, state: 'ON_BOARD' as const, pathIndex: 4 + Number(c.id.split('-c')[1]) * 2 } : c)) };
    expect(mustDraw(g, 0, 6)).toBe(false);
    const moves = legalMovesFor(g, 0, 6);
    expect(moves.some((m) => m.draws)).toBe(true); // may draw the coin that is home
    expect(moves.some((m) => !m.draws)).toBe(true); // or move a running coin
  });
});
