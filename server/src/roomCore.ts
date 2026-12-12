import { chooseBotAction, chooseBotThrow } from '../../src/game/botEngine';
import { actionForMove } from '../../src/game/movementEngine';
import { DEFAULT_ENTRY_POLICY, DEFAULT_EXTRA_TURN_POLICY } from '../../src/game/entryEngine';
import { applyAction, createGame } from '../../src/game/gameEngine';
import { buildSeats, cleanPlayerName, validateSetup, type SetupRequest } from '../../src/game/playerConfig';
import { rollSeeds } from '../../src/game/seedEngine';
import { autoSplit, movePlayer, teamSetupProblems, type TeamLayout } from '../../src/game/teamLayout';
import { activeMemberIndex, buildLobbySeats } from '../../src/game/teamSeats';
import type { ClientAction, GameConfig, GameState } from '../../src/game/types';
import type { LobbyView, RematchView } from '../../src/net/protocol';

/**
 * The authoritative room logic (PRD 11.4). Pure TypeScript with no Cloudflare
 * APIs, so it can be unit tested. The Durable Object only stores it and talks
 * over WebSockets.
 */
export interface RoomData {
  roomId: string;
  config: GameConfig;
  game: GameState;
  /** Seat token → seat index. Tokens let a player reconnect to their seat. */
  tokens: Record<string, number>;
  createdAt: number;
  lastActiveAt: number;
  /** The last time a person did something (not the game throwing for someone, and not a bot). Missing in older rooms. */
  lastManualAt?: number;
  /** Team Up lobby. Present only for a Team Up room, which waits in the lobby (rules pending). */
  lobby?: LobbyData;
  /** After the game is over: the seats that voted to play again. */
  rematch?: number[];
}

export interface LobbyData extends TeamLayout {
  /** Players in the room (2 to 8 for Team Up, 2 to 4 for standard). */
  players: number;
  /** Team Up (teams share a seat) or standard (each player has a seat). */
  teamMode: boolean;
  /** A name for each player index. Empty until that player joins. */
  names: string[];
  /** Set when the host starts the game. The room then plays from its team seats. */
  started?: boolean;
  /** Once started: the team seat for each player index (-1 if none). */
  seatOf?: number[];
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface RoomCreateRequest extends SetupRequest {
  roomId: string;
  /** Team Up: the players and their team layout. When set, the room is a Team Up lobby. */
  lobby?: { players: number; teamSize: number; teamMode: boolean };
}

import { INACTIVE_MS, PAUSED_MAX_MS } from '../../src/game/inactivity';
/** Rooms that are not in a game (waiting for players, or finished) are kept this long (PRD 11.5). */
export const LONG_IDLE_MS = 24 * 60 * 60 * 1000;

export class RoomCore {
  private data: RoomData;

  private constructor(data: RoomData) {
    this.data = data;
  }

  static create(request: RoomCreateRequest, now: number = Date.now()): RoomCore {
    if (request.lobby) return RoomCore.createTeamLobby(request, now);
    const problems = validateSetup(request);
    if (problems.length) throw new Error(problems.join(' '));
    const config: GameConfig = {
      seats: buildSeats(request),
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      // Online play still uses test mode, since the seed mapping is not yet confirmed (PRD gate G2).
      allowTestThrows: true,
      // Each human has their own device online, so the pass screen is not used.
      passDevice: false,
      teamMode: false,
    };
    return new RoomCore({
      roomId: request.roomId,
      config,
      game: createGame(config),
      tokens: {},
      createdAt: now,
      lastActiveAt: now,
    });
  }

  /** A Team Up room: the players wait in the lobby, and the game cannot start from it yet. */
  static createTeamLobby(request: RoomCreateRequest, now: number): RoomCore {
    const lobby = request.lobby!;
    const teamMode = lobby.teamMode;
    const size = teamMode ? lobby.teamSize : 1;
    const problems = teamMode
      ? teamSetupProblems(lobby.players, size)
      : lobby.players < 2 || lobby.players > 4
        ? ['A standard room has 2 to 4 players.']
        : [];
    if (problems.length) throw new Error(problems.join(' '));
    const layout = autoSplit(lobby.players, size);
    // The engine needs some game to hold; a Team Up room never plays it (see actionFor).
    const config: GameConfig = {
      seats: buildSeats({ totalSeats: 2, humanCount: 2, names: [], botLevel: 'mixed', teamMode: false }),
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      allowTestThrows: true,
      passDevice: false,
      teamMode: false,
    };
    return new RoomCore({
      roomId: request.roomId,
      config,
      game: createGame(config),
      tokens: {},
      createdAt: now,
      lastActiveAt: now,
      lobby: { players: lobby.players, teamMode, teamSize: size, slots: layout.slots, names: Array.from({ length: lobby.players }, () => '') },
    });
  }

