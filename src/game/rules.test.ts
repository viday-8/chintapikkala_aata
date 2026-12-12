import { botCountFor, buildSeats, validateSetup } from './playerConfig';
import { canEnterWith, DEFAULT_ENTRY_POLICY } from './entryEngine';
import { brightCount, rollSeeds, rollThrowValue, scoreSeeds, SEED_COUNT, isThrowValue } from './seedEngine';
import { computeMove, drawMove, legalMovesFor } from './movementEngine';
import { opponentThreatCount } from './captureEngine';
import { placeCoin, makeGame } from './fixtures';
import { coinsOnBoardAt } from './boardState';
import { needsPassDevice, nextSeat } from './turnEngine';
import { winnerOf } from './winEngine';
import { applyAction } from './gameEngine';
import { FINISHED_INDEX, routeForQuarterTurns } from './pathConfig';
import { SAFE_CELL_IDS, isSafeCell } from './boardConfig';

// The safe list is a readonly export; tests inject entries through this alias.
const SAFE_CELL_IDS_MUTABLE = SAFE_CELL_IDS as string[];

describe('Human and bot counts (PRD 4.1 table)', () => {
  const table: [number, number, number][] = [
    [2, 1, 1], [2, 2, 0],
    [3, 1, 2], [3, 2, 1], [3, 3, 0],
    [4, 1, 3], [4, 2, 2], [4, 3, 1], [4, 4, 0],
  ];
  it.each(table)('%i seats, %i humans → %i bots', (total, humans, bots) => {
    expect(botCountFor(total, humans)).toBe(bots);
    const seats = buildSeats({ totalSeats: total as 2 | 3 | 4, humanCount: humans, names: [], botLevel: 'normal', teamMode: false });
    expect(seats.filter((s) => s.kind === 'bot')).toHaveLength(bots);
    expect(seats.filter((s) => s.kind === 'human')).toHaveLength(humans);
  });

  it('rejects zero humans and more humans than seats', () => {
    expect(() => botCountFor(4, 0)).toThrow();
    expect(() => botCountFor(2, 3)).toThrow();
    expect(validateSetup({ totalSeats: 3, humanCount: 5, names: [], botLevel: 'normal', teamMode: false }).length).toBeGreaterThan(0);
  });

  it('uses typed names and default names', () => {
    const seats = buildSeats({ totalSeats: 3, humanCount: 2, names: ['Ravi', ''], botLevel: 'easy', teamMode: false });
    expect(seats.map((s) => s.name)).toEqual(['Ravi', 'Player 2', 'Bot 3']);
  });

  it('Team Up is only allowed on four seats', () => {
    expect(validateSetup({ totalSeats: 3, humanCount: 1, names: [], botLevel: 'normal', teamMode: true }).length).toBeGreaterThan(0);
  });
});

describe('Random throw value', () => {
  it('is always a value the seeds can produce', () => {
    expect(rollThrowValue(() => 0)).toBe(2);
    expect(rollThrowValue(() => 0.999999)).toBe(14);
    for (let i = 0; i < 200; i++) {
      expect([2, 3, 4, 5, 6, 7, 11, 14]).toContain(rollThrowValue());
    }
  });
});

describe('Seed engine (PRD 6.2)', () => {
  it('represents seven seeds', () => {
    expect(rollSeeds(() => 0.1)).toHaveLength(SEED_COUNT);
  });

  it('scores all seven dark as 14, the confirmed mapping', () => {
    expect(scoreSeeds(Array(7).fill('dark'))).toBe(14);
  });

  it('scores every combination by its cream count (confirmed mapping)', () => {
    const expected: Record<number, number> = { 0: 14, 1: 11, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 };
    for (const [cream, score] of Object.entries(expected)) {
      const faces: ('bright' | 'dark')[] = Array.from({ length: 7 }, (_, i) => (i < Number(cream) ? 'bright' : 'dark'));
      expect(scoreSeeds(faces)).toBe(score);
      expect(brightCount(faces)).toBe(Number(cream));
    }
  });

  it('rejects results that do not have seven seeds', () => {
    expect(() => scoreSeeds(['dark'])).toThrow();
  });

  it('accepts only the values the seeds can produce', () => {
    for (const v of [2, 3, 4, 5, 6, 7, 11, 14]) expect(isThrowValue(v)).toBe(true);
    for (const v of [1, 8, 9, 10, 12, 13]) expect(isThrowValue(v)).toBe(false);
  });
});

