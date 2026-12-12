import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { HOME_SIDE_TURNS, HOME_SIDES, type HomeSide } from '../../game/boardConfig';
import type { SeatConfig } from '../../game/playerConfig';
import { normaliseTurns } from '../../game/coords';
import { Board, coinPoint, type BoardSeat } from '../Board';
import { rotatePoint } from '../boardGeometry';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import { applyFeedbackSettings, play as playSound, playClip, preloadClips } from '../sound';
import { t } from '../../i18n';
import { openFeedback } from '../FeedbackDialog';
import { GameSettingsSheet } from '../GameSettingsSheet';
import { MenuItem } from '../MenuItems';
import { startPlayTimer, track } from '../../diagnostics/analytics';
import { recordFinishedGame } from '../../account/account';
import { formatClock, gameElapsedMs, gameSeconds } from '../../game/gameClock';
import { anonymiseLine, describeGame, describeOptions, describeSituation, recordStep, setClockProvider, setSnapshotProvider } from '../../diagnostics/stepLog';
import { setReportContext } from '../../diagnostics/report';
import { useGameSounds } from '../useGameSounds';
import { coinsYetToDraw, legalOptions } from '../../game/movementEngine';
import { chooseBotAction, chooseBotThrow } from '../../game/botEngine';
import { actionForMove } from '../../game/movementEngine';

import { throwKind, rollSeeds } from '../../game/seedEngine';
import { ThrowField } from '../ThrowField';
import { OnlineChat } from '../OnlineChat';
import { KillFx, killWord } from '../KillFx';
import { HomeIcon } from '../ScreenBar';
import { VIEW } from '../boardGeometry';
import { buildSeedLayout, launchFromHome, type SeedLayout } from '../throwLayout';
import { CentreCelebration } from '../CentreCelebration';
import { usedThrows } from '../../game/turnSequence';
import { commentate } from '../../game/commentary';
import { Replay, recordFrame, type ReplayFrame } from '../Replay';
import { gameAwards } from '../../game/awards';
import { BADGES, badgesOfSeat, isRevengeKill } from '../../game/badges';
import { notify } from '../toastBus';
import { getCatalog, loadCatalog, useCatalog } from '../../catalog/catalogStore';
import { GameOverScreen } from '../GameOverScreen';
import { usePresenceBeat } from '../../net/presence';
import { AttackFx, ReactionBadges, ReactionTray } from '../Reactions';
import { REACTION_SHOW_MS, attackIcon, type AttackKind, type Reaction, type ReactionEvent } from '../../game/reactions';
import { ConfirmDialog } from '../ConfirmDialog';
import { RulePopup, RulesSheet } from '../RulesList';
import { appendHistory, clearGame, loadSettings, saveGame, saveSettings, type Settings } from '../../persist/store';
import { SEAT_COLORS } from '../../game/playerConfig';
import { INACTIVE_MS, PAUSED_MAX_MS } from '../../game/inactivity';
import { activeMemberIndex } from '../../game/teamSeats';
import type { Coin, GameConfig, GameState, LogEntry, Move } from '../../game/types';
import { tCommentary, tError, tLog } from '../../i18n/logText';

export interface GameScreenProps {
  transport: GameTransport;
  mode: 'local' | 'online';
  /** Online only: the seat this browser controls. */
  mySeat: number | null;
  /** Online Team Up: which player in the room this browser is (teammates take turns, so the seat alone is not enough). */
  myPlayer?: number | null;
  settings: Settings;
  inviteLink?: string | null;
  onHome: () => void;
  onNewGame: () => void;
  /** Pass and play: play again with the same players and rules. */
  onRematch?: (config: GameConfig) => void;
  /** Developer tools, shown inside the menu (development builds only). */
  devItems?: React.ReactNode;
  /** True while the game animates away for a new game. */
  leaving?: boolean;
  /** The room server address (for the live player count). */
  apiBase?: string;
  /** Pass and play: how many people are on this device (a Team Up game counts every player). */
  presencePlayers?: number;
}

interface Anim {
  coinId: string;
  index: number;
  target: number;
  /** Time per cell (ms). A coin walking home after a kill moves faster. */
  stepMs?: number;
}

/** A kill, from the moment the killer's coin reaches the cell until the killed coin is home. */
interface KillEvent {
  id: number;
  seat: number;
  streak: number;
  /** A revenge kill: the victim had killed more of the killer's coins than the killer had of theirs. */
  revenge: boolean;
  /** The killed coin as it was on the track, before the kill. */
  victim: Coin;
  /** waiting: the killer's coin is still walking. pop: the word is on screen. walk: the victim walks home. */
  stage: 'waiting' | 'pop' | 'walk';
  /** Screen position (px) of the cell where the kill happened, set when the word pops up. */
  x: number;
  y: number;
}

const WALK_HOME_STEP_MS = 80;

const STEP_MS = 140;
/** Time a player has to throw once the Throw button appears. After this, the game throws for them. */
export const THROW_TIMEOUT_MS = 15000;
/** The waiting timer (throw and move) only starts after this much quiet time. */
export const TIMER_GRACE_MS = 5000;
/** Most throw numbers shown beside a home at once; a longer run shows "+N" for the earlier ones. */
const MAX_SEQUENCE_SHOWN = 6;
/** The strip beside a left or right home is short, so it shows fewer. */
const MAX_SEQUENCE_SHOWN_SIDE = 3;
/** Time from a throw until the seeds have landed, bounced and reached the tray. */
const SETTLE_MS = 2400;
/** Seconds from a throw until the seeds hit the ground (the clatter is timed to it). */
const SEEDS_LAND_S = 1.82;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function countsFor(coins: Coin[], seat: number) {
  const mine = coins.filter((c) => c.seat === seat);
  return {
    home: mine.filter((c) => c.state === 'HOME').length,
    board: mine.filter((c) => c.state === 'ON_BOARD').length,
    finished: mine.filter((c) => c.state === 'FINISHED').length,
  };
}

/** Where a home is drawn after the board has turned by the given quarter turns. */
function displaySideOf(side: HomeSide, turns: number): HomeSide {
  return HOME_SIDES[(HOME_SIDE_TURNS[side] + turns) % 4];
}

/**
 * The seat whose home is drawn at the bottom: the viewer. Online that is your own seat. Locally it is
 * the human whose turn it is, or the last human to play while a bot is moving.
 */
function viewerSeatOf(state: GameState, mode: 'local' | 'online', mySeat: number | null): number {
  if (mode === 'online') return mySeat ?? 0;
  if (state.config.seats[state.currentSeat]?.kind === 'human') return state.currentSeat;
  return state.lastHumanSeat ?? state.config.seats.find((s) => s.kind === 'human')?.seat ?? 0;
}

/** Quarter turns that bring the viewer's home to the bottom. */
function viewTurnsOf(state: GameState, mode: 'local' | 'online', mySeat: number | null): number {
  // Pass and play never turns the board: the first player is drawn at the bottom for the whole game.
  if (mode === 'local') {
    const first = state.config.seats[0]?.side ?? 'bottom';
    return normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[first]);
  }
  const side = state.config.seats[viewerSeatOf(state, mode, mySeat)]?.side ?? 'bottom';
  return normaliseTurns(HOME_SIDE_TURNS.bottom - HOME_SIDE_TURNS[side]);
}

/**
 * Phones and tablets tall enough: the four player boxes sit in the four corners, above and below the board
 * (see the corner layout in index.css). Very short screens keep the names beside the board.
 */