  static fromData(data: RoomData): RoomCore {
    return new RoomCore(data);
  }

  snapshot(): RoomData {
    return this.data;
  }

  state(): GameState {
    return this.data.game;
  }

  roomId(): string {
    return this.data.roomId;
  }

  claimedSeats(): number[] {
    const lobby = this.data.lobby;
    const players = [...new Set(Object.values(this.data.tokens))];
    const seats = lobby?.started ? players.map((p) => lobby.seatOf?.[p] ?? -1).filter((s) => s >= 0) : players;
    return [...new Set(seats)].sort((a, b) => a - b);
  }

  /** The seat a joined player plays from. A Team Up player plays from their team's seat. */
  seatOfPlayer(player: number): number | undefined {
    const lobby = this.data.lobby;
    if (!lobby?.started) return player;
    const seat = lobby.seatOf?.[player] ?? -1;
    return seat >= 0 ? seat : undefined;
  }

  humanSeats(): number[] {
    if (this.data.lobby && !this.data.lobby.started) return Array.from({ length: this.data.lobby.players }, (_, i) => i);
    return this.data.config.seats.filter((s) => s.kind === 'human').map((s) => s.seat);
  }

  /** Human seats nobody has joined yet. The game waits until this is empty. */
  waitingFor(): number[] {
    const claimed = new Set(this.claimedSeats());
    return this.humanSeats().filter((seat) => !claimed.has(seat));
  }

  /** The Team Up lobby as every player sees it, or null for a normal room. */
  lobbyView(): LobbyView | null {
    const lobby = this.data.lobby;
    if (!lobby) return null;
    const joined = new Set(this.claimedSeats());
    return {
      started: lobby.started === true,
      teamMode: lobby.teamMode,
      seatOf: lobby.seatOf ?? [],
      players: Array.from({ length: lobby.players }, (_, i) => ({
        index: i,
        name: joined.has(i) ? lobby.names[i] : null,
        joined: joined.has(i),
        slot: lobby.slots.findIndex((s) => s.includes(i)),
      })),
      slots: lobby.slots,
      teamSize: lobby.teamSize,
      host: 0,
    };
  }

  /** Team Up: a player moves themselves to another team, before the game starts. */
  moveInLobby(token: string | undefined, player: number, toSlot: number): Result {
    const lobby = this.data.lobby;
    if (!lobby) return { ok: false, error: 'Teams can only be changed in a Team Up room.' };
    if (lobby.started) return { ok: false, error: 'The game has started, so the teams are set.' };
    if (!lobby.teamMode) return { ok: false, error: 'Standard rooms have no teams.' };
    const mine = token === undefined ? undefined : this.data.tokens[token];
    if (mine === undefined) return { ok: false, error: 'Join the room first.' };
    if (mine !== player) return { ok: false, error: 'You can only move yourself.' };
    const next = movePlayer({ teamSize: lobby.teamSize, slots: lobby.slots }, player, toSlot);
    if (!next) return { ok: false, error: 'That team is full.' };
    lobby.slots = next.slots;
    return { ok: true };
  }

  /**
   * A player joins. A known token gets its place back. A new player takes the first open place,
   * and the name they typed becomes that player's name (names must be unique in the room).
   */
  join(token: string | undefined, name?: string, now: number = Date.now(), connected?: readonly string[]): Result<{ seat: number; token: string }> {
    this.data.lastActiveAt = now;
    this.data.lastManualAt = now;
    if (token !== undefined && this.data.tokens[token] !== undefined) {
      return { ok: true, seat: this.data.tokens[token], token };
    }
    if (this.data.lobby?.started) return this.takeOver(connected, name);
    if (this.data.lobby) return this.joinLobby(token, name, now);
    const open = this.waitingFor()[0];
    if (open === undefined) return this.takeOver(connected, name);
    const typed = cleanPlayerName(name ?? '');
    if (typed) {
      const taken = this.data.config.seats.some(
        (s) => this.claimedSeats().includes(s.seat) && s.name.toLowerCase() === typed.toLowerCase(),
      );
      if (taken) return { ok: false, error: 'That name is already taken in this room. Pick another.' };
      this.setSeatName(open, typed);
    }
    const newToken = generateToken();
    this.data.tokens[newToken] = open;
    return { ok: true, seat: open, token: newToken };
  }

