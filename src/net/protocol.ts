import type { ClientAction, GameState } from '../game/types';
import type { Reaction } from '../game/reactions';

/**
 * Messages between the browser and the room server (PRD 11.2 and 11.4).
 * The server decides the seat from the player's token, never from the client.
 */
export type ClientMessage =
  | { type: 'join'; token?: string; name?: string }
  | { type: 'action'; expectedVersion: number; action: ClientAction }
  | { type: 'chat'; text: string }
  /** Team Up lobby: move a player to another team slot. The host can move anyone; others move only themselves. */
  | { type: 'move'; player: number; toSlot: number }
  /** Team Up lobby: the host starts the game once everyone has joined. */
  | { type: 'start' }
  /** A reaction to the whole table (see reactions.ts). The server checks it and the sender's seat. */
  | { type: 'react'; reaction: Reaction }
  /** After the game is over: this player votes to play again. Everyone still in the room must agree. */
  | { type: 'rematch' };

/** What the player sets up before creating a room. */
export type OnlineSetup =
  | { mode: 'standard'; players: 2 | 3 | 4 }
  | { mode: 'team'; players: number; teamSize: number };

/** One player in a Team Up lobby. */
export interface LobbyPlayer {
  index: number;
  name: string | null;
  joined: boolean;
  /** The team slot (0 to 3) the player is in. */
  slot: number;
}

/** The Team Up lobby as the room shows it. The game cannot start from it yet (rules pending). */
export interface LobbyView {
  players: LobbyPlayer[];
  slots: number[][];
  teamSize: number;
  /** The player index that starts the game (the first to join). */
  host: number;
  /** Team Up (teams share a seat) or standard (each player has a seat). */
  teamMode: boolean;
  /** Has the host started the game? Once started, the room plays and this lobby is done. */
  started: boolean;
  /** Once started: the team seat each player's team plays from (-1 if none). */
  seatOf: number[];
}

/** Rematch votes after a game: the seats that said yes, and how many seats must say yes. */
export interface RematchView {
  seats: number[];
  needed: number;
}

export type ServerMessage =
  | { type: 'welcome'; roomId: string; seat: number; token: string }
  | { type: 'state'; state: GameState; claimedSeats: number[]; waitingFor: number[]; lobby?: LobbyView; rematch?: RematchView; serverNow?: number; offlineSeats?: number[]; stalled?: boolean }
  | { type: 'error'; message: string }
  /** The room is closing (nobody was playing). The connection ends right after this. */
  | { type: 'closed'; reason: string }
  | { type: 'chat'; seat: number; name: string; text: string }
  | { type: 'reaction'; id: number; seat: number; name: string; reaction: Reaction };

export type CreateRoomRequest = OnlineSetup;

export interface CreateRoomResponse {
  roomId: string;
}