describe('Entry rules (PRD 6.3, pending gate G3)', () => {
  it('only the confirmed entry values can bring a coin out', () => {
    for (const v of [5, 6, 7, 11]) expect(canEnterWith(v, DEFAULT_ENTRY_POLICY)).toBe(true);
    for (const v of [2, 3, 4, 8, 9, 10]) expect(canEnterWith(v, DEFAULT_ENTRY_POLICY)).toBe(false);
  });
});

describe('Movement and occupancy (PRD 6.4, 6.5, 6.6, 7.2)', () => {
  it('an entry throw draws coins to the home place (D1 for Player 1)', () => {
    const game = makeGame({ total: 2, humans: 1 });
    const move = drawMove(game, 0, 5);
    expect(move?.draws).toEqual(['s0-c0']);
    expect(move?.destinationId).toBe('D1');
    expect(move?.enters).toBe(true);
  });

  it('draws 3 coins for 14 (a power throw)', () => {
    const game = makeGame({ total: 2, humans: 1 });
    expect(drawMove(game, 0, 14)?.draws).toHaveLength(3);
  });

  it('with only one coin at home, 11 or 14 brings it out and walks 6 steps to the nearest X', () => {
    let game = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 6; i++) game = placeCoin(game, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 20 + i });
    const route = routeForQuarterTurns(0);
    const m11 = drawMove(game, 0, 11);
    const m14 = drawMove(game, 0, 14);
    expect(m11?.draws).toEqual(['s0-c6']);
    expect(m14?.draws).toEqual(['s0-c6']);
    // The landing is an X cell, and it is the one nearest to the throw's landing spot.
    expect(isSafeCell(route[m11!.to])).toBe(true);
    expect(isSafeCell(route[m14!.to])).toBe(true);
    const safe = route.map((id, i) => (isSafeCell(id) ? i : -1)).filter((i) => i >= 0);
    const nearest = (t: number) => safe.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
    expect(m11?.to).toBe(nearest(6)); // 6 steps: the nearest X from the home place
    expect(m14?.to).toBe(nearest(6));
  });

  it('draws 1 coin for 5, 6 and 7, and 2 coins for 11', () => {
    const game = makeGame({ total: 2, humans: 1 });
    expect(drawMove(game, 0, 5)?.draws).toHaveLength(1);
    expect(drawMove(game, 0, 6)?.draws).toHaveLength(1);
    expect(drawMove(game, 0, 7)?.draws).toHaveLength(1);
    expect(drawMove(game, 0, 11)?.draws).toHaveLength(2);
    expect(drawMove(game, 0, 12)).toBeNull(); // 12 cannot be thrown
    expect(drawMove(game, 0, 3)).toBeNull(); // normal throws never draw
  });

  it('draws only as many coins as are still at home', () => {
    let game = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 5; i++) game = placeCoin(game, `s0-c${i}`, { state: 'ON_BOARD', pathIndex: 10 + i });
    // Five coins are out, so two are at home. An 11 (draws two) gets both.
    expect(drawMove(game, 0, 11)?.draws).toHaveLength(2);
    game = placeCoin(game, 's0-c5', { state: 'ON_BOARD', pathIndex: 20 });
    expect(drawMove(game, 0, 11)?.draws).toHaveLength(1);
    game = placeCoin(game, 's0-c6', { state: 'ON_BOARD', pathIndex: 25 });
    expect(drawMove(game, 0, 11)).toBeNull(); // nothing left at home
  });

  it('while coins are still at home, a power number can only draw (no board coin moves)', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 3 });
    const moves = legalMovesFor(game, 0, 11);
    expect(moves).toHaveLength(1);
    expect(moves[0].draws).toHaveLength(2);
  });

  it('a normal number can still move a board coin while coins are at home', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 3 });
    const moves = legalMovesFor(game, 0, 3);
    expect(moves.find((m) => m.coinId === 's0-c0')?.destinationId).toBe(routeForQuarterTurns(0)[6]);
  });

  it('a compulsory-draw rule, when switched on, makes the draw the only move', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = { ...game, config: { ...game.config, entryPolicy: { ...game.config.entryPolicy, mustEnterFirst: true } } };
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 3 });
    const moves = legalMovesFor(game, 0, 11);
    expect(moves).toHaveLength(1);
    expect(moves[0].draws).toHaveLength(2);
  });

  it('a home coin cannot move directly', () => {
    const game = makeGame({ total: 2, humans: 1 });
    expect(computeMove(game, game.coins[0], 5)).toBeNull();
  });

  it('a coin in home cannot enter with a non-entry value', () => {
    const game = makeGame();
    expect(computeMove(game, game.coins[0], 3)).toBeNull();
  });

  it('blocks a move onto a normal cell already held by the same player', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    game = placeCoin(game, 's0-c1', { state: 'ON_BOARD', pathIndex: 3 });
    expect(computeMove(game, game.coins[0], 3)).toBeNull();
  });

  it('captures an opponent coin on a normal cell and returns it home', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
    // Seat 1's route is the rotated route. Put its coin on D1-equivalent of seat 0's path.
    const seat0Target = routeForQuarterTurns(0)[4]; // A2
    const seat1Index = routeForQuarterTurns(2).indexOf(seat0Target);
    game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: seat1Index });
    const move = computeMove(game, game.coins[0], 4);
    expect(move?.capturedCoinId).toBe('s1-c0');
  });

  it('on a safe cell, opponents coexist and nothing is captured', () => {
    // SAFE_CELL_IDS is empty until gate G1, so inject one safe cell for this test only.
    const safeCell = routeForQuarterTurns(0)[4]; // A2
    SAFE_CELL_IDS_MUTABLE.push(safeCell);
    try {
      let game = makeGame({ total: 2, humans: 2 });
      game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
      const seat1Index = routeForQuarterTurns(2).indexOf(safeCell);
      game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: seat1Index });
      const move = computeMove(game, game.coins[0], 4);
      expect(move).not.toBeNull();
      expect(move?.capturedCoinId).toBeNull();
    } finally {
      SAFE_CELL_IDS_MUTABLE.splice(SAFE_CELL_IDS_MUTABLE.indexOf(safeCell), 1);
    }
  });

  it('on a safe cell, a player may stack their own coins', () => {
    const safeCell = routeForQuarterTurns(0)[4];
    SAFE_CELL_IDS_MUTABLE.push(safeCell);
    try {
      let game = makeGame({ total: 2, humans: 1 });
      game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 0 });
      game = placeCoin(game, 's0-c1', { state: 'ON_BOARD', pathIndex: 4 });
      expect(computeMove(game, game.coins[0], 4)).not.toBeNull();
    } finally {
      SAFE_CELL_IDS_MUTABLE.splice(SAFE_CELL_IDS_MUTABLE.indexOf(safeCell), 1);
    }
  });

  it('from C3 the centre is two boxes away (C3, D3, D4): only a 2 reaches D4, a 1 would stop on D3', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = { ...game, captures: [1, 0] };
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 46 });
    expect(computeMove(game, game.coins[0], 2)?.destinationId).toBe('D4');
    for (const value of [1, 3, 5, 14]) expect(computeMove(game, game.coins[0], value)).toBeNull();
  });
  it('every box counts: E4 needs 7 to reach the centre, C4 needs 3, C5 needs 4 (no stop on D3)', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = { ...game, captures: [1, 0] };
    // E4 is index 41, C4 is 45, C5 is 44 (Player 1's route).
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 41 });
    expect(computeMove(game, game.coins[0], 6)).toBeNull(); // would stop on D3
    expect(computeMove(game, game.coins[0], 7)?.destinationId).toBe('D4');
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 45 });
    expect(computeMove(game, game.coins[0], 2)).toBeNull(); // C4 to D3
    expect(computeMove(game, game.coins[0], 3)?.destinationId).toBe('D4');
    game = placeCoin(game, 's0-c0', { state: 'ON_BOARD', pathIndex: 44 });
    expect(computeMove(game, game.coins[0], 2)?.destinationId).toBe('C3');
    expect(computeMove(game, game.coins[0], 3)).toBeNull(); // C5 to D3
    expect(computeMove(game, game.coins[0], 4)?.destinationId).toBe('D4');
    expect(computeMove(game, game.coins[0], 5)).toBeNull();
  });
  it('a finished coin cannot move again', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'FINISHED', pathIndex: FINISHED_INDEX });
    expect(computeMove(game, game.coins[0], 2)).toBeNull();
  });

  it('counts an opponent coin that can reach a normal cell with one throw', () => {
    let game = makeGame({ total: 2, humans: 2 });
    game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: 0 });
    const seat1Route = routeForQuarterTurns(2);
    const cell = seat1Route[3]; // 3 steps ahead of seat 1's coin, reachable with a throw of 3
    expect(opponentThreatCount(game, cell, 0)).toBe(1);
    expect(coinsOnBoardAt(game, seat1Route[0])).toHaveLength(1);
  });

  it('does not count a threat on a safe cell', () => {
    const safeCell = routeForQuarterTurns(2)[3];
    SAFE_CELL_IDS_MUTABLE.push(safeCell);
    try {
      let game = makeGame({ total: 2, humans: 2 });
      game = placeCoin(game, 's1-c0', { state: 'ON_BOARD', pathIndex: 0 });
      expect(opponentThreatCount(game, safeCell, 0)).toBe(0);
    } finally {
      SAFE_CELL_IDS_MUTABLE.splice(SAFE_CELL_IDS_MUTABLE.indexOf(safeCell), 1);
    }
  });
});

