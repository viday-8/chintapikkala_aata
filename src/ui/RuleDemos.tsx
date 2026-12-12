import { useState } from 'react';
import { t } from '../i18n';
import { Board } from './Board';
import { SeedsRow } from './SeedsRow';
import { createGame } from '../game/gameEngine';
import { FINISHED_INDEX } from '../game/pathConfig';
import { SCORE_MAPPING, throwKind, type SeedFace } from '../game/seedEngine';
import type { Coin } from '../game/types';
import { BOARD_SEATS, TURNS, TUTORIAL_CONFIG, MY_ROUTE, OPP_ROUTE, onTrack, plainIndex, safeIndex } from './screens/tutorialScene';

/* Small "try it" demos for the Rules. Each is self-contained and uses the real board. */

const base = () => createGame(TUTORIAL_CONFIG).coins;

/** One board with a before and an after: a button plays the change, and it can be reset. */
function BeforeAfter({ before, after, action, caption }: { before: Coin[]; after: Coin[]; action: string; caption: [string, string] }) {
  const [played, setPlayed] = useState(false);
  return (
    <div className="rule-demo">
      <div className="rule-demo-board">
        <Board seats={BOARD_SEATS} coins={played ? after : before} degrees={TURNS * 90} />
      </div>
      <p className="rule-demo-caption" role="status">{t(played ? caption[1] : caption[0])}</p>
      <button type="button" className="rule-demo-btn" onClick={() => setPlayed((p) => !p)}>{played ? t('Reset') : t(action)}</button>
    </div>
  );
}

/** Rule 2: flip the seeds and see the number they make. */
function SeedsDemo() {
  const [faces, setFaces] = useState<SeedFace[]>(['bright', 'dark', 'dark', 'bright', 'dark', 'dark', 'dark']);
  const cream = faces.filter((f) => f === 'bright').length;
  const value = SCORE_MAPPING[cream];
  const kind = throwKind(value);
  return (
    <div className="rule-demo">
      <SeedsRow faces={faces} onToggle={(i) => setFaces((f) => f.map((x, j) => (j === i ? (x === 'bright' ? 'dark' : 'bright') : x)))} />
      <p className="rule-demo-caption" role="status">
        {t(cream === 1 ? '{n} cream face' : '{n} cream faces', { n: cream })} = <strong>{value}</strong> · {kind === 'power' ? t('power: throw again') : t('normal: ends your throwing')}
      </p>
      <p className="rule-demo-hint">{t('Tap a seed to flip it.')}</p>
    </div>
  );
}

/** Rule 3: tap a number to see what kind it is. */
function NumbersDemo() {
  const [picked, setPicked] = useState<number | null>(null);
  const kind = picked === null ? null : throwKind(picked);
  return (
    <div className="rule-demo">
      <div className="guide-chips">
        {[2, 3, 4, 5, 6, 7, 11, 14].map((v) => (
          <button key={v} type="button" aria-pressed={picked === v} className={`guide-chip${throwKind(v) === 'power' ? ' is-power' : ''}${picked === v ? ' is-picked' : ''}`} onClick={() => setPicked(v)}>
            {v}
          </button>
        ))}
      </div>
      <p className="rule-demo-caption" role="status">
        {picked === null ? t('Tap a number.') : kind === 'power' ? t('{n} is a power number: you throw again.', { n: picked }) : t('{n} is a normal number: your throwing ends.', { n: picked })}
      </p>
    </div>
  );
}

const out = (coins: Coin[], n: number): Coin[] => {
  let c = coins;
  for (let i = 0; i < n; i++) c = onTrack(c, `s0-c${i}`, 0);
  return c;
};

const KILL_AT = plainIndex(9);
const SAFE_AT = safeIndex(6);

/** The demo for a rule, or null when the rule is plain text. */
export function RuleDemo({ n }: { n: number }) {
  switch (n) {
    case 2:
      return <SeedsDemo />;
    case 3:
      return <NumbersDemo />;
    case 4:
      return <BeforeAfter before={base()} after={out(base(), 1)} action="Throw a 6" caption={['All coins are at home.', 'The 6 brought one coin out by itself.']} />;
    case 5:
      return <BeforeAfter before={base()} after={out(base(), 7)} action="Throw 5 and 11" caption={['All coins are at home.', 'The 5 and the 11 together brought all 7 out.']} />;
    case 7:
      return (
        <BeforeAfter
          before={onTrack(onTrack(base(), 's0-c0', SAFE_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[SAFE_AT]))}
          after={onTrack(onTrack(base(), 's0-c0', SAFE_AT), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[SAFE_AT]))}
          action="Move with a 3"
          caption={['The opponent stands on an X.', 'Both coins share the X. Nobody is killed.']}
        />
      );
    case 6:
      return <BeforeAfter before={onTrack(base(), 's0-c0', 2)} after={onTrack(base(), 's0-c0', 6)} action="Move with a 4" caption={['Your coin is on box 2.', 'A 4 moved it 4 boxes.']} />;
    case 9:
      return (
        <BeforeAfter
          before={onTrack(onTrack(base(), 's0-c0', KILL_AT - 3), 's1-c0', OPP_ROUTE.indexOf(MY_ROUTE[KILL_AT]))}
          after={onTrack(base(), 's0-c0', KILL_AT)}
          action="Move with a 3"
          caption={['Your coin is 3 boxes behind the opponent.', 'Killed! Their coin goes home, and you throw again.']}
        />
      );
    case 11:
      return (
        <BeforeAfter
          before={onTrack(base(), 's0-c0', 44)}
          after={onTrack(base(), 's0-c0', FINISHED_INDEX).map((c) => (c.id === 's0-c0' ? { ...c, state: 'FINISHED' as const } : c))}
          action="Throw a 4"
          caption={['The coin needs exactly 4 to reach the centre.', 'Exactly 4: the coin is in the centre.']}
        />
      );
    default:
      return null;
  }
}

export const HAS_DEMO = (n: number) => [2, 3, 4, 5, 6, 7, 9, 11].includes(n);
