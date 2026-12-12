import { useEffect, useMemo, useRef, useState } from 'react';
import { Board } from '../Board';
import { RulePopup, RulesSheet } from '../RulesList';
import { SeedsRow } from '../SeedsRow';
import { applyAction, createGame } from '../../game/gameEngine';
import { actionForMove, legalOptions } from '../../game/movementEngine';
import { FINISHED_INDEX } from '../../game/pathConfig';
import { throwKind, type SeedFace } from '../../game/seedEngine';
import type { GameState } from '../../game/types';
import { t } from '../../i18n';
import { play } from '../sound';
import { BOARD_SEATS, ME, MY_ROUTE, OPP_ROUTE, TURNS, TUTORIAL_CONFIG, facesFor, onTrack, plainIndex, safeIndex, scene } from './tutorialScene';
import { tLog } from '../../i18n/logText';

/* ───────── How to play: a short mock game on the real board and the real engine. A coach tells you what to do. ───────── */

/** Your own latest throw (the opponent's throws are not shown). */
interface MyThrow {
  value: number;
  faces: SeedFace[];
}

interface Chapter {
  title: string;
  /** The rules this chapter shows. */
  rules: number[];
  /** The game this chapter starts with. */
  start: () => GameState;
  /** Numbers the Throw button gives, in order (the seeds are shown to match). Empty: nothing to throw here. */
  throws: number[];
  /** What the coach says now. */
  say: (my: MyThrow | null, done: boolean) => string;
  done: (s: GameState) => boolean;
}

const SAFE_AT = safeIndex(6);
const KILL_AT = plainIndex(9);
const coinAt = (s: GameState, id: string) => s.coins.find((c) => c.id === id);

const CHAPTERS: Chapter[] = [
  {
    title: 'Throw the seeds',
    rules: [2, 3],
    start: () => createGame(TUTORIAL_CONFIG),
    throws: [6, 3],
    say: (my, done) => {
      if (done) return 'The 6 brought a coin out of home by itself, and the 3 moved it 3 boxes. Then the opponent had their turn.';
      if (!my) return 'Tap Throw. Seven seeds land; count the cream faces for your number.';
      return t('You threw {n}: a power number. Power numbers let you throw again. Tap Throw once more.', { n: my.value });
    },
    done: (s) => coinAt(s, 's0-c0')?.state === 'ON_BOARD',
  },
  {
    title: 'Pick a coin',
    rules: [6],
    start: () => scene((c) => onTrack(onTrack(c, 's0-c0', 2), 's0-c1', 8), [4]),
    throws: [],
    say: (_my, done) => (done ? 'Moved 4 boxes. Every box is one step.' : 'You threw a 4. You have two coins out: tap the one you want to move.'),
    done: (s) => s.pending.length === 0 || s.coins.filter((c) => c.seat === ME && c.state === 'ON_BOARD').some((c) => c.pathIndex === 6 || c.pathIndex === 12),
  },
  {
    title: 'Safe boxes',
    rules: [7],
    start: () => scene((c) => onTrack(onTrack(c, 's0-c0', SAFE_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[SAFE_AT])), [3]),
    throws: [],
    say: (_my, done) => (done ? 'Both coins share the X. Nobody is killed on an X.' : 'The box with an X is safe. Move your coin onto the X where the opponent stands.'),
    done: (s) => coinAt(s, 's0-c0')?.pathIndex === SAFE_AT && coinAt(s, 's1-c0')?.state === 'ON_BOARD',
  },
  {
    title: 'Kill a coin',
    rules: [9],
    start: () => scene((c) => onTrack(onTrack(c, 's0-c0', KILL_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[KILL_AT])), [3]),
    throws: [],
    say: (_my, done) => (done ? 'Killed! Their coin goes home, and you throw again.' : 'No X here. Land on the opponent\'s coin to kill it.'),
    done: (s) => coinAt(s, 's1-c0')?.state === 'HOME',
  },
  {
    title: 'Reach the centre',
    rules: [10, 11, 12],
    start: () => scene((c) => onTrack(c, 's0-c0', 44), [3, 4], 1),
    throws: [],
    say: (_my, done) =>
      done
        ? 'A coin in the centre. Bring all 7 there to win.'
        : 'You have made a kill, so this coin may use the inner area. The centre needs the exact count: the 3 does not fit, so use the 4.',
    done: (s) => coinAt(s, 's0-c0')?.pathIndex === FINISHED_INDEX,
  },
];