describe('Turns and pass-device (PRD 4.4, 9)', () => {
  it('turn order cycles through the seats', () => {
    const game = makeGame({ total: 4, humans: 4 });
    expect(nextSeat(game.config, 0)).toBe(1);
    expect(nextSeat(game.config, 3)).toBe(0);
  });

  it('shows the pass screen only when the next seat is a different human', () => {
    const game = makeGame({ total: 3, humans: 2 });
    expect(needsPassDevice(game.config, 1, 0)).toBe(true);
    expect(needsPassDevice(game.config, 2, 1)).toBe(false); // seat 2 is a bot
    expect(needsPassDevice(makeGame({ total: 2, humans: 1 }).config, 1, 0)).toBe(false);
  });
});

describe('Win condition (PRD 7.4)', () => {
  it('one finished coin does not win; seven do', () => {
    let game = makeGame({ total: 2, humans: 1 });
    game = placeCoin(game, 's0-c0', { state: 'FINISHED', pathIndex: 47 });
    expect(winnerOf(game)).toBeNull();
    for (let i = 0; i < 7; i++) {
      game = placeCoin(game, `s0-c${i}`, { state: 'FINISHED', pathIndex: 47 });
    }
    expect(winnerOf(game)).toBe(0);
  });

  it('the engine ends the game when the seventh coin finishes', () => {
    let game = makeGame({ total: 2, humans: 1 });
    for (let i = 0; i < 6; i++) {
      game = placeCoin(game, `s0-c${i}`, { state: 'FINISHED', pathIndex: FINISHED_INDEX });
    }
    game = placeCoin(game, 's0-c6', { state: 'ON_BOARD', pathIndex: 46 });
    game = { ...game, captures: [1, 0], phase: 'AWAIT_MOVE', lastThrow: { value: 2, faces: null, source: 'test' }, pending: [2], rolling: false };
    const result = applyAction(game, { type: 'MOVE', seat: 0, coinId: 's0-c6', value: 2 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.phase).toBe('GAME_OVER');
      expect(result.state.winner).toBe(0);
    }
  });
});

describe('Seat-neutral checks', () => {
  it('validates that the legal-move list has no duplicates', () => {
    const game = makeGame({ total: 4, humans: 4 });
    const moves = legalMovesFor(game, 0, 5);
    expect(new Set(moves.map((m) => m.coinId)).size).toBe(moves.length);
  });
});
