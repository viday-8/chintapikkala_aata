import { applyAction } from './gameEngine';
import { gameElapsedMs } from './gameClock';
import { makeGame } from './fixtures';
import { facesFor } from '../ui/screens/tutorialScene';

/** Hands the device over, if the game is waiting for that. */
const handOver = (g: ReturnType<typeof makeGame>) => {
  if (g.phase !== 'PASS_DEVICE') return g;
  const r = applyAction(g, { type: 'ACK_PASS', seat: g.passTo ?? g.currentSeat });
  if (!r.ok) throw new Error(r.error);
  return r.state;
};

const throwFor = (g: ReturnType<typeof makeGame>, auto?: boolean) =>
  applyAction(g, { type: 'THROW', seat: g.currentSeat, source: { kind: 'seeds', faces: facesFor(3) }, ...(auto ? { auto: true } : {}) });

describe('Pause', () => {
  it('stops throws and moves until someone resumes', () => {
    const g = makeGame({ total: 2, humans: 2 });
    const p = applyAction(g, { type: 'PAUSE', seat: 1 });
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.state.paused?.by).toBe(g.config.seats[1].name);
    const blocked = throwFor(p.state);
    expect(blocked.ok).toBe(false);
    expect(!blocked.ok && blocked.error).toMatch(/paused/);
    expect(applyAction(p.state, { type: 'PAUSE', seat: 0 }).ok).toBe(false);
    const r = applyAction(p.state, { type: 'RESUME', seat: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.paused).toBeNull();
    expect(throwFor(r.state).ok).toBe(true);
  });

  it('the game clock stands still while paused and skips the paused time afterwards', () => {
    const base = { ...makeGame({ total: 2, humans: 2 }), startedAt: 1000 };
    expect(gameElapsedMs({ ...base, paused: { by: 'A', at: 6000 } }, 60_000)).toBe(5000);
    expect(gameElapsedMs({ ...base, paused: null, pausedMs: 20_000 }, 31_000)).toBe(10_000);
  });
});

describe('Auto throw', () => {
  it('marks the seat auto, and a manual throw by that seat clears it', () => {
    const g = makeGame({ total: 2, humans: 2 });
    const a = throwFor(g, true);
    expect(a.ok && a.state.autoSeats).toEqual([0]);
    if (!a.ok) return;
    // A 3 ends the turn with no move, so it is the other seat's turn; they throw by hand, and seat 0 stays marked.
    const b = throwFor(handOver(a.state));
    expect(b.ok && b.state.autoSeats).toEqual([0]);
    if (!b.ok) return;
    // Back to seat 0, who now throws by hand: the mark goes.
    const c = throwFor(handOver(b.state));
    expect(c.ok && c.state.autoSeats).toEqual([]);
  });
});