const CORNER_QUERY = '(max-width: 899px) and (min-height: 480px), (min-width: 900px) and (orientation: portrait)';
function useCornerLayout(): boolean {
  const supported = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const [match, setMatch] = useState(() => (supported ? window.matchMedia(CORNER_QUERY).matches : false));
  useEffect(() => {
    if (!supported) return;
    const mq = window.matchMedia(CORNER_QUERY);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [supported]);
  return match;
}

/**
 * Online: may this browser play the current turn? A Team Up team shares one seat, but its members take
 * turns, so only the member whose turn it is may throw or move.
 */
function memberMayAct(state: GameState, mySeat: number | null, myPlayer: number | null): boolean {
  if (mySeat === null || mySeat !== state.currentSeat) return false;
  const cfg = state.config.seats[state.currentSeat];
  if (!state.config.teamMode || !cfg?.memberIds || cfg.memberIds.length < 2 || myPlayer === null) return true;
  return cfg.memberIds[activeMemberIndex(cfg, state.teamTurns, state.currentSeat)] === myPlayer;
}

/** How many of a seat's coins are at the centre. */
function finishedBySeat(state: GameState, seat: number): number {
  return state.coins.filter((c) => c.seat === seat && c.state === 'FINISHED').length;
}

export function GameScreen({ transport, mode, mySeat, myPlayer = null, settings, inviteLink, onHome, onNewGame, onRematch, leaving = false, devItems, apiBase, presencePlayers }: GameScreenProps) {
  useCatalog();
  const cornerLayout = useCornerLayout();
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenTip, setShowFullscreenTip] = useState(false);
  const fullscreenTipShownRef = useRef(false);
  const screenRef = useRef<HTMLElement>(null);
  /** How far this device's clock is from the server's (online), in milliseconds. */
  const clockOffset = useRef(0);
  const [showSettings, setShowSettings] = useState(false);
  /** The Rules sheet: null = closed, 0 = open at the top, n = open at rule n. */
  const [rulesFocus, setRulesFocus] = useState<number | null>(null);
  const [rulesAll, setRulesAll] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => loadSettings().sound !== false);
  /** A question waiting for the player's answer in the game's own dialog (see ConfirmDialog). */
  const [askConfirm, setAskConfirm] = useState<'home' | 'new' | null>(null);
  useEffect(() => {
    if (leaving) setMenuOpen(false);
  }, [leaving]);
  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement === screenRef.current);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);
  const toggleFullscreen = async () => {
    setShowFullscreenTip(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (screenRef.current?.requestFullscreen) await screenRef.current.requestFullscreen();
      else setError(t('Fullscreen is not available in this browser.'));
    } catch {
      setError(t('Fullscreen is not available in this browser.'));
    }
  };
  const [anim, setAnim] = useState<Anim | null>(null);
  /** The kill in progress, if any (see KillEvent). */
  const [kill, setKill] = useState<KillEvent | null>(null);
  /** The latest throw as shown on the board (display only). id restarts the animation. */
  const [throwView, setThrowView] = useState<{ id: number; seeds: SeedLayout[]; value: number; kind: 'normal' | 'power' | null; seat: number | null } | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** The board area: a kill's word is placed on the cell it happened on. */
  const boardRef = useRef<HTMLElement>(null);
  /** Where the stage and board are on screen (px), so seeds can rest in the free space beside each home. */
  const [layout, setLayout] = useState<{ w: number; h: number; ox: number; oy: number; s: number } | null>(null);
  /** The id of the last throw drawn with seeds. Compared by id: online updates are new objects each time. */
  const lastThrowIdRef = useRef<number | null>(null);
  const prevCoinsRef = useRef<Coin[] | null>(null);
  const savedOverGameRef = useRef(false);
  /** Accumulated board angle, so the board always turns the short way round. */
  const viewDegRef = useRef(0);

  /** The newest state from the game. Actions and saves always use this one. */
  const liveState: GameState | null = update?.state ?? null;
  const liveStateRef = useRef(liveState);
  liveStateRef.current = liveState;
  // Get the voice clips ready, so one plays the moment it is needed.
  useEffect(() => {
    preloadClips();
    void loadCatalog();
  }, []);
  /** The throw whose seeds have finished settling. Until then, its number stays hidden. */
  const [settledThrowId, setSettledThrowId] = useState<number | null>(null);
  /** The board and numbers shown on screen. It lags behind while the seeds are in the air. */
  const [shownState, setShownState] = useState<GameState | null>(null);
  // While the game runs, the server counts the people in it (see presence.ts).
  const teamGame = !!liveState?.config.teamMode;
  usePresenceBeat(
    apiBase,
    mode === 'local' ? (teamGame ? 'team-local' : 'local') : teamGame ? 'team-online' : 'online',
    mode === 'local' ? (presencePlayers ?? liveState?.config.seats.filter((seat) => seat.kind === 'human').length ?? 0) : 1,
    !!liveState && liveState.phase !== 'GAME_OVER',
  );
  const liveThrow = liveState?.lastThrow ?? null;
  const liveThrowId = liveThrow?.id ?? null;
  // A throw is "new" only when its id changes, not when an unrelated update repeats it.
  const holding = !!liveThrow && !!liveThrow.faces && liveThrowId !== settledThrowId;
  const state: GameState | null = holding && shownState ? shownState : liveState;

  useEffect(() => {
    if (
      !liveState ||
      liveState.phase === 'GAME_OVER' ||
      fullscreenTipShownRef.current ||
      typeof screenRef.current?.requestFullscreen !== 'function'
    ) return;
    fullscreenTipShownRef.current = true;
    setShowFullscreenTip(true);
  }, [liveState]);

  useEffect(() => {
    if (!showFullscreenTip) return;
    const timer = window.setTimeout(() => setShowFullscreenTip(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showFullscreenTip]);

  // Show the new state once the seeds have settled.
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => {
      setSettledThrowId(liveThrowId);
      setShownState(liveState);
    }, prefersReducedMotion() ? 0 : SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveThrowId, holding]);

  useEffect(() => {
    if (!holding && liveState) setShownState(liveState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState, holding]);

  const onHomeRef = useRef(onHome);
  onHomeRef.current = onHome;

  // Pass and play: a game nobody touches for 2 minutes is closed (10 minutes if it is paused).
  const lastTouchRef = useRef(Date.now());
  const liveForIdleRef = useRef<GameState | null>(null);
  liveForIdleRef.current = liveState;
  useEffect(() => {
    if (mode !== 'local') return;
    const touch = () => {
      lastTouchRef.current = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = setInterval(() => {
      const st = liveForIdleRef.current;
      if (!st || st.phase === 'GAME_OVER') return;
      const limit = st.paused ? PAUSED_MAX_MS : INACTIVE_MS;
      if (Date.now() - lastTouchRef.current > limit) {
        clearGame();
        notify(t('The game was closed after 2 minutes of inactivity.'), 'info');
        onHomeRef.current();
      }
    }, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      clearInterval(timer);
    };
  }, [mode]);

  // Subscribe to the transport.
  useEffect(() => {
    const unsubUpdates = transport.subscribeToUpdates((u) => {
      // Online: remember how far this device's clock is from the server's, so the game clock agrees.
      if (typeof u.serverNow === 'number') clockOffset.current = u.serverNow - Date.now();
      setUpdate(u);
      setError(null);
    });
    const unsubErrors = transport.subscribeToErrors((message) => setError(tError(message)));
    const unsubClosed = transport.subscribeToClosed?.((reason) => {
      notify(t(reason), 'info');
      onHomeRef.current();
    });
    const current = transport.currentState();
    if (current) {
      setUpdate({ state: current, claimedSeats: [], waitingFor: [] });
    }
    return () => {
      unsubUpdates();
      unsubErrors();
      unsubClosed?.();
    };
  }, [transport]);

  // A new throw (by anyone) is drawn with the seeds the engine actually used.
  useEffect(() => {
    const thrown = liveState?.lastThrow ?? null;
    if (!thrown || !thrown.faces || thrown.id === undefined || thrown.id === lastThrowIdRef.current) return;
    lastThrowIdRef.current = thrown.id;
    setThrowView((prev) => ({
      id: (prev?.id ?? 0) + 1,
      seeds: buildSeedLayout(thrown.faces!.map((f) => f === 'bright')),
      value: thrown.value,
      kind: throwKind(thrown.value),
      seat: thrown.seat ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveState?.lastThrow]);

  // Save local games, and record finished ones in history.
  useEffect(() => {
    if (!liveState || mode !== 'local') return;
    if (liveState.phase === 'GAME_OVER') {
      if (!savedOverGameRef.current) {
        savedOverGameRef.current = true;
        const entry = {
          id: `${Date.now()}`,
          seconds: gameSeconds(liveState, Date.now() + clockOffset.current),
          finishedAt: liveState.finishedAt ?? new Date().toISOString(),
          winnerName: liveState.config.seats[liveState.winner ?? 0]?.name ?? 'Unknown',
          seatNames: liveState.config.seats.map((s) => s.name),
          captures: liveState.captures,
          turns: liveState.turnNumber,
          mode: 'local' as const,
        };
        appendHistory(entry);
        recordFinishedGame(entry); // a signed-in player's history follows the account
        clearGame();
      }
    } else {
      saveGame(liveState);
    }
  }, [liveState, mode]);

  // Move animation: walk the coin cell by cell along its route.
  useEffect(() => {
    if (!state) return;
    const prev = prevCoinsRef.current;
    prevCoinsRef.current = state.coins;
    if (!prev) return;
    const moved = state.coins.find((c) => {
      const before = prev.find((p) => p.id === c.id);
      return before !== undefined && before.pathIndex !== c.pathIndex && c.pathIndex >= 0;
    });
    if (!moved) return;
    const before = prev.find((p) => p.id === moved.id)!;
    const start = before.pathIndex < 0 ? 0 : before.pathIndex;
    // A coin going into the centre walks every box on the way, including the one just before the centre.
    const end = moved.pathIndex;
    if (settings.animate && !prefersReducedMotion() && end > start) {
      setAnim({ coinId: moved.id, index: start, target: end });
    } else {
      setAnim(null);
    }
  }, [state, settings.animate]);

  useEffect(() => {
    if (!anim) return;
    if (anim.index === anim.target) {
      setAnim(null);
      return;
    }
    // Walk one cell towards the target (forwards for a move, backwards for a coin going home).
    const step = Math.sign(anim.target - anim.index);
    const t = setTimeout(() => {
      setAnim((a) => (a ? { ...a, index: a.index + step } : a));
    }, anim.stepMs ?? STEP_MS);
    return () => clearTimeout(t);
  }, [anim]);

  // Bots (local games only). Online games are driven by the server.
  useEffect(() => {
    if (mode !== 'local' || !state || anim || kill || holding || state.paused) return;
    if (state.phase !== 'AWAIT_THROW' && state.phase !== 'AWAIT_MOVE') return;
    const seat = state.config.seats[state.currentSeat];
    if (!seat || seat.kind !== 'bot') return;
    const t = setTimeout(() => {
      if (state.phase === 'AWAIT_THROW') {
        transport.sendMove({ type: 'THROW', source: chooseBotThrow(state) }, state.version);
      } else if (state.pending.length) {
        const move = chooseBotAction(state, state.currentSeat);
        if (move) transport.sendMove(actionForMove(move), state.version);
      }
    }, settings.botDelayMs);
    return () => clearTimeout(t);
  }, [state, anim, kill, holding, mode, transport, settings.botDelayMs]);

  // The turn switches instantly. Any pass-device state (only possible in an old save) is
  // cleared straight away, with no dialog.
  const passing = state?.phase === 'PASS_DEVICE' && mode === 'local';
  useEffect(() => {
    if (passing && state) transport.sendMove({ type: 'ACK_PASS' }, state.version);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passing, state?.turnNumber]);

  // Measure the stage and the board, so the seed overlay can cover the whole stage.
  const hasState = state !== null;
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const board = el.querySelector('.board-wrap') as HTMLElement | null;
      if (!board) return;
      const next = { w: el.clientWidth, h: el.clientHeight, ox: board.offsetLeft, oy: board.offsetTop, s: board.offsetWidth };
      // Only replace the layout when something moved, so the seed animation is not restarted.
      setLayout((prev) => (prev && prev.w === next.w && prev.h === next.h && prev.ox === next.ox && prev.oy === next.oy && prev.s === next.s ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasState]);

  /** The overlay's coordinates are board units, so it can reach the space outside the board. */
  const stageViewBox = layout
    ? `${-layout.ox / (layout.s / VIEW)} ${-layout.oy / (layout.s / VIEW)} ${layout.w / (layout.s / VIEW)} ${layout.h / (layout.s / VIEW)}`
    : `0 0 ${VIEW} ${VIEW}`;

  /**
   * Where the seeds rest: in the free space beside the thrower's information, never on the board.
   * Top and bottom: left of the home. Right and left: above the home.
   */
  const restingSeeds = useMemo(() => {
    if (!throwView) return [];
    const seatSide = state?.config.seats.find((s) => s.seat === throwView.seat)?.side ?? 'top';
    const side = state ? displaySideOf(seatSide, viewTurnsOf(state, mode, mySeat)) : seatSide;
    if (!layout) return throwView.seeds;
    const { ox, oy, s } = layout;
    const k = s / VIEW;
    let cx: number;
    let cy: number;
    if (cornerLayout) {
      // Corner layout: the seeds rest in the gap between the board and the player boxes, in the middle.
      cx = ox + s / 2;
      cy = side === 'top' || side === 'right' ? oy - 16 : oy + s + 16;
    }
    else if (side === 'top') { cx = ox + 0.576 * s - 85; cy = oy / 2; }
    // Bottom: below and left of the bottom home, clear of the Throw button and the bottom card.
    else if (side === 'bottom') { cx = ox + 0.12 * s; cy = oy + 1.04 * s; }
    else if (side === 'right') { cx = ox + s + ox / 2; cy = oy + 0.5 * s - 60; }
    else { cx = ox / 2; cy = oy + 0.5 * s - 60; }
    const spots: [number, number][] = [[-39, -12], [-13, -12], [13, -12], [39, -12], [-26, 14], [0, 14], [26, 14]];
    return throwView.seeds.map((seed, i) => {
      const [dx, dy] = spots[i % spots.length];
      return { ...seed, trayX: (cx + dx - ox) / k, trayY: (cy + dy - oy) / k };
    });
  }, [throwView, layout?.ox, layout?.oy, layout?.s, state?.config.seats, state?.currentSeat, mode, mySeat, cornerLayout]);

  /**
   * Turn handover: when the turn passes to a human, they can throw only after a short pause, so
   * the previous player's move has clearly finished. The timer restarts on each new turn.
   */
  const [handoverReady, setHandoverReady] = useState(true);
  useEffect(() => {
    setHandoverReady(false);
    const t = setTimeout(() => setHandoverReady(true), 1100);
    return () => clearTimeout(t);
  }, [liveState?.currentSeat, liveState?.turnNumber]);

  // Throw timer: when this player's Throw button appears, the game throws for them after 15 seconds.
  const throwRef = useRef<() => void>(() => {});
  /** The game throwing for an away player (online only). */
  const autoThrowRef = useRef<() => void>(() => {});
  const paused = !!state?.paused;
  const humanToThrow = !!state && (mode === 'local' ? state.config.seats[state.currentSeat]?.kind === 'human' : memberMayAct(state, mySeat, myPlayer));
  const canThrowNow = humanToThrow && !!state && state.phase === 'AWAIT_THROW' && anim === null && kill === null && !holding && !paused && handoverReady && askConfirm === null;
  // Optional move timer (Settings): when the player has not moved in time, the best move is played for them.
  const moveRef = useRef<() => void>(() => {});
  const moveSeconds = settings.moveTimer ?? 0;
  const canMoveNow = moveSeconds > 0 && humanToThrow && !!state && state.phase === 'AWAIT_MOVE' && anim === null && kill === null && !holding && !paused && handoverReady && askConfirm === null;
  useEffect(() => {
    if (!canMoveNow) return;
    const t = setTimeout(() => moveRef.current(), TIMER_GRACE_MS + moveSeconds * 1000);
    return () => clearTimeout(t);
    // Restarts for each new decision (each new state version), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canMoveNow, state?.version, moveSeconds]);

  // The Hint button's suggestion: a coin to pulse and a line of text. It goes away on the next change in the game.
  const [hint, setHint] = useState<{ coinId: string | null; text: string } | null>(null);
  useEffect(() => {
    setHint(null);
  }, [liveState?.version]);
  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 6000);
    return () => clearTimeout(t);
  }, [hint]);

  // Online only: after about 20 seconds the game throws for a player who is away. Pass and play never throws for you.
  useEffect(() => {
    if (!canThrowNow || mode !== 'online') return;
    const t = setTimeout(() => autoThrowRef.current(), TIMER_GRACE_MS + THROW_TIMEOUT_MS);
    return () => clearTimeout(t);
    // Restart the timer for each new decision (each new state version), not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canThrowNow, state?.version]);

  // A tap anywhere outside the open menu closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.menu-wrap')) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menuOpen]);

  // Keyboard: Space throws when it is this player's turn to throw; Escape closes the menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
      const target = e.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'SELECT' || target?.tagName === 'TEXTAREA';
      if (e.key === ' ' && canThrowNow && !typing && target?.tagName !== 'BUTTON') {
        e.preventDefault();
        throwRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canThrowNow]);

  /** The coin whose number choice is open (a pop-up above the coin). */
  const [choiceCoinId, setChoiceCoinId] = useState<string | null>(null);
  useEffect(() => {
    setChoiceCoinId(null);
  }, [liveState?.version]);
  useEffect(() => {
    if (!choiceCoinId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setChoiceCoinId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choiceCoinId]);

  /**
   * A kill. It starts when a state shows a new capture; the word appears only once the killer's
   * coin has reached the cell. Then the killed coin walks home from that cell.
   */
  const prevSnapRef = useRef<{ captures: number[]; coins: Coin[]; kills?: number[][]; revengeReady?: boolean[][] } | null>(null);
  /** Kills by the same player in one turn, in a row: 1 is "Kill", 2 is "Double kill", and so on. */
  const streakRef = useRef<{ seat: number; turn: number; count: number } | null>(null);
  const killIdRef = useRef(0);
  useEffect(() => {
    if (!liveState) return;
    const prev = prevSnapRef.current;
    prevSnapRef.current = { captures: liveState.captures, coins: liveState.coins, kills: liveState.kills, revengeReady: liveState.revengeReady };
    if (!prev) return;
    const killer = liveState.captures.findIndex((n, i) => n > (prev.captures[i] ?? 0));
    if (killer < 0) return;
    const victim = prev.coins.find((c) => {
      const now = liveState.coins.find((x) => x.id === c.id);
      return c.state === 'ON_BOARD' && now?.state === 'HOME' && c.seat !== killer;
    });
    if (!victim) return;
    const last = streakRef.current;
    const count = last && last.seat === killer && last.turn === liveState.turnNumber ? last.count + 1 : 1;
    streakRef.current = { seat: killer, turn: liveState.turnNumber, count };
    killIdRef.current += 1;
    setKill({ id: killIdRef.current, seat: killer, streak: count, revenge: isRevengeKill(prev.revengeReady ?? prev.kills, killer, victim.seat), victim, stage: 'waiting', x: 0, y: 0 });
  }, [liveState]);

  // The killer's coin has arrived (no coin is walking): the word pops up on the cell.
  useEffect(() => {
    if (!kill || kill.stage !== 'waiting' || anim) return;
    const rect = boardRef.current?.getBoundingClientRect();
    const at = rotatePoint(coinPoint(seats, kill.victim, kill.victim.pathIndex, 0), viewDegRef.current / 90);
    const x = rect ? rect.left + (at.x / VIEW) * rect.width : window.innerWidth / 2;
    const y = rect ? rect.top + (at.y / VIEW) * rect.height : window.innerHeight / 2;
    setKill((k) => (k && k.id === kill.id ? { ...k, stage: 'pop', x, y } : k));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kill, anim]);

  /** The word has reached the killed player's card: the killed coin now walks home. */
  const finishKill = (k: KillEvent) => {
    setKill((cur) => (cur && cur.id === k.id ? { ...cur, stage: 'walk' } : cur));
    setAnim({ coinId: k.victim.id, index: k.victim.pathIndex, target: -1, stepMs: WALK_HOME_STEP_MS });
  };
  // Once the killed coin is at home, the kill is over.
  useEffect(() => {
    if (kill?.stage === 'walk' && !anim) setKill(null);
  }, [kill, anim]);

  /**
   * Centre celebration: a coin that has just reached the centre celebrates on its owner's card.
   * It waits until the coin's walk has ended, so the celebration starts when the coin arrives.
   */
  const [centreQueue, setCentreQueue] = useState<{ key: number; seat: number; count: number }[]>([]);
  const [celebrations, setCelebrations] = useState<{ key: number; seat: number; count: number }[]>([]);
  const finishedIdsRef = useRef<Set<string> | null>(null);
  const celebrateKeyRef = useRef(0);
  useEffect(() => {
    if (!liveState) return;
    const finished = new Set(liveState.coins.filter((c) => c.state === 'FINISHED').map((c) => c.id));
    const before = finishedIdsRef.current;
    finishedIdsRef.current = finished;
    if (!before) return;
    const arrived = liveState.coins.filter((c) => finished.has(c.id) && !before.has(c.id));
    if (arrived.length === 0) return;
    const entries = arrived.map((c) => {
      celebrateKeyRef.current += 1;
      return { key: celebrateKeyRef.current, seat: c.seat, count: finishedBySeat(liveState, c.seat) };
    });
    setCentreQueue((q) => [...q, ...entries]);
  }, [liveState]);
  useEffect(() => {
    if (anim || centreQueue.length === 0) return;
    setCelebrations((list) => [...list, ...centreQueue]);
    setCentreQueue([]);
  }, [anim, centreQueue]);

  // Reactions: emoji and numbers stay on a name for a few seconds; attacks fly to a name, then burst.
  const [badges, setBadges] = useState<ReactionEvent[]>([]);
  const [flights, setFlights] = useState<{ id: number; from: number; to: number; kind: AttackKind }[]>([]);
  /** An attack waiting for its target: the seat that sends it and what it is. Esc cancels. */
  const [armed, setArmed] = useState<{ from: number; kind: AttackKind } | null>(null);
  useEffect(() => {
    if (!transport.subscribeToReactions) return;
    return transport.subscribeToReactions((event) => {
      const r = event.reaction;
      // A phrase or clip this device has not heard of (the admin added it a moment ago): fetch the list again.
      if ((r.kind === 'phrase' || r.kind === 'voice') && !getCatalog().some((i) => i.id === (r.kind === 'phrase' ? r.id : r.clip))) void loadCatalog(true);
      if (r.kind === 'voice') {
        // The voice is heard from the side of the player who sent it (left or right of the middle).
        const side = liveStateRef.current?.config.seats.find((x) => x.seat === event.seat)?.side;
        playClip(r.clip, side === 'left' ? -0.7 : side === 'right' ? 0.7 : 0);
      }
      if (r.kind === 'attack') {
        setFlights((list) => [...list, { id: event.id, from: event.seat, to: r.target, kind: r.attack }]);
        return;
      }
      setBadges((list) => [...list, event]);
      setTimeout(() => setBadges((list) => list.filter((b) => b.id !== event.id)), REACTION_SHOW_MS);
    });
  }, [transport]);
  // Every step of the game is kept so the game-over card can offer a replay.
  const [frames, setFrames] = useState<ReplayFrame[]>([]);
  const [replaying, setReplaying] = useState(false);
  useEffect(() => {
    if (!liveState) return;
    const caption = liveState.log[liveState.log.length - 1];
    setFrames((list) => {
      // A fresh game (rematch) starts a fresh recording.
      const fresh = liveState.turnNumber === 1 && liveState.log.length <= 1;
      return recordFrame(fresh ? [] : list, liveState.coins, caption?.text ?? '', caption?.seat ?? null);
    });
  }, [liveState?.version]);

  // The game clock: minutes and seconds since the game started. It ticks each second while the game is on.
  const [clockNow, setClockNow] = useState(() => Date.now());
  const clockRunning = !!liveState && liveState.phase !== 'GAME_OVER';
  useEffect(() => {
    if (!clockRunning) return;
    const id = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [clockRunning]);
  const clockText = liveState?.startedAt !== undefined ? formatClock(gameElapsedMs(liveState, clockNow + clockOffset.current)) : null;
  // Bug reports carry the clock of the moment, so a problem can be placed in the game.
  const clockTextRef = useRef<string | null>(null);
  clockTextRef.current = liveState?.startedAt !== undefined ? formatClock(gameElapsedMs(liveState, Date.now() + clockOffset.current)) : null;
  useEffect(() => {
    setClockProvider(() => clockTextRef.current ?? undefined);
    return () => setClockProvider(null);
  }, []);

  // What the game decided, kept as steps for a bug report; and the game itself, for a report sent from here.
  const lastLoggedLine = useRef<string | null>(null);
  useEffect(() => {
    if (!liveState) return;
    const fresh: string[] = [];
    for (let i = liveState.log.length - 1; i >= 0 && fresh.length < 8; i--) {
      const text = liveState.log[i].text;
      if (text === lastLoggedLine.current) break;
      fresh.unshift(text);
    }
    lastLoggedLine.current = liveState.log[liveState.log.length - 1]?.text ?? null;
    for (const line of fresh) recordStep('result', anonymiseLine(line, liveState));
    if (liveState.phase === 'AWAIT_MOVE') {
      recordStep('decision', `Seat ${liveState.currentSeat + 1} must choose a move`, `${describeSituation(liveState)}. Options: ${describeOptions(legalOptions(liveState, liveState.currentSeat))}`);
    } else if (liveState.phase === 'AWAIT_THROW') {
      recordStep('decision', `Seat ${liveState.currentSeat + 1} is to throw`, describeSituation(liveState));
    }
  }, [liveState?.version]);
  useEffect(() => {
    setReportContext({ mode });
    setSnapshotProvider(() => (liveState ? describeGame(liveState) : null));
    return () => setSnapshotProvider(null);
  }, [liveState, mode]);

  // Anonymous counts for the dashboard: a game started, a game finished.
  const countedStart = useRef(false);
  const countedOver = useRef(false);
  useEffect(() => {
    if (!liveState) return;
    const fresh = liveState.turnNumber <= 1 && liveState.log.length <= 1;
    const info = { mode, players: liveState.config.seats.length, humans: liveState.config.seats.filter((s) => s.kind === 'human').length };
    if (fresh) {
      countedOver.current = false;
      if (!countedStart.current) {
        countedStart.current = true;
        track('game_start', info);
      }
    }
    if (liveState.phase === 'GAME_OVER' && !countedOver.current) {
      countedOver.current = true;
      countedStart.current = false;
      track('game_over', { ...info, turns: liveState.turnNumber, seconds: gameSeconds(liveState, Date.now() + clockOffset.current) });
    }
  }, [liveState?.version]);

  // A short message when someone earns a badge (not for badges already earned when the game was opened).
  const badgesSeen = useRef<number | null>(null);
  const shownBadges = state?.badges ?? [];
  useEffect(() => {
    if (!state) return;
    if (badgesSeen.current === null) {
      badgesSeen.current = shownBadges.length;
      return;
    }
    for (const b of shownBadges.slice(badgesSeen.current)) {
      const who = state.config.seats.find((x) => x.seat === b.seat)?.name ?? `Seat ${b.seat + 1}`;
      notify(`⭐ ${who}: ${t(BADGES[b.id].title)}`, 'info');
    }
    badgesSeen.current = shownBadges.length;
  }, [shownBadges.length]);

  // Time spent in a game (for the player's own play time in the dashboard): runs while a game is being played.
  const playing = !!liveState && liveState.phase !== 'GAME_OVER';
  useEffect(() => (playing ? startPlayTimer() : undefined), [playing]);

  useGameSounds({
    state,
    mode,
    mySeat,
    animIndex: anim ? anim.index : null,
    // The kill sounds once the killer's coin has landed on the cell, not while it is still walking there.
    killId: kill && kill.stage !== 'waiting' ? kill.id : null,
    killKind: kill ? (kill.revenge ? 'revenge' : kill.streak >= 3 ? 'triple' : kill.streak === 2 ? 'double' : 'kill') : undefined,
    throwSound: liveThrow && liveThrowId !== null ? { id: liveThrowId, delay: liveThrow.faces && !prefersReducedMotion() ? SEEDS_LAND_S : 0 } : null,
    badgeId: badges.length ? badges[badges.length - 1].id : null,
    flightId: flights.length ? flights[flights.length - 1].id : null,
  });
  useEffect(() => {
    if (!armed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setArmed(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [armed]);

  const sendReaction = (reaction: Reaction, fromSeat?: number) => transport.sendReaction?.(reaction, fromSeat);
  const sendAttack = (target: number) => {
    if (!armed || target === armed.from) return;
    sendReaction({ kind: 'attack', attack: armed.kind, target }, armed.from);
    setArmed(null);
  };
  /** The centre of a player's card on screen, for an attack's flight. */
  const cardCentre = (seat: number) => {
    const el = document.querySelector<HTMLElement>(`[data-seat-card="${seat}"]`);
    if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  const seats: BoardSeat[] = useMemo(
    () => (state ? state.config.seats.map((s) => ({ seat: s.seat, name: s.name, side: s.side })) : []),
    [state],
  );

  if (!state) {
    return (
      <main className="screen">
        <p role="status">{t('Connecting to the game…')}</p>
        {error && <p role="alert" className="error-text">{error}</p>}
        <button type="button" onClick={onHome}>{t('Back to home')}</button>
      </main>
    );
  }

  const current = state.config.seats[state.currentSeat];
  const isMyTurn = mode === 'local' ? current.kind === 'human' : memberMayAct(state, mySeat, myPlayer);
  // A kill in progress counts as busy: no throw or move until the killed coin is home.
  const busy = anim !== null || kill !== null || !!state.paused;
  const canAct = isMyTurn && !busy && !holding && handoverReady && choiceCoinId === null;
  // Coins can be picked while a number chooser is open: tapping another coin moves the chooser to it.
  const canPick = isMyTurn && !busy && !holding && handoverReady && state.phase === 'AWAIT_MOVE';

  const legalMoves = state.phase === 'AWAIT_MOVE' && state.pending.length && isMyTurn
    ? legalOptions(state, state.currentSeat)
    : [];
  const legal = Object.fromEntries(legalMoves.map((m) => [m.coinId, m.destinationId]));

  // The killed coin stays on its cell until the kill word has flown to the victim's card.
  const displayIndex = (coin: Coin) => {
    if (anim && anim.coinId === coin.id) return anim.index;
    if (kill && kill.stage !== 'walk' && kill.victim.id === coin.id) return kill.victim.pathIndex;
    return coin.pathIndex;
  };

  /**
   * Home during a game asks first. Leaving a local game deletes its saved progress; a finished game
   * has nothing to lose, so it goes straight home.
   */
  const goHome = () => {
    if (gameOver) {
      onHome();
      return;
    }
    setMenuOpen(false);
    setAskConfirm('home');
  };
  const toggleSound = () => {
    const next = { ...loadSettings(), sound: !soundOn };
    saveSettings(next);
    applyFeedbackSettings(next);
    setSoundOn(next.sound);
    if (next.sound) playSound('tap');
  };
  const confirmHome = () => {
    setAskConfirm(null);
    if (mode === 'local') clearGame();
    onHome();
  };

  const send = (action: Parameters<GameTransport['sendMove']>[0]) => {
    setError(null);
    recordStep(
      'action',
      action.type === 'THROW'
        ? 'Pressed Throw'
        : action.type === 'MOVE'
          ? `Chose to move ${Number(action.coinId.split('-c')[1] ?? 0) + 1 > 0 ? `coin ${Number(action.coinId.split('-c')[1] ?? 0) + 1}` : 'a coin'} with ${action.value ?? '?'}`
          : action.type === 'ENTER'
            ? `Chose to draw coins with ${action.value ?? '?'}`
            : action.type,
      `${describeSituation(state)}${state.phase === 'AWAIT_MOVE' ? `. Options were: ${describeOptions(legalOptions(state, state.currentSeat))}` : ''}`,
    );
    transport.sendMove(action, state.version);
  };

  // Throw the seven seeds. The value comes from the faces (cream faces count).
  const throwNow = () => send({ type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() } });

  // The throw timer is set up above, before the early return. Keep its target current.
  throwRef.current = throwNow;
  autoThrowRef.current = () => send({ type: 'THROW', source: { kind: 'seeds', faces: rollSeeds() }, auto: true });

  // Every legal move is one click: a draw, or a coin that can move.
  const playMove = (move: Move) => send(actionForMove(move));
  moveRef.current = () => {
    const best = chooseBotAction(state, state.currentSeat);
    setChoiceCoinId(null);
    if (best) playMove(best);
  };
  const showHint = () => {
    const best = chooseBotAction(state, state.currentSeat);
    if (!best) return;
    const coinNo = Number(best.coinId.split('-c')[1] ?? 0) + 1;
    const v = best.value ?? 0;
    const text = best.draws
      ? best.draws.length === 1
        ? t('Try drawing a coin with the {v}.', { v })
        : t('Try drawing {n} coins with the {v}.', { n: best.draws.length, v })
      : best.finishes
        ? t('Try bringing coin {n} to the centre with the {v}.', { n: coinNo, v })
        : best.capturedCoinId
          ? t('Try killing with coin {n}, using the {v}.', { n: coinNo, v })
          : t('Try moving coin {n} with the {v}.', { n: coinNo, v });
    setHint({ coinId: best.draws ? null : best.coinId, text });
  };

  const waiting = update?.waitingFor ?? [];
  const gameOver = state.phase === 'GAME_OVER';
  // The Throw button sits centred under the board, for the player whose turn it is (and only then).
  const showThrowDock = !gameOver && state.phase === 'AWAIT_THROW' && canAct && (mode === 'local' ? current.kind === 'human' : memberMayAct(state, mySeat, myPlayer));
  const lastLog: LogEntry | undefined = state.log[state.log.length - 1];

  /** One player's information, beside their home. Throw, draw and move cues appear here only. */
  const turns = viewTurnsOf(state, mode, mySeat);
  // The board turns the short way round to the viewer's home at the bottom
  const targetDeg = turns * 90;
  const curDeg = ((viewDegRef.current % 360) + 360) % 360;
  let delta = (((targetDeg - curDeg) % 360) + 360) % 360;
  if (delta > 180) delta -= 360;
  viewDegRef.current += delta;
  const boardDeg = viewDegRef.current;

  // The seeds leave the thrower's home, turned to where that home is drawn on screen.
  const throwerSide = throwView && throwView.seat !== null ? state.config.seats[throwView.seat]?.side : undefined;
  const launchSeeds = throwerSide ? launchFromHome(restingSeeds, throwerSide, Math.round(boardDeg / 90)) : restingSeeds;

  const renderCard = (seatCfg: SeatConfig) => {
    const side = displaySideOf(seatCfg.side, turns);
    const cfg = seatCfg;
    const c = countsFor(state.coins, cfg.seat);
    const isCurrent = cfg.seat === state.currentSeat && !gameOver;
    const mine = mode === 'online' ? cfg.seat === mySeat : cfg.kind === 'human';
    // A player's reactions button shows on their own card (online), or on every card (one device).
    // The React button is on your own name, whatever the turn. Online: only your own card. On one device: every human's name (bots have none).
    const reactionsHere = mode === 'online' && cfg.seat === mySeat;
    const isAttackTarget = !!armed && armed.from !== cfg.seat;
    const showSequence = isCurrent && state.turnThrows.length > 0;
    const shownMax = side === 'left' || side === 'right' ? MAX_SEQUENCE_SHOWN_SIDE : MAX_SEQUENCE_SHOWN;
    const tag = isCurrent && mine && state.phase === 'AWAIT_THROW' && state.rolling && state.turnThrows.length > 0
      ? (state.killThrow ? 'Kill throw' : 'Bonus throw')
      : isCurrent && mine && state.phase === 'AWAIT_THROW' && state.killThrow
        ? 'Kill throw'
        : null;
    const hasKillPass = state.captures[cfg.seat] > 0;
    const color = SEAT_COLORS[cfg.seat];
    const initial = (cfg.name.trim().charAt(0) || String(cfg.seat + 1)).toUpperCase();
    return (
      <Fragment key={cfg.seat}>
        {/* The player's card: Throw on top, then the initial badge and name (name on the right), then the counts */}
        <section
          className={`seat-info pos-${side}${isCurrent ? ' current' : ''}${isAttackTarget ? ' is-target' : ''}`}
          data-seat-card={cfg.seat}
          onClick={isAttackTarget ? () => sendAttack(cfg.seat) : undefined}
          style={{ '--seat': color } as React.CSSProperties}
          aria-label={`${cfg.name}, ${cfg.kind === 'bot' ? 'bot' : 'player'}`}
          aria-current={isCurrent ? 'true' : undefined}
        >
          <ReactionBadges items={badges.filter((b) => b.seat === cfg.seat).slice(-3)} />
          {settings.hints !== false && isCurrent && canPick && legalMoves.length > 1 && (
            <button type="button" className="hint-bulb" onClick={(e) => { e.stopPropagation(); showHint(); }} aria-label={t('Hint')} title={t('Hint')}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M12 2.5a6.5 6.5 0 0 0-3.7 11.84c.5.36.7.8.7 1.36V17h6v-1.3c0-.56.2-1 .7-1.36A6.5 6.5 0 0 0 12 2.5z" fill="currentColor" />
                <rect x="9" y="18.2" width="6" height="1.8" rx="0.9" fill="currentColor" />
                <rect x="10" y="20.6" width="4" height="1.6" rx="0.8" fill="currentColor" />
              </svg>
            </button>
          )}
          <div className="seat-namerow">
            <header className="home-card-head">
              <span className="home-name">
                <span className="seat-initial" aria-hidden="true">{initial}</span>
                {cfg.name}
                <small>{cfg.kind === 'bot' ? ` · ${t('bot')}` : mode === 'online' && cfg.seat === mySeat ? ` · ${t('you')}` : ''}</small>
                {mode === 'online' && update?.offlineSeats?.includes(cfg.seat) ? <small className="off-tag"> · {t('disconnected')}</small> : mode === 'online' && state.autoSeats?.includes(cfg.seat) && <small className="auto-tag"> · {t('auto')}</small>}
              </span>
            </header>
          </div>
          {cfg.members && cfg.members.length > 0 && (
            <ul className="team-roster" aria-label={`${cfg.name} members`}>
              {cfg.members.map((m, i) => (
                <li key={i} className={isCurrent && i === activeMemberIndex(cfg, state.teamTurns, cfg.seat) ? 'is-active-member' : undefined}>{m}</li>
              ))}
            </ul>
          )}
          <p className="home-stats">
            <span>{t('Home')} {c.home} · {t('Track')} {c.board}</span>
            <span>{t('Centre')} {c.finished} · {t('Kills')} {state.captures[cfg.seat]}</span>
          </p>
          {isCurrent && canMoveNow && (
            <span key={state.version} className="move-timer" style={{ animation: `timer-show 1ms linear ${TIMER_GRACE_MS}ms forwards, move-countdown ${moveSeconds}s linear ${TIMER_GRACE_MS}ms forwards` }} aria-hidden="true" />
          )}
          {reactionsHere && (
            <ReactionTray
              armed={armed?.from === cfg.seat ? armed.kind : null}
              onSend={(r) => sendReaction(r, cfg.seat)}
              direct={state.config.seats.length === 2}
              onArm={(kind) => {
                // Two players: the attack goes straight to the opponent. More: pick who to aim at.
                const others = state.config.seats.filter((s) => s.seat !== cfg.seat);
                if (others.length === 1) sendReaction({ kind: 'attack', attack: kind, target: others[0].seat }, cfg.seat);
                else setArmed({ from: cfg.seat, kind });
              }}
            />
          )}
        </section>

        {/* The throw numbers, beside the home semicircle; the bonus or kill tag sits under them */}
        {(showSequence || tag) && (
          <div className={`seat-seq pos-${side}`} style={{ '--seat': color, '--n': Math.min(state.turnThrows.length, shownMax) + (state.turnThrows.length > shownMax ? 1 : 0) || 1 } as React.CSSProperties}>
            {showSequence && (
              <div className="sequence" aria-label={t('Throws: {list}', { list: state.turnThrows.join(', ') })}>
                {/* A very long run shows only the latest numbers, with how many came before */}
                {state.turnThrows.length > shownMax && (
                  <span className="seq-more">+{state.turnThrows.length - shownMax}</span>
                )}
                {state.turnThrows.slice(-shownMax).map((v, j) => {
                  const i = j + Math.max(0, state.turnThrows.length - shownMax);
                  const usage = usedThrows(state.turnThrows, state.pending);
                  const used = usage[i];
                  // The active number is the first one still waiting (numbers can be used in any order).
                  const active = state.phase === 'AWAIT_MOVE' && !used && usage.indexOf(false) === i;
                  const power = throwKind(v) === 'power';
                  const base = `seq${power ? ' power' : ''}`;
                  return (
                    <span key={i}>
                      <span className={used ? `${base} used` : active ? `${base} active` : base}>{v}</span>
                      {i < state.turnThrows.length - 1 && <span className={used ? 'seq-sep used' : 'seq-sep'}>, </span>}
                    </span>
                  );
                })}
              </div>
            )}
            {tag && <span className={`bonus-tag${tag === 'Kill throw' ? ' is-kill' : ''}`}>{t(tag)}</span>}
          </div>
        )}

        {/* Pass and play: Throw sits beside the home of the player whose turn it is, turned to face them
            (the device lies between the players, so each sees it the right way up) */}
        {mode === 'local' && showThrowDock && isCurrent && (
          <button type="button" className={`throw-button local-throw pos-${side}`} onClick={throwNow}>
            <span key={state.version} className="throw-timer" aria-hidden="true" />
            {t('Throw')}
          </button>
        )}

        {/* Online: the Throw button sits beside this player's home semicircle, only on their turn to throw */}
        {mode === 'online' && showThrowDock && isCurrent && (
          <button type="button" className={`throw-button home-throw pos-${side}`} onClick={throwNow}>
            <span key={state.version} className="throw-timer" aria-hidden="true" />
            {t('Throw')}
          </button>
        )}

        {/* Red dot on the home semicircle: some of this player's coins have never come out of home yet. It goes
            away once every coin has been drawn at least once (a killed coin that goes home again still counts). */}
        {/* Red dot beside the home semicircle (outside the board): some of this player's coins have never come out of
            home yet. It goes away once every coin has been drawn at least once; a killed coin does not bring it back. */}
        {coinsYetToDraw(state, cfg.seat) > 0 && (
          <span
            className={`draw-dot pos-${side}`}
            role="img"
            title={t('{n} coins have not come out of home yet', { n: coinsYetToDraw(state, cfg.seat) })}
            aria-label={t('{n} coins have not come out of home yet', { n: coinsYetToDraw(state, cfg.seat) })}
          />
        )}

        {/* Gold star on the home semicircle: this player has a kill pass (a capture), so the pivot is open */}
        {hasKillPass && (
          <span className={`kill-dot pos-${side}`} title={t('Kill pass')} aria-label={t('{name} has the kill pass', { name: cfg.name })} />
        )}
      </Fragment>
    );
  };

  return (
    <main ref={screenRef} className={`game-screen is-${mode}${state?.config.teamMode ? ' has-teams' : ''}${leaving ? ' is-leaving' : ''}${mode === 'online' ? ' has-chat' : ''}`}>
      <div className="stage" ref={stageRef}>
      <section ref={boardRef} className="board-wrap" aria-label={t('Board')} style={{ viewTransitionName: 'game-board' } as React.CSSProperties}>
          <Board
            degrees={boardDeg}
            seats={seats}
            coins={state.coins}
            displayIndex={displayIndex}
            legal={isMyTurn && !busy && !holding ? legal : {}}
            selectedCoinId={choiceCoinId}
            hintCoinId={hint?.coinId ?? null}
            onCoinClick={
              canPick
                ? (id) => {
                    // Tapping the coin whose chooser is open closes it.
                    if (id === choiceCoinId) {
                      setChoiceCoinId(null);
                      return;
                    }
                    // One legal number for this coin: it is played at once. Several: the chooser opens,
                    // listing only the legal numbers. Tapping another coin while a chooser is open moves it.
                    const opts = legalMoves.filter((m) => m.coinId === id);
                    if (opts.length === 1) {
                      setChoiceCoinId(null);
                      playMove(opts[0]);
                    } else if (opts.length > 1) setChoiceCoinId(id);
                  }
                : undefined
            }
          />
          {choiceCoinId && canPick && (() => {
            const coin = state.coins.find((c) => c.id === choiceCoinId);
            const opts = legalMoves.filter((m) => m.coinId === choiceCoinId);
            if (!coin || opts.length === 0) return null;
            const at = rotatePoint(coinPoint(seats, coin, coin.pathIndex, 0), boardDeg / 90);
            return (
              <div
                className="number-choice"
                role="group"
                aria-label={t('Choose a number to move this coin')}
                style={{ left: `${(at.x / VIEW) * 100}%`, top: `${(at.y / VIEW) * 100}%` }}
              >
                {opts.map((m) => {
                  const power = throwKind(m.value ?? 0) === 'power';
                  const coinNum = Number(m.coinId.split('-c')[1] ?? 0) + 1;
                  const label = m.draws
                    ? t('Draw {n} coins', { n: m.draws.length })
                    : m.finishes ? t('Reaches the centre') : t('Coin {n} moves {v} steps', { n: coinNum, v: m.value ?? 0 });
                  return (
                    <button
                      key={`${m.value}-${m.destinationId}-${m.draws ? 'd' : 'm'}`}
                      type="button"
                      className={`choice-num${power ? ' power' : ''}`}
                      title={label}
                      aria-label={`${m.value}: ${label}`}
                      onClick={() => {
                        setChoiceCoinId(null);
                        playMove(m);
                      }}
                    >
                      {m.value}
                    </button>
                  );
                })}
              </div>
            );
          })()}
      </section>
          {state.config.seats.map((seatCfg) => renderCard(seatCfg))}
          {flights.map((f) => (
            <AttackFx
              key={f.id}
              kind={f.kind}
              from={cardCentre(f.from)}
              to={cardCentre(f.to)}
              onDone={() => {
                // The attack bursts on the name and is gone: nothing stays behind.
                setFlights((list) => list.filter((x) => x.id !== f.id));
              }}
            />
          ))}
          {hint && (
            <div className="hint-toast" role="status">
              💡 {hint.text}
            </div>
          )}
          {armed && (
            <div className="armed-hint" role="status">
              {t("Tap a player's name to send the {icon} (Esc cancels)", { icon: attackIcon(armed.kind) })}
            </div>
          )}
          {throwView && throwView.seat !== null && (() => {
            const thrower = state.config.seats[throwView.seat];
            const side = displaySideOf(thrower.side, turns);
            return (
              <div key={`pop-${throwView.id}`} className={`throw-pop pos-${side}${throwView.kind === 'power' ? ' power' : ''}`} aria-hidden="true">
                {throwView.value}
              </div>
            );
          })()}
          {throwView && layout && (
            <ThrowField
              key={`field-${throwView.id}`}
              seeds={launchSeeds}
              value={throwView.value}
              kind={throwView.kind}
              viewBox={stageViewBox}
            />
          )}
      </div>

      {/* Three-dot menu: log, developer tools, invite link, home and new game */}
      {/* Home, always at the top left (also on phones) */}
      <button type="button" className="icon-round game-home" aria-label={t('Home')} title={t('Home')} onClick={goHome}>
        <span className="icon-svg"><HomeIcon /></span>
      </button>

      {clockText && (
        <div className="game-clock" role="timer" aria-label="Game time">
          {clockText}
        </div>
      )}

      {/* Sound on or off: one tap, always in the top bar */}
      <button
        type="button"
        className="icon-round game-sound"
        aria-label={soundOn ? t('Turn sound off') : t('Turn sound on')}
        title={soundOn ? t('Turn sound off') : t('Turn sound on')}
        aria-pressed={soundOn}
        onClick={toggleSound}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" />
          {soundOn ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="M15.5 9.5l5 5m0-5l-5 5" />}
        </svg>
      </button>

      <button
        type="button"
        className="icon-round game-fullscreen"
        aria-label={t(isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen')}
        title={t(isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen')}
        aria-pressed={isFullscreen}
        onClick={() => void toggleFullscreen()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {isFullscreen
            ? <path d="M8 3v5H3M16 3v5h5M8 21v-5H3m13 5v-5h5" />
            : <path d="M3 8V3h5m8 0h5v5M3 16v5h5m13-5v5h-5" />}
        </svg>
      </button>

      {showFullscreenTip && !isFullscreen && (
        <div className="fullscreen-tip" role="status" aria-live="polite">
          <span>{t('For a better experience, go fullscreen.')}</span>
          <button type="button" aria-label={t('Dismiss')} onClick={() => setShowFullscreenTip(false)}>×</button>
        </div>
      )}

      <div className={`menu-wrap${menuOpen ? ' open' : ''}`}>
        <button
          type="button"
          className="menu-button"
          aria-label={t('Menu')}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="5" r="1.9" />
            <circle cx="12" cy="12" r="1.9" />
            <circle cx="12" cy="19" r="1.9" />
          </svg>
        </button>
        <aside className="drawer" aria-label={t('Game menu')}>
          <h2>{t('Menu')}</h2>
          <nav className="menu-list" aria-label={t('Game menu')}>
            <MenuItem icon="report" label={t('Report a problem')} onClick={() => { setMenuOpen(false); openFeedback('report'); }} />
            <MenuItem icon="suggest" label={t('Suggest an idea')} onClick={() => { setMenuOpen(false); openFeedback('suggestion'); }} />
            {!gameOver && <MenuItem icon="pause" label={t('Pause game')} onClick={() => { setMenuOpen(false); send({ type: 'PAUSE' }); }} />}
            <MenuItem icon="rules" label={t('Rules')} onClick={() => { setMenuOpen(false); setRulesFocus(0); }} />
            <MenuItem icon="settings" label={t('Settings')} onClick={() => { setMenuOpen(false); setShowSettings(true); }} />
            <MenuItem icon="log" label={t('Game log')} expanded={logOpen} onClick={() => setLogOpen((o) => !o)} />
          </nav>
          {logOpen && (
            <ol className="log" aria-live="polite">
              {state.log.slice(-40).map((entry, i) => (
                <li key={`${state.log.length}-${i}`}>{tLog(entry.text)}</li>
              ))}
            </ol>
          )}
          {devItems}
          {error && <p role="alert" className="error-text">{error}</p>}
          {mode === 'online' && update?.stalled && (
            <p className="muted" role="status">
              {t('Everyone else left. Invite a player with the room link to carry on.')}
              {inviteLink && <> <a href={inviteLink}>{inviteLink}</a></>}
            </p>
          )}
          {mode === 'online' && !update?.stalled && !!update?.offlineSeats?.length && inviteLink && (
            <p className="muted">
              {t('A player left. The game goes on. Invite someone to take their place:')} <a href={inviteLink}>{inviteLink}</a>
            </p>
          )}
          {mode === 'online' && waiting.length > 0 && inviteLink && (
            <p className="muted">
              Invite link: <a href={inviteLink}>{inviteLink}</a>
            </p>
          )}
        </aside>
      </div>

      {kill && kill.stage === 'pop' && (
        <KillFx
          key={kill.id}
          word={killWord(kill.streak, kill.revenge)}
          x={kill.x}
          y={kill.y}
          targetSeat={kill.victim.seat}
          onDone={() => finishKill(kill)}
        />
      )}

      {state.paused && !gameOver && (
        <div className="pause-overlay" role="dialog" aria-modal="true" aria-label={t('Game paused')}>
          <div className="pause-card">
            <h2>{t('Game paused')}</h2>
            <p>{t('Paused by {name}', { name: state.paused.by })}</p>
            <button type="button" className="btn-primary" onClick={() => send({ type: 'RESUME' })}>{t('Resume')}</button>
          </div>
        </div>
      )}

      {celebrations.map((c) => (
        <Fragment key={c.key}>
          <CentreCelebration
            seat={c.seat}
            name={seats.find((s) => s.seat === c.seat)?.name ?? 'Player'}
            color={SEAT_COLORS[c.seat]}
            onDone={() => setCelebrations((list) => list.filter((x) => x.key !== c.key))}
          />
          <CentreCelebration
            seat={c.seat}
            name={seats.find((s) => s.seat === c.seat)?.name ?? 'Player'}
            color={SEAT_COLORS[c.seat]}
            place="board"
            count={c.count}
            onDone={() => {}}
          />
        </Fragment>
      ))}

      <LiveFeed log={state.log} seats={state.config.seats} onRule={(n) => setRulesFocus(n)} />
      {rulesFocus !== null && rulesFocus > 0 && !rulesAll && <RulePopup n={rulesFocus} onClose={() => setRulesFocus(null)} onAll={() => setRulesAll(true)} />}
      {rulesFocus !== null && (rulesFocus === 0 || rulesAll) && <RulesSheet focus={rulesFocus || null} onClose={() => { setRulesAll(false); setRulesFocus(null); }} />}

      {mode === 'online' && <OnlineChat transport={transport} />}

      {askConfirm === 'home' && (
        <ConfirmDialog
          title={t('Leave this game?')}
          message={mode === 'local' ? t('Your current game progress will be lost.') : t('You will leave this game.')}
          confirmLabel={t('Go to home')}
          danger={mode === 'local'}
          onConfirm={confirmHome}
          onCancel={() => setAskConfirm(null)}
        />
      )}
      {askConfirm === 'new' && (
        <ConfirmDialog
          title={t('Start a new game?')}
          message={t('The current game will be deleted.')}
          confirmLabel={t('New game')}
          danger
          onConfirm={() => {
            setAskConfirm(null);
            onNewGame();
          }}
          onCancel={() => setAskConfirm(null)}
        />
      )}

      {gameOver && (
        <GameOverScreen
          placings={(state.placings ?? []).map((seat) => {
            const cfg = state.config.seats.find((x) => x.seat === seat);
            return {
              seat,
              name: cfg?.name ?? `Seat ${seat + 1}`,
              color: SEAT_COLORS[seat],
              centre: countsFor(state.coins, seat).finished,
              kills: state.captures[seat] ?? 0,
              badges: badgesOfSeat(state, seat),
            };
          })}
          awards={gameAwards(state)}
          onReplay={frames.length > 1 ? () => setReplaying(true) : undefined}
          onRematch={
            mode === 'online'
              ? transport.sendRematch
                ? () => transport.sendRematch?.()
                : undefined
              : onRematch
                ? () => onRematch(state.config)
                : undefined
          }
          rematch={
            mode === 'online' && update?.rematch
              ? {
                  voted: mySeat !== null && update.rematch.seats.includes(mySeat),
                  votes: update.rematch.seats.length,
                  needed: update.rematch.needed,
                }
              : undefined
          }
          onNewGame={onNewGame}
          onHome={onHome}
        />
      )}
      {showSettings && <GameSettingsSheet onClose={() => setShowSettings(false)} onChanged={(next) => setSoundOn(next.sound !== false)} />}
      {replaying && <Replay frames={frames} seats={seats} colors={SEAT_COLORS} onClose={() => setReplaying(false)} />}
      {/* Keep the last log line available for screen readers without a visible notice. */}
      <span className="sr-only" aria-live="polite">{lastLog ? tLog(lastLog.text) : ''}</span>
    </main>
  );
}

/**
 * The live feed: what is happening in the game, one line at a time, like a live chat.
 * New lines come in at the bottom and the whole feed slides up, so older lines keep moving up.
 */
function LiveFeed({ log, seats, onRule }: { log: LogEntry[]; seats: SeatConfig[]; onRule: (n: number) => void }) {
  const visible = log.slice(-14);
  const start = log.length - visible.length;
  return (
    <div className="live-feed" aria-live="polite" aria-label={t('Live game updates')}>
      <ul key={log.length} className="live-feed-list">
        {visible.map((e, i) => {
          const color = e.seat !== null && seats[e.seat] ? SEAT_COLORS[e.seat] : undefined;
          return (
            <li key={start + i} style={{ color }}>
              <span className="feed-text">{commentate(e.text, start + i, tCommentary)}</span>
              {e.rule !== undefined && (
                <button type="button" className="rule-chip" onClick={() => onRule(e.rule!)} aria-label={`Rule ${e.rule}: show`}>
                  Rule {e.rule}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
