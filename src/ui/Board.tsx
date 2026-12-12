import type { CSSProperties } from 'react';
import { HOME_SIDE_TURNS, SAFE_CELL_IDS, isSafeCell, type HomeSide } from '../game/boardConfig';
import { BEFORE_CENTRE_INDEX, FINISHED_INDEX, routeForSide } from '../game/pathConfig';
import { cellToId, idToCell, rotateCell } from '../game/coords';
import { SEAT_COLORS } from '../game/playerConfig';
import type { Coin } from '../game/types';
import {
  CELL,
  CENTRE,
  VIEW,
  cellCentre,
  gridBounds,
  homePathTop,
  homeSlot,
  type Point,
} from './boardGeometry';

export interface BoardSeat {
  seat: number;
  name: string;
  side: HomeSide;
}

export interface BoardProps {
  seats: BoardSeat[];
  coins: Coin[];
  /** Track index to draw a coin at, when it differs from its real one (animation). */
  displayIndex?: (coin: Coin) => number;
  /** Show the numbered route of one seat. */
  routeSeat?: number | null;
  selectedCoinId?: string | null;
  /** The coin the Hint button suggests moving: it pulses. */
  hintCoinId?: string | null;
  /** Coins the current player may move (click to move). Values are the badge text. */
  legal?: Record<string, string>;
  onCoinClick?: (coinId: string) => void;
  showSafeMarks?: boolean;
  /**
   * How far the whole board is turned, in degrees (clockwise). The viewer's own home is turned
   * to the bottom. Text stays upright; only the positions turn.
   */
  degrees?: number;
  /**
   * Chalk drawing, 0 to 1. When set, the board is drawn from scratch: each line is chalked in
   * order with a chalk stick moving along it. Undefined = the board is fully drawn (game view).
   */
  drawProgress?: number;
}

/** The lines that are chalked, in drawing order: the 112 grid segments, then the 26 X-mark lines. */
function chalkLineOrder(gx: number, gy: number) {
  const grid = chalkEdges(gx, gy).map((e) => ({ x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2 }));
  const xs: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (const id of SAFE_CELL_IDS) {
    const c = cellCentre(id);
    const d = CELL / 2 - 2;
    xs.push({ x1: c.x - d, y1: c.y - d, x2: c.x + d, y2: c.y + d });
    xs.push({ x1: c.x + d, y1: c.y - d, x2: c.x - d, y2: c.y + d });
  }
  return [...grid, ...xs];
}

/** How much of item `index` is chalked when the whole board is at `progress` (0-1). */
function chalkedFraction(progress: number, total: number, index: number): number {
  return Math.min(1, Math.max(0, progress * total - index));
}

/** Dash settings that show only the chalked part of a line (pathLength 1). */
function chalkDashProps(frac: number) {
  return { pathLength: 1, strokeDasharray: '1 1', strokeDashoffset: 1 - frac } as const;
}

/**
 * Each player's coins have their own shape, so a player is known by the shape as well as the colour.
 * Eight shapes: a new player automatically gets the next one.
 */
export const COIN_SHAPES = ['ellipse', 'circle', 'rect', 'triangle', 'diamond', 'pentagon', 'hexagon', 'star'] as const;
export type CoinShapeKind = (typeof COIN_SHAPES)[number];

