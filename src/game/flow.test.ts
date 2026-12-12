import { applyAction } from './gameEngine';
import { makeGame, placeCoin } from './fixtures';
import { chooseBotAction, chooseBotMove, chooseBotThrow } from './botEngine';
import { actionForMove, legalMovesFor } from './movementEngine';
import { routeForQuarterTurns } from './pathConfig';
import { isSafeCell } from './boardConfig';
import { cellOfCoin } from './boardState';
import type { GameState } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Turn flow', () => {
  it('starts with seat 0 to throw', () => {
    const game = makeGame({ total: 2, humans: 1 });
    expect(game.phase).toBe('AWAIT_THROW');
    expect(game.currentSeat).toBe(0);
    expect(game.coins).toHaveLength(14);
  });

  it('rejects a throw from the wrong seat', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const result = applyAction(game, { type: 'THROW', seat: 1, source: { kind: 'test', value: 5 } });
    expect(result.ok).toBe(false);
  });

  it('scores a seed pattern by its cream faces (1 cream = 11)', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const faces = ['bright', 'dark', 'dark', 'dark', 'dark', 'dark', 'dark'] as const;
    const result = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'seeds', faces: [...faces] } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.lastThrow?.value).toBe(11);
  });
  it('all seven dark is a 14 (power): throw again, then the 14 draws three coins', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const first = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'seeds', faces: Array(7).fill('dark') } });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    // A power throw does not move anything yet: the player throws again.
    expect(first.state.currentSeat).toBe(0);
    expect(first.state.pending).toEqual([14]);
    expect(first.state.rolling).toBe(true);
    // A normal throw ends the throwing; the queued 14 then draws three coins.
    const second = applyAction(first.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!second.ok) throw new Error(second.error);
    // The 14 drew three coins. The next number (the 3) is now used: it needs a choice of coin.
    expect(second.state.coins.filter((c) => c.seat === 0 && c.state === 'ON_BOARD')).toHaveLength(3);
    expect(second.state.phase).toBe('AWAIT_MOVE');
    expect(second.state.pending).toEqual([3]);
    expect(second.state.currentSeat).toBe(0);
  });
  it('a throw with no legal move passes the turn', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const result = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.currentSeat).toBe(1);
      expect(result.state.phase).toBe('AWAIT_THROW');
    }
  });

  it('a power throw waits for a normal throw, then the numbers are used in order', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.currentSeat).toBe(0);
    expect(r.state.pending).toEqual([5]);
    const done = applyAction(r.state, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!done.ok) throw new Error(done.error);
    // The 5 drew the coin out, then the 3 moved it along the track to A1.
    expect(done.state.coins.find((c) => c.id === 's0-c0')).toMatchObject({ state: 'ON_BOARD', pathIndex: 3 });
    expect(done.state.currentSeat).toBe(1);
  });
  it('a power throw with no legal move still gives another throw', () => {
    const game = makeGame({ total: 2, humans: 1 });
    // Coin is on the board at C3 (index 46): a 5 has no legal move.
    const placed = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 46 });
    const r = applyAction(placed, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.currentSeat).toBe(0);
  });

  it('a non-power throw with no legal move passes the turn', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.currentSeat).toBe(1);
  });

  it('a capture gives another throw', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    const target = routeForQuarterTurns(0)[3]; // a normal cell, reached with a throw of 3
    game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: routeForQuarterTurns(2).indexOf(target) });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!r.ok) throw new Error(r.error);
    // The only coin's move is automatic, and the capture gives the same player another throw.
    expect(r.state.captures[0]).toBe(1);
    expect(r.state.currentSeat).toBe(0);
    expect(r.state.phase).toBe('AWAIT_THROW');
  });

  it('a single coin on the board moves automatically', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.coins.find((c) => c.id === 's0-c0')?.pathIndex).toBe(3);
    expect(r.state.currentSeat).toBe(1);
  });

  it('with two coins on the board the player still chooses', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    game = placeCoin(game, 's0-c1', { state: 'ON_BOARD', pathIndex: 5 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.phase).toBe('AWAIT_MOVE');
  });

  it('gives an extra turn only when the extra-turn policy says so', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = { ...game, config: { ...game.config, extraTurnPolicy: { grantingValues: [5] } } };
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.currentSeat).toBe(0);
    expect(r.state.phase).toBe('AWAIT_THROW');
  });

  it('shows the pass-device screen between two human players', () => {
    let game = makeGame({ total: 2, humans: 2 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 3 } });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.phase).toBe('PASS_DEVICE');
    expect(r.state.passTo).toBe(1);
    expect(applyAction(r.state, { type: 'THROW', seat: 1, source: { kind: 'test', value: 5 } }).ok).toBe(false);
    const acked = applyAction(r.state, { type: 'ACK_PASS', seat: 1 });
    expect(acked.ok).toBe(true);
    if (acked.ok) expect(acked.state.phase).toBe('AWAIT_THROW');
  });

  it('random throws are refused: the seeds decide the throw', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'random' } });
    expect(r.ok).toBe(false);
  });
  it('test throws are refused when test mode is off', () => {
    const game = makeGame({ total: 2, humans: 1, allowTestThrows: false });
    const r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    expect(r.ok).toBe(false);
  });

  it('cannot move a coin owned by another seat', () => {
    let game = makeGame({ total: 2, humans: 2 });
    let r = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (!r.ok) throw new Error(r.error);
    r = applyAction(r.state, { type: 'MOVE', seat: 0, coinId: 's1-c0' });
    expect(r.ok).toBe(false);
  });

  it('TEST_FINISH_COIN is only available in test mode', () => {
    const game = makeGame({ total: 2, humans: 1, allowTestThrows: false });
    expect(applyAction(game, { type: 'TEST_FINISH_COIN', seat: 0, coinId: 's0-c0' }).ok).toBe(false);
  });

  it('bumps the version on each accepted action and not on rejected ones', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const bad = applyAction(game, { type: 'THROW', seat: 1, source: { kind: 'test', value: 5 } });
    expect(bad.ok).toBe(false);
    const good = applyAction(game, { type: 'THROW', seat: 0, source: { kind: 'test', value: 5 } });
    if (good.ok) expect(good.state.version).toBe(game.version + 1);
  });
});