  /** The seat and name behind a player's token, for chat. Chat is not stored in the room. */
  senderFor(token: string | undefined): { seat: number; name: string } | null {
    if (token === undefined) return null;
    const player = this.data.tokens[token];
    if (player === undefined) return null;
    const seat = this.seatOfPlayer(player);
    if (seat === undefined) return null;
    const name = this.data.lobby?.names[player] || this.data.game.config.seats[seat]?.name || `Player ${player + 1}`;
    return { seat, name };
  }

  private joinLobby(token: string | undefined, name: string | undefined, now: number): Result<{ seat: number; token: string }> {
    const lobby = this.data.lobby!;
    this.data.lastActiveAt = now;
    this.data.lastManualAt = now;
    const open = this.waitingFor()[0];
    if (open === undefined) return { ok: false, error: 'This room is full.' };
    const typed = cleanPlayerName(name ?? '');
    const label = typed || `Player ${open + 1}`;
    const taken = lobby.names.some((n, i) => i !== open && this.claimedSeats().includes(i) && n.toLowerCase() === label.toLowerCase());
    if (typed && taken) return { ok: false, error: 'That name is already taken in this room. Pick another.' };
    lobby.names[open] = label;
    const newToken = generateToken();
    this.data.tokens[newToken] = open;
    return { ok: true, seat: open, token: newToken };
  }

  /**
   * A new player (invited by the room code) takes the place of a player who disconnected.
   * Only a human whose connection is closed can be replaced, and only once the game is on.
   */
  private takeOver(connected: readonly string[] | undefined, name: string | undefined): Result<{ seat: number; token: string }> {
    const full: Result<{ seat: number; token: string }> = { ok: false, error: 'This room is full.' };
    if (!connected || this.data.game.phase === 'GAME_OVER') return full;
    const online = new Set(connected.map((t) => this.data.tokens[t]).filter((p) => p !== undefined));
    const player = [...new Set(Object.values(this.data.tokens))].find((p) => !online.has(p));
    if (player === undefined) return full;
    const seat = this.seatOfPlayer(player);
    if (seat === undefined) return full;
    const typed = cleanPlayerName(name ?? '');
    const lobby = this.data.lobby;
    const label = typed || `Player ${player + 1}`;
    const clash = this.data.config.seats.some((s) => s.seat !== seat && s.name.toLowerCase() === label.toLowerCase());
    if (typed && clash) return { ok: false, error: 'That name is already taken in this room. Pick another.' };
    for (const t of Object.keys(this.data.tokens)) if (this.data.tokens[t] === player) delete this.data.tokens[t];
    const newToken = generateToken();
    this.data.tokens[newToken] = player;
    if (lobby) lobby.names[player] = label;
    if (!this.data.config.teamMode) this.setSeatName(seat, label);
    this.data.lastManualAt = Date.now();
    return { ok: true, seat, token: newToken };
  }

  /** Human seats whose player has left (their connection is closed). Only once the game is on. */
  offlineSeats(connected: readonly string[]): number[] {
    if (this.data.lobby && !this.data.lobby.started) return [];
    if (this.waitingFor().length > 0) return [];
    const online = new Set(this.seatsOnline(connected));
    return this.claimedSeats().filter((s) => !online.has(s) && this.data.config.seats[s]?.kind === 'human');
  }

  /** True when fewer than two seats (people online, plus bots) can play, so the game must wait for an invited player. */
  stalled(connected: readonly string[]): boolean {
    if (this.data.game.phase === 'GAME_OVER') return false;
    const off = this.offlineSeats(connected);
    if (!off.length) return false;
    return this.data.config.seats.length - off.length < 2;
  }

  /** True when the seat to play is an absent human and enough players remain to carry on. */
  private absentTurn(connected: readonly string[] | undefined): boolean {
    if (!connected) return false;
    const off = this.offlineSeats(connected);
    return off.includes(this.data.game.currentSeat) && !this.stalled(connected);
  }

  private setSeatName(seat: number, name: string): void {
    const rename = (seats: GameConfig['seats']) => seats.map((s) => (s.seat === seat ? { ...s, name } : s));
    this.data.config = { ...this.data.config, seats: rename(this.data.config.seats) };
    this.data.game = {
      ...this.data.game,
      config: { ...this.data.game.config, seats: rename(this.data.game.config.seats) },
    };
  }