/** Points of a regular polygon (or star) around the origin, first point at the top. */
function polyPoints(n: number, r: number, innerR?: number): string {
  const pts: string[] = [];
  const total = innerR !== undefined ? n * 2 : n;
  for (let i = 0; i < total; i++) {
    const rad = i % 2 === 1 && innerR !== undefined ? innerR : r;
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / total;
    pts.push(`${(rad * Math.cos(a)).toFixed(2)},${(rad * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** One coin: its shape in the player's colour, a white edge, and a thin gold edge when selected. */
function CoinShape({ kind, scale, fill, selected }: { kind: CoinShapeKind; scale: number; fill: string; selected: boolean }) {
  const stroke = selected ? '#e9b949' : '#ffffff';
  const sw = (selected ? 1.6 : 2.2) / Math.max(scale, 0.5);
  const common = { fill, stroke, strokeWidth: sw, strokeLinejoin: 'round' as const };
  const body = (() => {
    switch (kind) {
      case 'circle':
        return <circle r={11} {...common} />;
      case 'rect':
        return <rect x={-9} y={-12} width={18} height={24} rx={4} {...common} />;
      case 'triangle':
        return <polygon points={polyPoints(3, 13)} {...common} />;
      case 'diamond':
        return <polygon points={polyPoints(4, 14)} {...common} />;
      case 'pentagon':
        return <polygon points={polyPoints(5, 13)} {...common} />;
      case 'hexagon':
        return <polygon points={polyPoints(6, 13)} {...common} />;
      case 'star':
        return <polygon points={polyPoints(5, 14, 6)} {...common} />;
      case 'ellipse':
      default:
        return <ellipse rx={COIN_RX} ry={COIN_RY} transform="rotate(20)" {...common} />;
    }
  })();
  return <g transform={`scale(${scale})`}>{body}</g>;
}

const COIN_RX = 10;
const COIN_RY = 14;
/** Every chalk segment of the 7x7 grid, with the key used by chalkWear.ts. */
function chalkEdges(gx: number, gy: number) {
  const out: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let c = 0; c <= 7; c++) {
    for (let r = 0; r < 7; r++) {
      out.push({ key: `v${c}-${r}`, x1: gx + c * CELL, y1: gy + r * CELL, x2: gx + c * CELL, y2: gy + (r + 1) * CELL });
    }
  }
  for (let r = 0; r <= 7; r++) {
    for (let c = 0; c < 7; c++) {
      out.push({ key: `h${r}-${c}`, x1: gx + c * CELL, y1: gy + r * CELL, x2: gx + (c + 1) * CELL, y2: gy + r * CELL });
    }
  }
  return out;
}

const SIDE_FOR_SEAT: HomeSide[] = ['top', 'right', 'bottom', 'left'];

function sideOf(seats: BoardSeat[], seat: number): HomeSide {
  return seats.find((s) => s.seat === seat)?.side ?? SIDE_FOR_SEAT[seat] ?? 'top';
}

function coinNumber(id: string): number {
  return Number(id.split('-c')[1] ?? 0) + 1;
}

/** Cell ID where a coin sits for a given track index, or null for home or the centre. */
export function cellIdAt(seats: BoardSeat[], seat: number, index: number): string | null {
  if (index < 0 || index > BEFORE_CENTRE_INDEX) return null;
  const side = sideOf(seats, seat);
  // The box just before the centre is counted as a step but is not on the route list: it is D3 turned to this
  // player's side. A coin never stops there, but it walks through it on its way in.
  if (index === BEFORE_CENTRE_INDEX) return cellToId(rotateCell(idToCell('D3'), HOME_SIDE_TURNS[side]));
  return routeForSide(side)[index];
}

/** Offsets for coins sharing a safe cell, so each one stays visible. */
const STACK_OFFSETS: Point[] = [
  { x: -11, y: -9 }, { x: 11, y: -9 }, { x: -11, y: 9 }, { x: 11, y: 9 },
  { x: 0, y: -18 }, { x: 0, y: 18 }, { x: 0, y: 0 },
];

/** Pixel position of a coin. The board draws coins from coordinates, never from screen size. */
export function coinPoint(
  seats: BoardSeat[],
  coin: Coin,
  index: number,
  homeIndex: number,
  stackOffset: Point = { x: 0, y: 0 },
): Point {
  // Position follows the track index, so an animated coin can still walk the track
  // even though its engine state has already changed.
  if (index < 0) {
    return homeSlot(sideOf(seats, coin.seat), homeIndex);
  }
  if (index >= FINISHED_INDEX) {
    const angle = (coin.seat * Math.PI) / 2 + Math.PI / 4;
    return { x: CENTRE + 16 * Math.cos(angle), y: CENTRE + 16 * Math.sin(angle) };
  }
  const cellId = cellIdAt(seats, coin.seat, index) as string;
  const base = cellCentre(cellId);
  return { x: base.x + stackOffset.x, y: base.y + stackOffset.y };
}

export function Board({
  seats,
  coins,
  displayIndex,
  routeSeat = null,
  selectedCoinId = null,
  hintCoinId = null,
  legal = {},
  onCoinClick,
  showSafeMarks = true,
  degrees = 0,
  drawProgress,
}: BoardProps) {
  const drawing = drawProgress !== undefined;
  const drawTotal = 112 + 26;
  const { x: gx0, y: gy0 } = gridBounds();
  const chalkItems = drawing ? chalkLineOrder(gx0, gy0) : [];
  const headPos = drawing ? drawProgress * drawTotal : 0;
  const headIdx = Math.min(drawTotal - 1, Math.floor(headPos));
  const headItem = chalkItems[headIdx];
  const headFrac = headPos - headIdx;
  const showHead = drawing && drawProgress! < 1 && headItem !== undefined;
  // Home tabs are drawn in the first sixth of the drawing.
  const tabFrac = drawing ? Math.min(1, drawProgress! * 6) : 1;
  const upright: CSSProperties = {
    transform: `rotate(${-degrees}deg)`,
    transformBox: 'fill-box',
    transformOrigin: 'center',
    transition: 'transform 800ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  };
  const { x: gx, y: gy } = gridBounds();
  const routeIds =
    routeSeat !== null && seats[routeSeat] ? routeForSide(seats[routeSeat].side) : null;
  const colorOf = (seat: number) => SEAT_COLORS[seat % SEAT_COLORS.length];

  // Coins that share a safe cell are spread out so none hides another.
  const stackOffset = new Map<string, Point>();
  const onSafe = new Map<string, string[]>();
  for (const coin of coins) {
    const idx = displayIndex ? displayIndex(coin) : coin.pathIndex;
    if (idx < 0 || idx >= FINISHED_INDEX) continue;
    const cellId = cellIdAt(seats, coin.seat, idx);
    if (!cellId || !isSafeCell(cellId)) continue;
    onSafe.set(cellId, [...(onSafe.get(cellId) ?? []), coin.id]);
  }
  for (const ids of onSafe.values()) {
    ids.sort().forEach((id, i) => stackOffset.set(id, STACK_OFFSETS[i % STACK_OFFSETS.length]));
  }

  // Coins at the centre: the top coin of each seat's pile shows how many of that seat's coins are there.
  const centreCount = new Map<number, number>();
  const centreTop = new Map<number, string>();
  for (const coin of coins) {
    const idx = displayIndex ? displayIndex(coin) : coin.pathIndex;
    if (idx < FINISHED_INDEX) continue;
    centreCount.set(coin.seat, (centreCount.get(coin.seat) ?? 0) + 1);
    centreTop.set(coin.seat, coin.id); // drawn last = on top
  }

  // Each coin's slot in its home semicircle is its position among its seat's coins.
  const homeIndex = new Map<string, number>();
  for (const seat of seats) {
    coins
      .filter((c) => c.seat === seat.seat)
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((c, i) => homeIndex.set(c.id, i));
  }


  // Two stacked layers: the chalk lines (static, so coin moves never repaint them) and the coins.
  return (
    <div className="board-stack">
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      aria-hidden="true"
      focusable="false"
      className="board board-lines"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        {/* Rough, powdery edges so the lines look drawn by hand with chalk. */}
        <filter id="chalk" x="-3%" y="-3%" width="106%" height="106%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="edge" />
          <feDisplacementMap in="SourceGraphic" in2="edge" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="rough" />
          <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="9" result="grain" />
          <feColorMatrix
            in="grain"
            type="matrix"
            values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -3.2 2.3"
            result="speckle"
          />
          <feComposite in="rough" in2="speckle" operator="in" />
        </filter>
      </defs>

      {/* The whole board turns as one layer, so the viewer's home is at the bottom */}
      <g className="rotor" style={{ transform: `rotate(${degrees}deg)` }}>

      <g filter="url(#chalk)" className="chalk-layer">
        {/* Four semicircular home extensions, outlined in chalk */}
        {(Object.keys(HOME_SIDE_TURNS) as HomeSide[]).map((side) => (
          <g key={side} transform={`rotate(${HOME_SIDE_TURNS[side] * 90} ${CENTRE} ${CENTRE})`}>
            <path d={homePathTop()} fill="none" className="chalk-outline" {...(drawing ? chalkDashProps(tabFrac) : {})} />
          </g>
        ))}

        {/* Grid: one chalk line per cell edge */}
        {chalkEdges(gx, gy).map((e, idx) => {
          const frac = drawing ? chalkedFraction(drawProgress!, drawTotal, idx) : 1;
          const drawProps = drawing ? chalkDashProps(frac) : {};
          return (
            <g key={e.key}>
              <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className="chalk-underlay" {...drawProps} />
              <line x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className="chalk" {...drawProps} />
            </g>
          );
        })}
      </g>

      {/* Safe-cell X marks, drawn in chalk too */}
      <g filter="url(#chalk)">
        {showSafeMarks &&
          SAFE_CELL_IDS.map((id, k) => {
            const c = cellCentre(id);
            const d = CELL / 2 - 2; // reaches the cell corners (2 units in for the round line caps)
            const f1 = drawing ? chalkedFraction(drawProgress!, drawTotal, 112 + 2 * k) : 1;
            const f2 = drawing ? chalkedFraction(drawProgress!, drawTotal, 112 + 2 * k + 1) : 1;
            return (
              <g key={`safe-${id}`} className="safe-mark">
                <line x1={c.x - d} y1={c.y - d} x2={c.x + d} y2={c.y + d} {...(drawing ? chalkDashProps(f1) : {})} />
                <line x1={c.x + d} y1={c.y - d} x2={c.x - d} y2={c.y + d} {...(drawing ? chalkDashProps(f2) : {})} />
              </g>
            );
          })}
      </g>

      </g>
    </svg>
    <svg
      viewBox={`0 0 ${VIEW} ${VIEW}`}
      role="img"
      aria-label="Ashta Chamma board"
      className="board board-coins"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="chalkStick" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="55%" stopColor="#ece5d0" />
          <stop offset="100%" stopColor="#b9b09a" />
        </linearGradient>
      </defs>
      <g className="rotor" style={{ transform: `rotate(${degrees}deg)` }}>

      {/* Route overlay: the numbered path of one seat */}
      {routeIds && (
        <g className="route" aria-label="Route overlay">
          <polyline
            points={routeIds
              .map((id) => {
                const p = cellCentre(id);
                return `${p.x},${p.y}`;
              })
              .join(' ')}
          />
          {routeIds.map((id, i) => {
            const p = cellCentre(id);
            return (
              <g key={`r-${id}`} transform={`translate(${p.x} ${p.y})`}>
                <circle r={10} className="route-dot" />
                <text textAnchor="middle" dominantBaseline="central" className="route-num" style={upright}>
                  {i + 1}
                </text>
              </g>
            );
          })}
        </g>
      )}

      {/* Where the selected coin would land */}


      {/* Coins */}
      {coins.map((coin) => {
        const index = displayIndex ? displayIndex(coin) : coin.pathIndex;
        const at = coinPoint(seats, coin, index, homeIndex.get(coin.id) ?? 0, stackOffset.get(coin.id));
        const isLegal = Object.prototype.hasOwnProperty.call(legal, coin.id);
        const isSelected = selectedCoinId === coin.id;
        const seatName = seats.find((s) => s.seat === coin.seat)?.name ?? `Seat ${coin.seat + 1}`;
        const where =
          coin.state === 'HOME'
            ? 'at home'
            : coin.state === 'FINISHED' || index >= FINISHED_INDEX
              ? 'at the centre'
              : 'on the track';
        const scale = index < 0 ? 0.6 : 1; // seeds in a home tab are drawn smaller
        const label = `${seatName}, coin ${coinNumber(coin.id)}, ${where}${isLegal ? ', can move' : ''}`;
        const clickable = isLegal && !!onCoinClick;
        return (
          <g
            key={coin.id}
            className={`coin${isSelected ? ' is-selected' : ''}${isLegal ? ' is-legal' : ''}${hintCoinId === coin.id ? ' is-hint' : ''}`}
            style={{ transform: `translate(${at.x}px, ${at.y}px)` }}
            role={clickable ? 'button' : 'img'}
            tabIndex={clickable ? 0 : -1}
            aria-label={label}
            onClick={clickable ? () => onCoinClick!(coin.id) : undefined}
            onKeyDown={
              clickable
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onCoinClick!(coin.id);
                    }
                  }
                : undefined
            }
          >
            <CoinShape kind={COIN_SHAPES[coin.seat % COIN_SHAPES.length]} scale={scale} fill={colorOf(coin.seat)} selected={isSelected} />
            <text textAnchor="middle" dominantBaseline="central" className="coin-num" fontSize={11 * scale} style={upright}>
              {index >= FINISHED_INDEX ? (centreTop.get(coin.seat) === coin.id ? centreCount.get(coin.seat) : '') : coinNumber(coin.id)}
            </text>
          </g>
        );
      })}

      </g>
      {/* The chalk piece, drawing: it moves along the line being chalked, pointing along it */}
      {showHead && headItem && (
        <g
          className="chalk-piece"
          transform={`translate(${headItem.x1 + (headItem.x2 - headItem.x1) * headFrac} ${headItem.y1 + (headItem.y2 - headItem.y1) * headFrac}) rotate(${(Math.atan2(headItem.y2 - headItem.y1, headItem.x2 - headItem.x1) * 180) / Math.PI})`}
        >
          <ellipse cx={-6} cy={6} rx={34} ry={8} fill="#000" opacity={0.35} />
          <rect x={-30} y={-6} width={60} height={12} rx={6} fill="url(#chalkStick)" stroke="#9c9482" strokeWidth={0.7} />
          <rect x={-30} y={-6} width={60} height={3.2} rx={1.6} fill="#ffffff" opacity={0.55} />
          <circle cx={30} cy={0} r={3.2} fill="#ffffff" />
          <circle cx={31.5} cy={0} r={6} fill="#ffffff" opacity={0.25} />
        </g>
      )}
    </svg>
    </div>
  );
}