describe('Capture flow', () => {
  it('a capture returns the victim home and counts the capture', () => {
    let game: GameState = makeGame({ total: 2, humans: 2 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    const target = routeForQuarterTurns(0)[4];
    game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: routeForQuarterTurns(2).indexOf(target) });
    game = { ...game, phase: 'AWAIT_MOVE', lastThrow: { value: 4, faces: null, source: 'test' }, pending: [4], rolling: false };
    const r = applyAction(game, { type: 'MOVE', seat: 0, coinId: 's0-c0' });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.coins.find((c) => c.id === 's1-c0')?.state).toBe('HOME');
    expect(r.state.captures[0]).toBe(1);
    expect(cellOfCoin(r.state.config, r.state.coins.find((c) => c.id === 's0-c0')!)).toBe(target);
  });
});

describe('Bots', () => {
  it('a bot only ever chooses a legal move', () => {
    const rand = mulberry32(7);
    let game = makeGame({ total: 4, humans: 1, botLevel: 'normal' });
    game = { ...game, phase: 'AWAIT_MOVE', lastThrow: { value: 5, faces: null, source: 'test' }, pending: [5], rolling: false, currentSeat: 1 };
    const move = chooseBotMove(game, 1, 5, rand);
    expect(move).not.toBeNull();
    expect(move?.enters).toBe(true);
  });

  it('a normal bot takes a capture when one is available', () => {
    let game = makeGame({ total: 2, humans: 1, botLevel: 'normal' });
    game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: 0 });
    const target = routeForQuarterTurns(2)[4];
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: routeForQuarterTurns(0).indexOf(target) });
    game = { ...game, currentSeat: 1, phase: 'AWAIT_MOVE', lastThrow: { value: 4, faces: null, source: 'test' }, pending: [4], rolling: false };
    const move = chooseBotMove(game, 1, 4, mulberry32(1));
    expect(move?.capturedCoinId).toBe('s0-c0');
  });

  it('a bot throws the seeds, the same as a player', () => {
    const game = makeGame({ total: 2, humans: 1, allowTestThrows: true });
    const source = chooseBotThrow(game, () => 0.99);
    expect(source.kind).toBe('seeds');
    if (source.kind === 'seeds') expect(source.faces).toHaveLength(7);
  });
});