  /**
   * The host starts the game with the players who have joined (at least two). Team Up: each team
   * with a joined player is one seat. Standard: each joined player has a seat. Players who have not
   * joined take no seat.
   */
  startGame(token: string | undefined, now: number = Date.now()): Result {
    const lobby = this.data.lobby;
    if (!lobby) return { ok: false, error: 'Only an online room is started from the lobby.' };
    if (lobby.started) return { ok: false, error: 'The game has already started.' };
    if (token === undefined || this.data.tokens[token] !== 0) return { ok: false, error: 'Only the host can start the game.' };
    const joined = new Set(this.claimedSeats());
    const layout: TeamLayout = { teamSize: lobby.teamSize, slots: lobby.slots };
    let seats;
    try {
      seats = buildLobbySeats(layout, joined, lobby.teamMode, (p) => lobby.names[p] || `Player ${p + 1}`);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Not enough players to start.' };
    }
    const config: GameConfig = {
      seats,
      entryPolicy: DEFAULT_ENTRY_POLICY,
      extraTurnPolicy: DEFAULT_EXTRA_TURN_POLICY,
      allowTestThrows: true,
      passDevice: false,
      teamMode: lobby.teamMode,
    };
    // Each joined player's seat: the seat of their team (Team Up) or their own seat (standard).
    const seatOfTeam = new Map<number, number>();
    seats.forEach((seat, index) => seatOfTeam.set(index, index));
    lobby.seatOf = Array.from({ length: lobby.players }, (_, player) => {
      if (!joined.has(player)) return -1;
      if (!lobby.teamMode) return seats.findIndex((s) => s.name === (lobby.names[player] || `Player ${player + 1}`));
      const slot = lobby.slots.findIndex((s) => s.includes(player));
      return seats.findIndex((s) => s.teamId === `T${slot + 1}`);
    });
    lobby.started = true;
    this.data.config = config;
    this.data.game = createGame(config);
    this.data.lastActiveAt = now;
    this.data.lastManualAt = now;
    return { ok: true };
  }

  /** Seats of the players whose connections are open (`connected` holds their tokens). */
  private seatsOnline(connected: readonly string[]): number[] {
    const seats = connected.flatMap((t) => {
      const player = this.data.tokens[t];
      const seat = player === undefined ? undefined : this.seatOfPlayer(player);
      return seat === undefined ? [] : [seat];
    });
    return [...new Set(seats)].sort((a, b) => a - b);
  }

  /** Rematch votes so far, and how many seats must agree (everyone still in the room). Null before the game is over. */
  rematchView(connected: readonly string[]): RematchView | null {
    if (this.data.game.phase !== 'GAME_OVER') return null;
    const online = this.seatsOnline(connected);
    const seats = (this.data.rematch ?? []).filter((s) => online.includes(s));
    return { seats, needed: Math.max(online.length, 1) };
  }

  /** Starts a fresh game, with the same players and rules, once every player still in the room has voted. */
  private settleRematch(connected: readonly string[]): boolean {
    const view = this.rematchView(connected);
    if (!view || view.seats.length < view.needed || view.needed < 2) return false;
    // The version keeps counting up, so no player's screen mistakes the new game for an old one.
    this.data.game = { ...createGame(this.data.config), version: this.data.game.version + 1 };
    this.data.rematch = [];
    return true;
  }

  /** A player votes to play again. The game restarts when everyone in the room has voted. */
  voteRematch(token: string | undefined, connected: readonly string[], now: number = Date.now()): Result<{ restarted: boolean }> {
    const player = token === undefined ? undefined : this.data.tokens[token];
    const seat = player === undefined ? undefined : this.seatOfPlayer(player);
    if (seat === undefined) return { ok: false, error: 'Join the room before asking for a rematch.' };
    if (this.data.game.phase !== 'GAME_OVER') return { ok: false, error: 'The game is not over yet.' };
    this.data.lastActiveAt = now;
    this.data.lastManualAt = now;
    this.data.rematch = [...new Set([...(this.data.rematch ?? []), seat])];
    return { ok: true, restarted: this.settleRematch(connected) };
  }

  /** A player left the room: if everyone who stayed has already voted, the rematch starts. */
  rematchAfterLeave(connected: readonly string[]): boolean {
    return this.settleRematch(connected);
  }

  /** Someone did something (chat, a reaction, joining): the room is not inactive. */
  touch(now: number = Date.now()): void {
    this.data.lastManualAt = now;
  }

