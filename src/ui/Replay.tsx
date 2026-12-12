import { useEffect, useState } from 'react';
import type { Coin } from '../game/types';
import { commentate } from '../game/commentary';
import { Board, type BoardSeat } from './Board';
import { t } from '../i18n';
import { tCommentary } from '../i18n/logText';

/** One step of the game, kept so it can be watched again. Only what the board and the caption need. */
export interface ReplayFrame {
  coins: Coin[];
  /** The log line that led to this step. */
  caption: string;
  /** The seat the caption is about (for its colour). */
  seat: number | null;
}

/** Most frames kept in a game, so a very long game cannot use much memory. */
export const MAX_REPLAY_FRAMES = 1500;

/** Adds a step to the recording when the coins moved (or the first step). Pure: returns the new list. */
export function recordFrame(frames: ReplayFrame[], coins: Coin[], caption: string, seat: number | null): ReplayFrame[] {
  const sig = (cs: Coin[]) => cs.map((c) => `${c.state[0]}${c.pathIndex}`).join(',');
  const last = frames[frames.length - 1];
  if (last && sig(last.coins) === sig(coins)) return frames;
  const next = [...frames, { coins, caption, seat }];
  return next.length > MAX_REPLAY_FRAMES ? next.slice(next.length - MAX_REPLAY_FRAMES) : next;
}

const SPEEDS = [1, 2, 4] as const;
const STEP_MS = 650;

/** Watch the game again: the board steps through every move. Play, pause, scrub and change speed. */
export function Replay({ frames, seats, colors, onClose }: { frames: ReplayFrame[]; seats: BoardSeat[]; colors: readonly string[]; onClose: () => void }) {
  const last = Math.max(0, frames.length - 1);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(2);

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setIndex((i) => Math.min(last, i + 1)), STEP_MS / speed);
    return () => clearTimeout(t);
  }, [playing, index, last, speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const frame = frames[index];
  if (!frame) return null;
  const color = frame.seat !== null ? colors[frame.seat] : undefined;
  return (
    <div className="overlay replay-overlay" role="dialog" aria-modal="true" aria-label="Game replay">
      <div className="overlay-card replay-card">
        <div className="replay-head">
          <strong>{t('Replay')}</strong>
          <button type="button" className="replay-close" onClick={onClose} aria-label="Close replay">✕</button>
        </div>
        <div className="replay-board">
          <Board seats={seats} coins={frame.coins} />
        </div>
        <p className="replay-caption" style={{ color }} aria-live="polite">{commentate(frame.caption, index, tCommentary)}</p>
        <div className="replay-controls">
          <button
            type="button"
            className="replay-play"
            onClick={() => {
              if (index >= last) setIndex(0);
              setPlaying((p) => (index >= last ? true : !p));
            }}
            aria-label={playing ? 'Pause' : index >= last ? 'Watch again' : 'Play'}
          >
            {playing ? '❚❚' : index >= last ? '↺' : '▶'}
          </button>
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            aria-label="Replay position"
            onChange={(e) => {
              setPlaying(false);
              setIndex(Number(e.target.value));
            }}
          />
          <button type="button" className="replay-speed" onClick={() => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])} aria-label={`Speed ${speed}x`}>
            {speed}×
          </button>
        </div>
      </div>
    </div>
  );
}
