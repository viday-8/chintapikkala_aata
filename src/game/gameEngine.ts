import { RULE_OF } from './rules';
import { grantsExtraTurn } from './entryEngine';
import { legalMovesFor, legalOptions, computeMove, drawMove, mustDraw, pivotEntryCounts } from './movementEngine';
import { isThrowValue, scoreSeeds, SEED_COUNT, isValidSeedResult, throwKind } from './seedEngine';
import { coinById } from './boardState';
import { FINISHED_INDEX, ROAMING_LAST_INDEX } from './pathConfig';
import { COINS_PER_SEAT, type SeatConfig } from './playerConfig';
import { finishedCount } from './winEngine';
import { awardFirst, recordKill } from './badges';
import { isHumanSeat, nextSeat, needsPassDevice } from './turnEngine';
import type {
  ApplyResult,
  Coin,
  GameAction,
  GameConfig,
  GameState,
  GameStats,
  LogEntry,
  Move,
  ThrowResult,
} from './types';

const MAX_LOG_ENTRIES = 200;

export function validateConfig(config: GameConfig): string[] {
  const problems: string[] = [];
  const count = config.seats.length;
  if (count < 2 || count > 4) problems.push('A game needs 2, 3 or 4 seats.');
  if (!config.seats.some((s) => s.kind === 'human')) problems.push('At least one human seat is needed.');
  return problems;
}

export function createGame(config: GameConfig): GameState {
  const problems = validateConfig(config);
  if (problems.length) throw new Error(problems.join(' '));

  const coins: Coin[] = [];
  for (const seat of config.seats) {
    for (let i = 0; i < COINS_PER_SEAT; i++) {
      coins.push({ id: `s${seat.seat}-c${i}`, seat: seat.seat, state: 'HOME', pathIndex: -1 });
    }
  }
  return {
    config,
    coins,
    currentSeat: 0,
    phase: 'AWAIT_THROW',
    lastThrow: null,
    turnThrows: [],
    pending: [],
    rolling: true,
    owed: false,
    killThrow: false,
    captures: config.seats.map(() => 0),
    kills: config.seats.map(() => config.seats.map(() => 0)),
    revengeReady: config.seats.map(() => config.seats.map(() => false)),
    badges: [],
    pivotEntries: config.seats.map(() => 0),
    stats: emptyStats(config.seats.length),
    startedAt: Date.now(),
    finishedAt: null,
    winner: null,
    placings: [],
    passTo: null,
    lastHumanSeat: null,
    turnNumber: 1,
    version: 0,
    log: [{ text: 'Game started.', seat: null }],
  };
}

/** The coin's number for players (1 to 7), as shown on the board. Cell names are not used in messages. */
function coinNo(coin: { id: string }): number {
  return Number(coin.id.split('-c')[1] ?? 0) + 1;
}

function seatOf(state: GameState, seat: number): SeatConfig {
  const found = state.config.seats[seat];
  if (!found) throw new Error(`No seat ${seat}.`);
  return found;
}

function emptyStats(seats: number): GameStats {
  const zeros = () => Array.from({ length: seats }, () => 0);
  return { throws: zeros(), powers: zeros(), lost: zeros() };
}

/** Adds one to a seat's total in the stats. Older saves without stats start from zero. */
function bump(state: GameState, field: keyof GameStats, seat: number): GameState {
  const stats = state.stats ?? emptyStats(state.config.seats.length);
  return { ...state, stats: { ...stats, [field]: stats[field].map((n, i) => (i === seat ? n + 1 : n)) } };
}

function addLog(state: GameState, text: string, seat: number | null, rule?: number): GameState {
  const entry: LogEntry = rule === undefined ? { text, seat } : { text, seat, rule };
  const log = [...state.log, entry].slice(-MAX_LOG_ENTRIES);
  return { ...state, log };
}

/**
 * Records finishing places. A seat that has all its coins at the centre takes the next place.
 * The game goes on until one seat is left: that seat is last, and the game is over.
 */
function finishIfWon(state: GameState): GameState {
  const before = state.placings ?? [];
  let placings = [...before];
  let next = state;
  for (const seat of state.config.seats) {
    if (placings.includes(seat.seat)) continue;
    if (finishedCount(state, seat.seat) < COINS_PER_SEAT) continue;
    placings = [...placings, seat.seat];
    const place = placings.length;
    next = addLog(next, `${seat.name} finished ${ordinal(place)}.`, seat.seat, RULE_OF.win);
  }
  if (placings.length === before.length) return state;
  const remaining = state.config.seats.map((s) => s.seat).filter((s) => !placings.includes(s));
  if (remaining.length > 1) return { ...next, placings };
  placings = [...placings, ...remaining];
  const winner = placings[0];
  const named = addLog({ ...next, placings }, `${seatOf(state, winner).name} wins the game!`, winner, RULE_OF.win);
  return {
    ...named,
    phase: 'GAME_OVER',
    winner,
    passTo: null,
    finishedAt: new Date().toISOString(),
  };
}