describe('Randomised full games (robustness)', () => {
  /** Runs an all-bot game and checks invariants after every step. */
  function runBotGame(seed: number, total: 2 | 3 | 4): { steps: number; winner: number | null; final: GameState } {
    const rand = mulberry32(seed);
    let game = makeGame({ total, humans: 1, passDevice: false });
    // Make every seat a bot for the simulation. The engine itself does not care.
    game = {
      ...game,
      config: { ...game.config, seats: game.config.seats.map((s) => ({ ...s, kind: 'bot' as const })) },
    };
    let steps = 0;
    while (game.phase !== 'GAME_OVER' && steps < 20000) {
      steps++;
      // Stop early once no seat can ever move again (see the stall note below).
      if (game.phase === 'AWAIT_THROW' && steps % 25 === 0 && isStalled(game)) break;
      if (game.phase === 'AWAIT_THROW') {
        const source = chooseBotThrow(game, rand);
        const r = applyAction(game, { type: 'THROW', seat: game.currentSeat, source });
        if (!r.ok) throw new Error(`Throw rejected at step ${steps}: ${r.error}`);
        game = r.state;
      } else if (game.phase === 'AWAIT_MOVE') {
        const move = chooseBotAction(game, game.currentSeat, rand);
        if (!move) throw new Error('AWAIT_MOVE with no legal move from the bot');
        const r = applyAction(game, { ...actionForMove(move), seat: game.currentSeat });
        if (!r.ok) throw new Error(`Move rejected at step ${steps}: ${r.error}`);
        game = r.state;
      } else if (game.phase === 'PASS_DEVICE') {
        const r = applyAction(game, { type: 'ACK_PASS', seat: game.passTo! });
        if (!r.ok) throw new Error(r.error);
        game = r.state;
      }
      assertInvariants(game);
    }
    return { steps, winner: game.winner, final: game };
  }

  function assertInvariants(game: GameState) {
    for (const seat of game.config.seats) {
      const mine = game.coins.filter((c) => c.seat === seat.seat);
      expect(mine).toHaveLength(7);
      const board = mine.filter((c) => c.state === 'ON_BOARD').map((c) => cellOfCoin(game.config, c)!);
      // A player never has two coins on one normal cell.
      const normal = board.filter((id) => !isSafeCell(id));
      expect(new Set(normal).size).toBe(normal.length);
    }
    // A normal cell never holds more than one coin in total.
    const counts = new Map<string, number>();
    for (const c of game.coins) {
      if (c.state !== 'ON_BOARD') continue;
      const id = cellOfCoin(game.config, c)!;
      if (isSafeCell(id)) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const n of counts.values()) expect(n).toBeLessThanOrEqual(1);
  }

  /** True when no seat has any legal action for any possible throw. */
  function isStalled(game: GameState): boolean {
    return [2, 3, 4, 5, 6, 7, 11, 14].every((value) =>
      game.config.seats.every((seat) => legalMovesFor(game, seat.seat, value).length === 0),
    );
  }

  // Known rule gap: throws never include 1, so a coin on C4 can never reach C3 and the
  // game can stall (waiting for the owner's decision). A stall is therefore accepted,
  // but a game must never break, and it must end with a winner or a stall.
  it.each([2, 3, 4] as const)('%i-seat bot games end with a winner or a stall, never a crash', (total) => {
    for (let seed = 1; seed <= 15; seed++) {
      const { winner, steps, final } = runBotGame(seed * 31 + total, total);
      expect(steps).toBeLessThan(20000);
      if (winner === null) expect(isStalled(final)).toBe(true);
    }
  });
});
