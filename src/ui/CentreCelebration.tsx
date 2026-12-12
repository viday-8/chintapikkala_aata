import { useEffect, useMemo, useRef, type CSSProperties } from 'react';

/** How long the celebration stays on screen (ms). */
export const CELEBRATE_MS = 1800;
const PIECES = 20;
const GOLD = '#e9b949';

interface CentreCelebrationProps {
  /** The seat whose coin reached the centre. */
  seat: number;
  name: string;
  color: string;
  /** Where it plays: on the player's card, or in the middle of the board (in the player's colour). */
  place?: 'card' | 'board';
  /** Board only: how many of the player's coins are now at the centre. */
  count?: number;
  /** Called when the celebration has finished, so it can be removed. */
  onDone: () => void;
}

/** Centre of a player's card on screen (px), or the middle of the window if the card is not there. */
function cardCentre(seat: number): { x: number; y: number } {
  const card = document.querySelector<HTMLElement>(`[data-seat-card="${seat}"]`);
  if (!card) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = card.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Centre of the board on screen (px), or the middle of the window if the board is not there. */
function boardCentre(): { x: number; y: number } {
  const board = document.querySelector<HTMLElement>('.board-wrap');
  if (!board) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = board.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * A coin reached the centre: confetti bursts from the player's card and "Reached the centre!"
 * rises above it. Pure CSS animation, so it stays light. Reduced motion shows only the words.
 */
export function CentreCelebration({ seat, name, color, place = 'card', count, onDone }: CentreCelebrationProps) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const at = useMemo(() => (place === 'board' ? boardCentre() : cardCentre(seat)), [seat, place]);
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => {
        const angle = (i / PIECES) * Math.PI * 2 + (i % 3) * 0.18;
        const dist = 80 + ((i * 37) % 70);
        return {
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist - 30,
          rot: ((i * 53) % 360) - 180,
          fill: i % 2 === 0 ? color : GOLD,
        };
      }),
    [color],
  );

  useEffect(() => {
    const t = setTimeout(() => doneRef.current(), CELEBRATE_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className={`centre-celebration${place === 'board' ? ' on-board' : ''}`}
      style={{ left: at.x, top: at.y }}
      {...(place === 'card' ? { role: 'status', 'aria-live': 'polite' as const } : { 'aria-hidden': true })}
    >
      {pieces.map((p, i) => (
        <span
          key={i}
          className="celebrate-piece"
          style={
            {
              '--dx': `${p.dx.toFixed(1)}px`,
              '--dy': `${p.dy.toFixed(1)}px`,
              '--rot': `${p.rot}deg`,
              background: p.fill,
            } as CSSProperties
          }
        />
      ))}
      {place === 'board' && <span className="celebrate-ring" style={{ borderColor: color }} />}
      <span className="celebrate-word" style={{ color }}>
        {place === 'board' ? (count !== undefined ? `${count} in the centre!` : 'Centre!') : `${name} reached the centre!`}
      </span>
    </div>
  );
}