function ordinal(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

/**
 * Ends the turn and hands it to the next seat. The next turn starts with an empty queue
 * and a fresh throw.
 */
function endTurn(state: GameState): GameState {
  // A seat that has already finished takes no more turns.
  const placed = state.placings ?? [];
  let next = nextSeat(state.config, state.currentSeat);
  for (let k = 0; k < state.config.seats.length && placed.includes(next); k++) {
    next = nextSeat(state.config, next);
  }
  const pass = needsPassDevice(state.config, next, state.lastHumanSeat);
  // Team Up: the team that just finished moves on to its next member for its next turn.
  const teamTurns = state.config.teamMode
    ? state.config.seats.map((s) => (state.teamTurns?.[s.seat] ?? 0) + (s.seat === state.currentSeat ? 1 : 0))
    : state.teamTurns;
  return {
    ...state,
    teamTurns,
    currentSeat: next,
    phase: pass ? 'PASS_DEVICE' : 'AWAIT_THROW',
    passTo: pass ? next : null,
    pending: [],
    turnThrows: [],
    rolling: true,
    owed: false,
    killThrow: false,
    turnNumber: state.turnNumber + 1,
  };
}

/** A power throw means throw again. A normal throw ends the throwing, and the numbers are used in order. */
function resolveThrow(
  state: GameState,
  action: Extract<GameAction, { type: 'THROW' }>,
): ApplyResult {
  if (state.paused) return fail('The game is paused.');
  if (state.phase !== 'AWAIT_THROW' || !state.rolling) return fail('It is not time to throw.');
  if (action.seat !== state.currentSeat) return fail('It is not your turn.');

  let thrown: ThrowResult;
  const source = action.source;
  if (source.kind === 'random') {
    return fail('Throws come from the seeds.');
  } else if (source.kind === 'test') {
    if (!state.config.allowTestThrows) return fail('Test throws are turned off.');
    if (!isThrowValue(source.value)) return fail('A throw must be one the seeds can produce.');
    thrown = { value: source.value, faces: null, source: 'test', seat: action.seat, id: state.version + 1 };
  } else {
    if (!isValidSeedResult(source.faces)) {
      return fail(`A seed throw needs exactly ${SEED_COUNT} seeds.`);
    }
    const score = scoreSeeds(source.faces);
    if (score === null) return fail('This seed pattern has no score.');
    thrown = { value: score, faces: source.faces, source: 'seeds', seat: action.seat, id: state.version + 1 };
  }

  const seat = seatOf(state, action.seat);
  let next: GameState = {
    ...state,
    lastThrow: thrown,
    lastHumanSeat: seat.kind === 'human' ? seat.seat : state.lastHumanSeat,
    pending: [...state.pending, thrown.value],
    killThrow: false,
    turnThrows: [...state.turnThrows, thrown.value],
    // A throw the game made for an absent player marks their seat "auto" until they throw themselves.
    autoSeats: action.auto
      ? [...new Set([...(state.autoSeats ?? []), action.seat])]
      : (state.autoSeats ?? []).filter((s) => s !== action.seat),
  };
  next = bump(next, 'throws', action.seat);
  if (throwKind(thrown.value) === 'power') next = bump(next, 'powers', action.seat);
  next = addLog(next, `${seat.name} threw ${thrown.value} (${throwKind(thrown.value) ?? 'unknown'}).`, seat.seat, RULE_OF.throw);

  // A power number gives another throw only if it can be used somewhere (now, or after using the other queued numbers).
  // A number nothing can use is cancelled below, and gives no bonus throw.
  const usable = legalMovesFor(next, action.seat, thrown.value).length > 0 || couldRevive(next, thrown.value);
  if (usable && grantsExtraTurn(thrown.value, state.config.extraTurnPolicy)) {
    next = addLog(next, `${seat.name} throws again.`, seat.seat, RULE_OF.throwAgain);
    return ok({ ...next, phase: 'AWAIT_THROW', rolling: true, killThrow: false });
  }
  return ok(advance({ ...next, rolling: false }));
}

/** The opening combination: a 5 and an 11, in either order. */
function isOpeningCombo(a: number, b: number): boolean {
  return (a === 5 && b === 11) || (a === 11 && b === 5);
}

function allCoinsAtHome(state: GameState, seat: number): boolean {
  const mine = state.coins.filter((c) => c.seat === seat);
  return mine.length === COINS_PER_SEAT && mine.every((c) => c.state === 'HOME');
}

/** Every home coin comes out onto the home place at once. */
function drawAllAtOnce(state: GameState): GameState {
  const coins = state.coins.map((c) =>
    c.seat === state.currentSeat && c.state === 'HOME'
      ? { ...c, state: 'ON_BOARD' as const, pathIndex: 0, everDrawn: true }
      : c,
  );
  return awardFirst({ ...state, coins }, 'first-draw', state.currentSeat);
}

/**
 * True when `value` has no move now but could get one after the player uses some of the OTHER queued numbers first
 * (for example: all coins are at home, the queue holds 5 and 4; the 4 has no move yet, but drawing a coin with the 5
 * gives it one). Such a number must wait, not be cancelled. The search is bounded; if it gets too big it says yes,
 * so a usable number is never thrown away by mistake.
 */
function couldRevive(state: GameState, value: number): boolean {
  const seat = state.currentSeat;
  let budget = 3000;
  const seen = new Set<string>();
  const visit = (s: GameState): boolean => {
    if (budget-- <= 0) return true;
    if (legalMovesFor(s, seat, value).length > 0) return true;
    const key = `${s.coins.map((c) => `${c.state[0]}${c.pathIndex}`).join(',')}|${[...s.pending].sort((a, b) => a - b).join(',')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    for (const other of new Set(s.pending.filter((v) => v !== value))) {
      for (const move of legalMovesFor(s, seat, other)) {
        const after = applyMove(s, { ...move, value: other });
        if (after.phase === 'GAME_OVER' || visit(after)) return true;
      }
    }
    return false;
  };
  return visit(state);
}

/** Uses the queued numbers in order. Stops when a choice is needed, or when the turn is over. */
function advance(state: GameState): GameState {
  let s = state;
  for (;;) {
    if (s.phase === 'GAME_OVER') return s;
    // Special opening: all seven coins still at home, and the first two throws are 5 and 11
    // (either order). Then all seven come out at once.
    if (s.pending.length >= 2 && allCoinsAtHome(s, s.currentSeat) && isOpeningCombo(s.pending[0], s.pending[1])) {
      const mover = seatOf(s, s.currentSeat);
      s = drawAllAtOnce(s);
      s = addLog({ ...s, pending: s.pending.slice(2) }, `${mover.name} draws all ${COINS_PER_SEAT} coins with 5 and 11.`, mover.seat, RULE_OF.opening);
      continue;
    }
    if (s.pending.length === 0) {
      if (s.owed) {
        // A capture owed one more throw. It comes after the queued numbers.
        const name = seatOf(s, s.currentSeat).name;
        return addLog({ ...s, phase: 'AWAIT_THROW', rolling: true, owed: false, killThrow: true }, `${name} throws again.`, s.currentSeat, RULE_OF.kill);
      }
      return endTurn(s);
    }
    // Until all seven coins of a seat have been drawn once, a power number draws a home coin automatically.
    // After that, a power number is the player's choice, even when a killed coin is back at home.
    const forced = s.pending.find((value) => mustDraw(s, s.currentSeat, value));
    if (forced !== undefined) {
      const plan = drawMove(s, s.currentSeat, forced)!;
      s = applyMove(s, { ...plan, value: forced });
      continue;
    }
    const mover = seatOf(s, s.currentSeat);
    // A queued number with no legal move at all is cancelled now, and shown as no move. A number that another
    // queued number could make usable (the 5 draws a coin, then the 4 can move it) is kept until then.
    const dead = s.pending.find((value) => legalMovesFor(s, s.currentSeat, value).length === 0 && !couldRevive(s, value));
    if (dead !== undefined) {
      const idx = s.pending.indexOf(dead);
      const pending = [...s.pending.slice(0, idx), ...s.pending.slice(idx + 1)];
      s = addLog({ ...s, pending }, `${mover.name}'s ${dead} has no move, so it is cancelled.`, mover.seat, RULE_OF.move);
      continue;
    }
    // Otherwise any queued number may be used, so the choice is over all of them together.
    const options = legalOptions(s, s.currentSeat);
    if (options.length === 0) {
      s = addLog({ ...s, pending: [] }, `${mover.name} has no legal move with ${s.pending.join(', ')}.`, mover.seat, RULE_OF.move);
      continue;
    }
    if (options.length === 1) {
      s = applyMove(s, options[0]);
      continue;
    }
    return { ...s, phase: 'AWAIT_MOVE' };
  }
}