  /** True while a game is being played (everyone has joined, and it is not over). */
  private inGame(): boolean {
    if (this.data.lobby && !this.data.lobby.started) return false;
    return this.waitingFor().length === 0 && this.data.game.phase !== 'GAME_OVER';
  }

  /** When this room should be closed if nothing happens before then. */
  expiryAt(): number {
    if (this.inGame()) {
      const since = this.data.lastManualAt ?? this.data.lastActiveAt;
      return since + (this.data.game.paused ? PAUSED_MAX_MS : INACTIVE_MS);
    }
    return this.data.lastActiveAt + LONG_IDLE_MS;
  }

  /** Why the room is closing now, for the players. */
  closingReason(): string {
    return this.inGame() ? 'The room was closed after 2 minutes of inactivity.' : 'The room expired.';
  }

  actionFor(token: string | undefined, expectedVersion: number, action: ClientAction, now: number = Date.now()): Result {
    this.data.lastActiveAt = now;
    const player = token === undefined ? undefined : this.data.tokens[token];
    const seat = player === undefined ? undefined : this.seatOfPlayer(player);
    if (seat === undefined) return { ok: false, error: 'Join the room before playing.' };
    if (this.data.lobby && !this.data.lobby.started) return { ok: false, error: 'Start the game first. The host starts it once everyone has joined.' };
    if (this.waitingFor().length > 0) {
      return { ok: false, error: 'Waiting for every player to join before the game starts.' };
    }
    if (expectedVersion !== this.data.game.version) {
      return { ok: false, error: 'Out of date: the board changed. Your move was not applied.' };
    }
    // PRD 11.4: the server, not the client, rolls the seeds.
    if (action.type === 'TEST_FINISH_COIN') {
      return { ok: false, error: 'Test actions are not available in online games.' };
    }
    // Team Up: the team's members take turns, so only the member whose turn it is may play it.
    const game = this.data.game;
    const seatCfg = this.data.config.seats[seat];
    if (this.data.config.teamMode && seatCfg?.memberIds && seatCfg.memberIds.length > 1 && game.currentSeat === seat && (action.type === 'THROW' || action.type === 'MOVE' || action.type === 'ENTER')) {
      const idx = activeMemberIndex(seatCfg, game.teamTurns, seat);
      if (player !== seatCfg.memberIds[idx]) {
        return { ok: false, error: `It is ${seatCfg.members?.[idx] ?? 'your teammate'}'s turn.` };
      }
    }
    const authoritative: ClientAction =
      action.type === 'THROW' ? { type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() }, ...(action.auto === true ? { auto: true } : {}) } : action;
    const result = applyAction(this.data.game, { ...authoritative, seat });
    if (!result.ok) return { ok: false, error: result.error };
    this.data.game = result.state;
    // The game throwing for an absent player does not count as someone being there.
    if (!(action.type === 'THROW' && action.auto === true)) this.data.lastManualAt = now;
    return { ok: true };
  }

  /** True when the server should play a bot turn now. */
  needsBotStep(connected?: readonly string[]): boolean {
    if (this.data.lobby && !this.data.lobby.started) return false;
    if (this.data.game.paused) return false;
    if (this.waitingFor().length > 0) return false;
    const game = this.data.game;
    if (game.phase !== 'AWAIT_THROW' && game.phase !== 'AWAIT_MOVE') return false;
    return this.data.config.seats[game.currentSeat]?.kind === 'bot' || this.absentTurn(connected);
  }

  /** True when the next step is for a player who left (it waits a little for them to come back). */
  nextStepIsAbsent(connected: readonly string[]): boolean {
    return this.data.config.seats[this.data.game.currentSeat]?.kind !== 'bot' && this.absentTurn(connected);
  }

  /** Plays one bot action through the same engine as humans. */
  botStep(now: number = Date.now(), connected?: readonly string[]): boolean {
    if (!this.needsBotStep(connected)) return false;
    const game = this.data.game;
    const seat = game.currentSeat;
    if (game.phase === 'AWAIT_THROW') {
      const source = chooseBotThrow(game);
      const result = applyAction(game, { type: 'THROW', seat, source });
      if (!result.ok) return false;
      this.data.game = result.state;
    } else if (game.pending.length) {
      const move = chooseBotAction(game, seat);
      if (!move) return false;
      const result = applyAction(game, { ...actionForMove(move), seat });
      if (!result.ok) return false;
      this.data.game = result.state;
    }
    this.data.lastActiveAt = now;
    return true;
  }
}

const TOKEN_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

function generateToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => TOKEN_ALPHABET[b % TOKEN_ALPHABET.length]).join('');
}