export function HowToPlayGuide({ onBack, onRules, onStart, onPractice }: { onBack: () => void; onRules: () => void; onStart: () => void; onPractice?: () => void }) {
  const [index, setIndex] = useState(0);
  const chapter = CHAPTERS[index];
  const [state, setState] = useState<GameState>(() => chapter.start());
  const [throwNo, setThrowNo] = useState(0);
  const [seedsKey, setSeedsKey] = useState(0);
  const [myThrow, setMyThrow] = useState<MyThrow | null>(null);
  const [showRule, setShowRule] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const finished = index >= CHAPTERS.length;

  const done = !finished && chapter.done(state);
  const last = CHAPTERS.length - 1;

  const go = (next: number) => {
    setIndex(next);
    setState(next < CHAPTERS.length ? CHAPTERS[next].start() : createGame(TUTORIAL_CONFIG));
    setThrowNo(0);
    setMyThrow(null);
    setSeedsKey((k) => k + 1);
  };

  // The opponent's turn plays itself: they throw a 2, which has no move, and it comes straight back to you.
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (state.currentSeat === ME || state.phase !== 'AWAIT_THROW') return;
    const timer = setTimeout(() => {
      const r = applyAction(stateRef.current, { type: 'THROW', seat: 1, source: { kind: 'test', value: 2 } });
      if (r.ok) setState(r.state);
    }, 900);
    return () => clearTimeout(timer);
  }, [state]);

  const canThrow = !finished && chapter.throws.length > throwNo && state.currentSeat === ME && state.phase === 'AWAIT_THROW';
  const throwSeeds = () => {
    const value = chapter.throws[throwNo];
    const faces = facesFor(value);
    const r = applyAction(state, { type: 'THROW', seat: ME, source: { kind: 'seeds', faces } });
    if (!r.ok) return;
    setState(r.state);
    setMyThrow({ value, faces });
    setThrowNo((n) => n + 1);
    setSeedsKey((k) => k + 1);
    play('seeds');
  };

  const options = useMemo(
    () => (!finished && !done && state.phase === 'AWAIT_MOVE' && state.currentSeat === ME ? legalOptions(state, ME) : []),
    [state, finished, done],
  );
  const legal = Object.fromEntries(options.map((m) => [m.coinId, m.destinationId]));
  const tapCoin = (id: string) => {
    const move = options.find((m) => m.coinId === id);
    if (!move) return;
    const r = applyAction(state, { ...actionForMove(move), seat: ME });
    if (r.ok) {
      setState(r.state);
      play('tap');
    }
  };

  const status = [...state.log].reverse().find((e) => e.seat === ME);

  if (finished) {
    return (
      <main className="screen guide">
        <h1>{t('How to play')}</h1>
        <article className="guide-step guide-ready">
          <h2><span className="guide-num">✓</span> {t('You are ready')}</h2>
          <p className="guide-say">{t('That is the whole game: throw, move, kill, reach the centre. Any rule can be read again from the menu during a game.')}</p>
        </article>
        <div className="button-row guide-nav">
          <button type="button" onClick={() => go(last)}>{t('Back')}</button>
          <button type="button" className="btn-primary" onClick={onStart}>{t('Start playing')}</button>
        </div>
        <p className="muted small">
          <button type="button" className="linkish" onClick={onRules}>{t('All rules')}</button>
          {onPractice && <>{' · '}<button type="button" className="linkish" onClick={onPractice}>{t('Practice on the board')}</button></>}
        </p>
      </main>
    );
  }

  return (
    <main className="screen guide">
      <h1>{t('How to play')}</h1>
      <div className="guide-progress" role="group" aria-label={t('Steps')}>
        {CHAPTERS.map((c, i) => (
          <button key={c.title} type="button" aria-label={`${t('Step {n}', { n: i + 1 })}: ${t(c.title)}`} aria-current={i === index ? 'step' : undefined} onClick={() => go(i)} />
        ))}
      </div>

      <article className="guide-step" key={index}>
        <h2>
          <span className="guide-num">{index + 1}</span> {t(chapter.title)}
        </h2>
        <p className="guide-rules">
          {chapter.rules.map((n) => (
            <button key={n} type="button" className="rule-chip" onClick={() => setShowRule(n)}>{t('Rule {n}', { n })}</button>
          ))}
        </p>
        <p className={`guide-say${done ? ' is-done' : ''}`} role="status">
          {done ? '✓ ' : ''}
          {t(chapter.say(myThrow, done))}
        </p>

        {status && (
          <div className="guide-status" aria-live="polite">
            <span className="feed-text">{tLog(status.text)}</span>
            {status.rule !== undefined && (
              <button type="button" className="rule-chip" onClick={() => setShowRule(status.rule!)}>{t('Rule {n}', { n: status.rule })}</button>
            )}
          </div>
        )}

        {myThrow && chapter.throws.length > 0 && (
          <div className="guide-seeds" key={seedsKey}>
            <SeedsRow faces={myThrow.faces} />
            <span className={`guide-score${throwKind(myThrow.value) === 'power' ? ' is-power' : ''}`}>
              {myThrow.value} · {throwKind(myThrow.value) === 'power' ? t('power') : t('normal')}
            </span>
          </div>
        )}

        {state.pending.length > 0 && state.phase === 'AWAIT_MOVE' && (
          <p className="practice-numbers" aria-label={t('Your numbers')}>
            {t('Your numbers')} {state.pending.map((n, i) => <span key={i} className="seq">{n}</span>)}
          </p>
        )}

        {canThrow && (
          <button type="button" className="throw-button guide-throw-btn" onClick={throwSeeds}>{t('Throw')}</button>
        )}
        <div className="guide-board">
          <Board seats={BOARD_SEATS} coins={state.coins} degrees={TURNS * 90} legal={legal} hintCoinId={options[0]?.coinId ?? null} onCoinClick={options.length ? tapCoin : undefined} />
        </div>

      </article>

      <div className="button-row guide-nav">
        <button type="button" onClick={index === 0 ? onBack : () => go(index - 1)}>
          {index === 0 ? t('Home') : t('Back')}
        </button>
        <button type="button" className="btn-primary" disabled={!done} onClick={() => go(index + 1)}>
          {index === last ? t('Finish') : t('Next')}
        </button>
      </div>
      <p className="muted small">
        <button type="button" className="linkish" onClick={onStart}>{t('Skip, start playing')}</button>
        {' · '}
        <button type="button" className="linkish" onClick={onRules}>{t('All rules')}</button>
        {onPractice && <>{' · '}<button type="button" className="linkish" onClick={onPractice}>{t('Practice')}</button></>}
      </p>
      {showRule !== null && !showAll && <RulePopup n={showRule} onClose={() => setShowRule(null)} onAll={() => setShowAll(true)} />}
      {showRule !== null && showAll && <RulesSheet focus={showRule} onClose={() => { setShowAll(false); setShowRule(null); }} />}
    </main>
  );
}