/** Carries out one move with the head number, and removes that number from the queue. */
function applyMove(state: GameState, move: Move): GameState {
  const next = move.draws ? performDraw(state, move) : performTrackMove(state, move);
  const owed = next.owed || move.capturedCoinId !== null;
  // Remove the number that was used (the chosen one), leaving the others.
  const used = move.value ?? state.pending[0];
  const idx = next.pending.indexOf(used);
  const pending = idx >= 0 ? [...next.pending.slice(0, idx), ...next.pending.slice(idx + 1)] : next.pending.slice(1);
  return finishIfWon({ ...next, pending, owed, phase: 'AWAIT_MOVE' });
}

function resolveMove(state: GameState, action: Extract<GameAction, { type: 'MOVE' }>): ApplyResult {
  if (state.phase !== 'AWAIT_MOVE') return fail('There is no move to make right now.');
  if (action.seat !== state.currentSeat) return fail('It is not your turn.');
  const coin = coinById(state, action.coinId);
  if (!coin || coin.seat !== action.seat) return fail('That coin does not belong to you.');
  if (coin.state === 'HOME') return fail('Draw coins to your home place first.');
  const value = action.value ?? state.pending[0];
  if (value === undefined || !state.pending.includes(value)) return fail('That number is not waiting to be used.');
  if (mustDraw(state, action.seat, value)) return fail('Draw coins to your home place before moving.');
  const move = computeMove(state, coin, value);
  if (!move) return fail('That coin cannot move with this number.');
  return ok(advance(applyMove(state, { ...move, value })));
}

/** Draws the home coins for an entry throw onto the home place. */
function resolveEnter(state: GameState, action: Extract<GameAction, { type: 'ENTER' }>): ApplyResult {
  if (state.phase !== 'AWAIT_MOVE') return fail('There is no draw to make right now.');
  if (action.seat !== state.currentSeat) return fail('It is not your turn.');
  const value = action.value ?? state.pending[0];
  if (value === undefined || !state.pending.includes(value)) return fail('That number is not waiting to be used.');
  const plan = drawMove(state, action.seat, value);
  if (!plan || !plan.draws) return fail('No coins can be drawn with this number.');
  return ok(advance(applyMove(state, { ...plan, value })));
}

/** Moves one track coin. Assumes the move has already been validated. */
function performTrackMove(state: GameState, move: Move): GameState {
  const coin = coinById(state, move.coinId);
  if (!coin) return state;
  const mover = seatOf(state, coin.seat);
  let captured: Coin | undefined;
  if (move.capturedCoinId) captured = coinById(state, move.capturedCoinId);

  const coins = state.coins.map((c) => {
    if (c.id === coin.id) {
      return {
        ...c,
        state: move.finishes ? ('FINISHED' as const) : ('ON_BOARD' as const),
        pathIndex: move.to,
      };
    }
    if (captured && c.id === captured.id) {
      return { ...c, state: 'HOME' as const, pathIndex: -1 };
    }
    return c;
  });

  const captures = state.captures.map((n, i) => (i === mover.seat && captured ? n + 1 : n));
  // A coin moving from the roaming area into the pivot is one pivot entry for its owner.
  const enters = coin.pathIndex <= ROAMING_LAST_INDEX && move.to > ROAMING_LAST_INDEX;
  const pivotEntries = pivotEntryCounts(state).map((n, i) => (enters && i === mover.seat ? n + 1 : n));
  let next: GameState = { ...state, coins, captures, pivotEntries };
  if (enters) next = awardFirst(next, 'first-pivot', mover.seat);
  if (move.finishes) next = awardFirst(next, 'first-centre', mover.seat);

  if (captured) {
    const victim = seatOf(next, captured.seat);
    next = bump(next, 'lost', captured.seat);
    next = recordKill(next, mover.seat, captured.seat);
    next = addLog(
      next,
      `${mover.name} killed ${victim.name}'s coin ${coinNo(captured)}. It goes home.`,
      mover.seat,
      RULE_OF.kill,
    );
  } else if (move.finishes) {
    next = addLog(next, `${mover.name} brought a coin to the centre.`, mover.seat, RULE_OF.centre);
  } else {
    const steps = move.value ?? move.to - move.from;
    next = addLog(next, `${mover.name} moved coin ${coinNo(coin)} ${steps} steps.`, mover.seat, RULE_OF.move);
  }
  return next;
}

/** Draws home coins onto the home place. Assumes the draw has already been validated. */
function performDraw(state: GameState, plan: Move): GameState {
  const mover = seatOf(state, state.currentSeat);
  const draws = plan.draws ?? [];
  const captured = plan.capturedCoinId ? coinById(state, plan.capturedCoinId) : undefined;
  const drawn = new Set(draws);
  const coins = state.coins.map((c) => {
    if (drawn.has(c.id)) return { ...c, state: 'ON_BOARD' as const, pathIndex: plan.to, everDrawn: true };
    if (captured && c.id === captured.id) return { ...c, state: 'HOME' as const, pathIndex: -1 };
    return c;
  });
  const captures = state.captures.map((n, i) => (i === mover.seat && captured ? n + 1 : n));
  // A single coin walking out to an X cell can land in the pivot: that is a pivot entry too.
  const enters = draws.length > 0 && plan.to > ROAMING_LAST_INDEX;
  const pivotEntries = pivotEntryCounts(state).map((n, i) => (enters && i === plan.seat ? n + 1 : n));
  let next: GameState = { ...state, coins, captures, pivotEntries };
  if (draws.length > 0) next = awardFirst(next, 'first-draw', mover.seat);
  if (enters) next = awardFirst(next, 'first-pivot', mover.seat);
  next = addLog(next, `${mover.name} drew ${draws.length} coin(s) to the home place.`, mover.seat, RULE_OF.comeOut);
  if (captured) {
    const victim = seatOf(next, captured.seat);
    next = bump(next, 'lost', captured.seat);
    next = recordKill(next, mover.seat, captured.seat);
    next = addLog(next, `${mover.name} killed ${victim.name}'s coin ${coinNo(captured)}.`, mover.seat, RULE_OF.kill);
  }
  return next;
}


function resolvePassAck(state: GameState, action: Extract<GameAction, { type: 'ACK_PASS' }>): ApplyResult {
  if (state.phase !== 'PASS_DEVICE') return fail('No pass is pending.');
  if (action.seat !== state.passTo) return fail('This is not your device yet.');
  return ok({ ...state, phase: 'AWAIT_THROW', passTo: null });
}

/** Test mode only: marks a coin finished so the win condition can be tested. */
function resolveTestFinish(
  state: GameState,
  action: Extract<GameAction, { type: 'TEST_FINISH_COIN' }>,
): ApplyResult {
  if (!state.config.allowTestThrows) return fail('Test actions are turned off.');
  const coin = coinById(state, action.coinId);
  if (!coin || coin.seat !== action.seat) return fail('That coin does not belong to this seat.');
  if (coin.state === 'FINISHED') return fail('That coin is already finished.');
  const coins = state.coins.map((c) =>
    c.id === coin.id ? { ...c, state: 'FINISHED' as const, pathIndex: FINISHED_INDEX } : c,
  );
  const next = addLog({ ...state, coins }, `[Test] ${seatOf(state, coin.seat).name} coin marked finished.`, coin.seat);
  return ok(finishIfWon(next));
}

function ok(state: GameState): ApplyResult {
  return { ok: true, state: { ...state, version: state.version + 1 } };
}

function fail(error: string): ApplyResult {
  return { ok: false, error };
}

/** Applies one action. Pure: the input state is never mutated. */
export function settlePlacings(state: GameState): GameState {
  return finishIfWon(state);
}

export function applyAction(state: GameState, action: GameAction): ApplyResult {
  if (state.phase === 'GAME_OVER') return fail('The game is over.');
  if (!seatExists(state, action.seat)) return fail('Unknown seat.');
  switch (action.type) {
    case 'PAUSE': {
      if (state.paused) return fail('The game is already paused.');
      return ok({ ...state, paused: { by: seatOf(state, action.seat).name, at: Date.now() } });
    }
    case 'RESUME': {
      if (!state.paused) return fail('The game is not paused.');
      const pausedMs = (state.pausedMs ?? 0) + Math.max(0, Date.now() - state.paused.at);
      return ok({ ...state, paused: null, pausedMs });
    }
    case 'THROW':
      return resolveThrow(state, action);
    case 'MOVE':
      return state.paused ? fail('The game is paused.') : resolveMove(state, action);
    case 'ENTER':
      return state.paused ? fail('The game is paused.') : resolveEnter(state, action);
    case 'ACK_PASS':
      return resolvePassAck(state, action);
    case 'TEST_FINISH_COIN':
      return resolveTestFinish(state, action);
    default:
      return fail('Unknown action.');
  }
}

function seatExists(state: GameState, seat: number): boolean {
  return Number.isInteger(seat) && seat >= 0 && seat < state.config.seats.length;
}

export function currentSeatIsHuman(state: GameState): boolean {
  return isHumanSeat(state.config, state.currentSeat);
}

export function seatFinishedCount(state: GameState, seat: number): number {
  return finishedCount(state, seat);
}
