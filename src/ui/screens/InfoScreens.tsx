import { useEffect, useState } from 'react';
import { useAdminSession, useSession } from '../../admin/session';
import { formatClock } from '../../game/gameClock';
import { fetchAccountHistory } from '../../account/account';
import { LiveCount } from '../LiveCount';
import { RulesList } from '../RulesList';
import { AccountMenu, AccountMenuItems, LogoutItem } from '../AccountMenu';
import { MenuItem } from '../MenuItems';
import { useExclusiveMenu } from '../menuBus';
import platformLogo from '../../assets/platform-logo.png';
import { ConfirmDialog } from '../ConfirmDialog';
import { Board, type BoardSeat } from '../Board';

import { SAFE_CELLS_VERIFIED } from '../../game/boardConfig';
import { PLAYER_1_PATH, ROUTE_LENGTH, routeForSide, validateRoute } from '../../game/pathConfig';
import { SEAT_SIDES } from '../../game/playerConfig';
import { applyFeedbackSettings, play } from '../sound';
import { applyAccessibility } from '../accessibility';
import { LANGUAGES, setLanguage, t } from '../../i18n';
import { setAnalyticsEnabled } from '../../diagnostics/analytics';
import { clearHistory, loadHistory, loadSettings, saveSettings, THEMES, type Settings } from '../../persist/store';
import { HOME_SIDES } from '../../game/boardConfig';

/* ── Home-screen icons (inline, no dependency) ── */
export const Icon = {
  rules: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4.5h8.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3V4.5zM5 17a3 3 0 0 1 3-3h8.5M9 8.5h4.5" /></svg>
  ),
  online: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="6" r="2.6" /><circle cx="18" cy="18" r="2.6" /><path d="M8.3 10.8 15.8 7.2M8.3 13.2l7.5 3.6" /></svg>
  ),
  team: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="9" r="3" /><circle cx="16" cy="9" r="3" /><path d="M3 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5M11 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5" /></svg>
  ),
  board: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2" /><path d="M9.5 3.5v17M14.5 3.5v17M3.5 9.5h17M3.5 14.5h17" /></svg>
  ),
  history: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4M12 8v4.5l3 2" /></svg>
  ),
  howto: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.4 2.4 0 1 1 3.4 2.2c-.6.3-1 .9-1 1.6v.4M12 17h.01" /></svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" /></svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none" /></svg>
  ),
  resume: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4v4h4" /><path d="M10 9v6l4.5-3z" fill="currentColor" stroke="none" /></svg>
  ),
};

/** Decorative seeds drifting behind the hero. Purely visual, hidden from screen readers. */
const DRIFT_SEEDS: { x: number; y: number; s: number; d: number; r: number }[] = [
  { x: 8, y: 14, s: 1.0, d: 0, r: -24 }, { x: 88, y: 10, s: 0.7, d: 1.4, r: 18 },
  { x: 14, y: 72, s: 0.8, d: 2.2, r: 40 }, { x: 82, y: 68, s: 1.2, d: 0.6, r: -12 },
  { x: 50, y: 88, s: 0.6, d: 3.1, r: 60 }, { x: 93, y: 40, s: 0.55, d: 1.9, r: 8 },
  { x: 4, y: 44, s: 0.6, d: 2.7, r: -50 },
];

function DriftSeed({ s }: { s: (typeof DRIFT_SEEDS)[number] }) {
  return (
    <span
      className="drift-seed"
      style={{ left: `${s.x}%`, top: `${s.y}%`, '--sz': `${s.s * 46}px`, animationDelay: `${-s.d}s`, transform: `rotate(${s.r}deg)` } as React.CSSProperties}
    >
      <svg viewBox="0 0 40 60" aria-hidden="true">
        <defs>
          <radialGradient id="drift-body" cx="34%" cy="28%" r="78%">
            <stop offset="0%" stopColor="#c08a58" />
            <stop offset="45%" stopColor="#7d4a25" />
            <stop offset="100%" stopColor="#261308" />
          </radialGradient>
        </defs>
        <path d="M20 2 C34 16 34 44 20 58 C6 44 6 16 20 2 Z" fill="url(#drift-body)" stroke="#23120a" strokeWidth="1.2" />
        <ellipse cx="16" cy="24" rx="4.5" ry="8" fill="#fff6d6" opacity="0.55" />
      </svg>
    </span>
  );
}

/** The home screen: a title banner with the start button, the other choices at the bottom, and a top bar. */
export function HomeScreen(props: {
  /** Players in play right now, on every device and mode. Null when the server cannot be reached. */
  liveTotal: number | null;
  /** Every visit the game has had, or null when the server cannot say. */
  totalVisits: number | null;
  canContinue: boolean;
  onStart: () => void;
  onContinue: () => void;
  onOnline: () => void;
  onTeamUp: () => void;
  onPreview: () => void;
  onHistory: () => void;
  onRules: () => void;
  onGuide: () => void;
  onAbout: () => void;
  onSettings: () => void;
  /** Developer tools, shown inside the menu (development builds only). */
  devItems?: React.ReactNode;
}) {
  const [menuOpen, setMenuOpenRaw] = useExclusiveMenu('home');
  const setMenuOpen = (open: boolean | ((o: boolean) => boolean)) => setMenuOpenRaw(typeof open === 'function' ? open(menuOpen) : open);
  // Tapping anywhere outside the open menu (or pressing Escape) closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.home-menu-wrap')) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);
  const go = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  /** Pointer position over the banner: a soft tilt and a glow that follow the mouse (desktop). */
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    e.currentTarget.style.setProperty('--mx', `${x * 100}%`);
    e.currentTarget.style.setProperty('--my', `${y * 100}%`);
    e.currentTarget.style.setProperty('--tx', `${(x - 0.5) * 8}deg`);
    e.currentTarget.style.setProperty('--ty', `${-(y - 0.5) * 8}deg`);
  };
  const onLeave = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.setProperty('--tx', '0deg');
    e.currentTarget.style.setProperty('--ty', '0deg');
  };

  return (
    <main className="home-page home-gold">
      <div className="drift-layer" aria-hidden="true">
        {DRIFT_SEEDS.map((s, i) => (
          <DriftSeed key={i} s={s} />
        ))}
      </div>

      <div className="home-topbar">
        <button type="button" className="icon-round" aria-label={t('Game history')} title={t('Game history')} onClick={props.onHistory}>
          <span className="icon-svg">{Icon.history}</span>
        </button>
        <button type="button" className="icon-round" aria-label={t('Rules')} title={t('Rules')} onClick={props.onRules}>
          <span className="icon-svg">{Icon.rules}</span>
        </button>
        {/* Desktop and tablet: the rest of the buttons sit in the bar, as normal buttons */}
        <button type="button" className="text-btn desktop-only" onClick={props.onPreview}>{t('Board and routes')}</button>
        <button type="button" className="text-btn desktop-only" onClick={props.onAbout}>{t('About')}</button>
        {/* The account menu has its own icon on wide screens; on phones its entries are in the burger menu */}
        <span className="desktop-only account-desktop">
          <AccountMenu />
        </span>
        {/* Phones: the rest goes in the menu */}
        <div className="home-menu-wrap mobile-only">
          <button
            type="button"
            className="icon-round"
            aria-label={t('Menu')}
            aria-expanded={menuOpen}
            aria-controls="home-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className="burger-lines" aria-hidden="true"><i /><i /><i /></span>
          </button>
          {menuOpen && (
            <nav id="home-menu" className="home-menu" aria-label={t('More')}>
              <AccountMenuItems onPick={() => setMenuOpen(false)} />
              <MenuItem icon="board" label="Board and routes" onClick={go(props.onPreview)} />
              <MenuItem icon="about" label="About" onClick={go(props.onAbout)} />
              <LogoutItem onPick={() => setMenuOpen(false)} />
            </nav>
          )}
        </div>
      </div>

      <section className="hero-glass home-banner" onPointerMove={onMove} onPointerLeave={onLeave} aria-labelledby="home-title">
        <div className="hero-sheen" aria-hidden="true" />
        <h1 id="home-title" className="hero-title">
          Ashta Chamma
          <span className="telugu" lang="te">అష్టాచెమ్మా</span>
        </h1>
        <p className="hero-lead">{t('Seven seeds, a chalk board and a throw that decides everything.')}</p>
        {props.totalVisits !== null && (
          <p className="total-visits" aria-label={t('Total visits')}>
            {t('Total visits')}: <b>{props.totalVisits.toLocaleString()}</b>
          </p>
        )}
        <LiveCount count={props.liveTotal} text={(n) => t(n === 1 ? '{n} player in play now' : '{n} players in play now', { n })} />
        <div className="banner-start">
          <button type="button" className="btn-primary start-big" onClick={props.onStart}>
            <span className="btn-icon">{Icon.play}</span> {t('Pass and play')}
          </button>
          {props.canContinue && (
            <button type="button" className="btn-glass" onClick={props.onContinue}>
              <span className="btn-icon">{Icon.resume}</span> {t('Continue game')}
            </button>
          )}
        </div>
      </section>

      <img className="home-platform-logo" src={platformLogo} alt="VGames" />

      <nav className="home-choices" aria-label={t('More choices')}>
        <button type="button" className="choice" onClick={props.onOnline}>
          <span className="choice-icon">{Icon.online}</span>
          <span className="choice-label">{t('Play online')}</span>
        </button>
        <button type="button" className="choice" onClick={props.onGuide}>
          <span className="choice-icon"><span className="icon-glyph">?</span></span>
          <span className="choice-label">{t('How to play')}</span>
        </button>
        <button type="button" className="choice" onClick={props.onTeamUp}>
          <span className="choice-icon">{Icon.team}</span>
          <span className="choice-label">{t('Team Up')}</span>
        </button>
        <button type="button" className="choice" onClick={props.onSettings}>
          <span className="choice-icon">{Icon.settings}</span>
          <span className="choice-label">{t('Settings')}</span>
        </button>
      </nav>
    </main>
  );
}

export function BoardPreviewScreen({ onBack }: { onBack: () => void }) {
  const [showRoute, setShowRoute] = useState(true);
  const [routeSeat, setRouteSeat] = useState(0);
  const seats: BoardSeat[] = SEAT_SIDES[4].map((side, seat) => ({ seat, name: `Player ${seat + 1}`, side }));
  const side = seats[routeSeat].side;
  const route = routeForSide(side);
  const problems = validateRoute(route, { start: route[0], end: route[route.length - 1] });

  return (
    <main className="screen">
      <h1>{t('Board and routes')}</h1>
      <div className="notice preview-notice">
        <strong>Safe cells: {SAFE_CELLS_VERIFIED ? 'transcribed from the image' : 'UNVERIFIED'}</strong>
        <p>
          The 13 X-marked safe cells were transcribed from the reference board image (reference/board-reference.png).
          Please confirm them against the physical board.
        </p>
      </div>
      <label className="checkbox">
        <input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} /> Show route
      </label>{' '}
      <label>
        Route for{' '}
        <select value={routeSeat} onChange={(e) => setRouteSeat(Number(e.target.value))}>
          {seats.map((s) => (
            <option key={s.seat} value={s.seat}>{s.name} ({s.side})</option>
          ))}
        </select>
      </label>
      <p>
        Route check: {problems.length === 0 ? `OK, ${route.length} cells (expected ${ROUTE_LENGTH}).` : problems.join(' ')}
      </p>
      <div className="preview-board">
        <Board seats={seats} coins={[]} routeSeat={showRoute ? routeSeat : null} />
      </div>
      <p className="muted preview-foot">
        Player 1 is the top home. Cell 1 is {PLAYER_1_PATH[0]} and cell {ROUTE_LENGTH} is {PLAYER_1_PATH[ROUTE_LENGTH - 1]}.
        Homes: {HOME_SIDES.join(', ')}.
      </p>
      <div className="button-row">
        <button type="button" onClick={onBack}>{t('Back')}</button>
      </div>
    </main>
  );
}

export function HistoryScreen({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const [entries, setEntries] = useState(loadHistory());
  const [saved, setSaved] = useState(false);
  // Signed in: the history kept on the account (this device's games are added to it when signing in).
  useEffect(() => {
    if (!session) return;
    let alive = true;
    void fetchAccountHistory().then((items) => {
      if (alive && items) {
        setEntries(items);
        setSaved(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [session]);
  const [askClear, setAskClear] = useState(false);
  return (
    <main className="screen">
      <h1>{t('Game history')}</h1>
      {saved && <p className="muted small">{t('Saved to your account.')}</p>}
      {entries.length === 0 && <p>{t('No finished games yet.')}</p>}
      {entries.length > 0 && (
        <p className="muted small">Latest {Math.min(5, entries.length)} of {entries.length} games.</p>
      )}
      {entries.length > 0 && (
        <table className="history-table">
          <thead>
            <tr><th>{t('Finished')}</th><th>{t('Time')}</th><th>{t('Winner')}</th><th>{t('Players')}</th><th>{t('Kills')}</th><th>{t('Turns')}</th></tr>
          </thead>
          <tbody>
            {entries.slice(0, 5).map((e) => (
              <tr key={e.id}>
                <td>{new Date(e.finishedAt).toLocaleString()}</td>
                <td>{e.seconds === undefined ? '—' : formatClock(e.seconds * 1000)}</td>
                <td>{e.winnerName}</td>
                <td>{e.seatNames.join(', ')}</td>
                <td>{e.captures.join(', ')}</td>
                <td>{e.turns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="button-row">
        <button type="button" onClick={onBack}>{t('Back')}</button>
        {entries.length > 0 && (
          <button type="button" onClick={() => setAskClear(true)}>
            {t('Clear history')}
          </button>
        )}
      </div>
      {askClear && (
        <ConfirmDialog
          title="Clear game history?"
          message="All finished games on this device will be deleted."
          confirmLabel="Clear history"
          danger
          onCancel={() => setAskClear(false)}
          onConfirm={() => {
            setAskClear(false);
            clearHistory();
            setEntries([]);
          }}
        />
      )}
    </main>
  );
}

export function RulesScreen({ onBack }: { onBack: () => void }) {
  return (
    <main className="screen prose rules-page">
      <h1>{t('Rules')}</h1>
      <RulesList />
      <p className="muted small">{t('Some details are still pending: how many coins 5, 6 and 7 bring out (assumed one each).')}</p>
      <div className="button-row">
        <button type="button" onClick={onBack}>{t('Back')}</button>
      </div>
    </main>
  );
}

export function SettingsScreen({ onBack, devItems }: { onBack: () => void; devItems?: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings());
  const isAdmin = !!useAdminSession();
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
    applyFeedbackSettings(next);
    applyAccessibility(next);
    setAnalyticsEnabled(next.analytics !== false);
    setLanguage(next.language);
    if (patch.sound) play('tap');
  };
  return (
    <main className="screen">
      <h1>{t('Settings')}</h1>
      <fieldset className="theme-picker language-picker">
        <legend>{t('Language')}</legend>
        {LANGUAGES.map((l) => (
          <button
            key={l.code}
            type="button"
            lang={l.code}
            className={`theme-chip${settings.language === l.code ? ' is-on' : ''}`}
            aria-pressed={settings.language === l.code}
            onClick={() => update({ language: l.code })}
          >
            {l.label}
          </button>
        ))}
      </fieldset>
      <fieldset className="theme-picker">
        <legend>{t('Theme')}</legend>
        {THEMES.map((th) => (
          <button
            key={th.name}
            type="button"
            className={`theme-chip theme-${th.name}${settings.theme === th.name ? ' is-on' : ''}`}
            aria-pressed={settings.theme === th.name}
            onClick={() => update({ theme: th.name })}
          >
            <span className="theme-swatch" aria-hidden="true" />
            {t(th.label)}
          </button>
        ))}
      </fieldset>
      <label className="checkbox">
        <input type="checkbox" checked={settings.sound} onChange={(e) => update({ sound: e.target.checked })} />{' '}
        {t('Game sounds')}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.vibration} onChange={(e) => update({ vibration: e.target.checked })} />{' '}
        {t('Vibration on phones')}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.analytics} onChange={(e) => update({ analytics: e.target.checked })} />{' '}
        {t('Share anonymous usage (no names or chat)')}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.hints} onChange={(e) => update({ hints: e.target.checked })} />{' '}
        {t('Hint button')}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.colorBlind} onChange={(e) => update({ colorBlind: e.target.checked })} />{' '}
        {t('Colour-blind friendly colours')}
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.largeText} onChange={(e) => update({ largeText: e.target.checked })} />{' '}
        {t('Larger text')}
      </label>
      <label className="checkbox">
        {t('Move timer')}{' '}
        <select value={settings.moveTimer} onChange={(e) => update({ moveTimer: Number(e.target.value) })} aria-label={t('Move timer')}>
          <option value={0}>{t('Off')}</option>
          <option value={20}>{t('20 seconds')}</option>
          <option value={30}>{t('30 seconds')}</option>
          <option value={45}>{t('45 seconds')}</option>
        </select>
      </label>
      <label className="checkbox">
        <input type="checkbox" checked={settings.animate} onChange={(e) => update({ animate: e.target.checked })} />{' '}
        {t('Animate coin moves')}
      </label>
      {isAdmin && <label className="checkbox">
        <input type="checkbox" checked={settings.defaultTestMode} onChange={(e) => update({ defaultTestMode: e.target.checked })} />{' '}
        {t('Test mode on by default')}
      </label>}
      {devItems}
      <div className="button-row">
        <button type="button" onClick={onBack}>{t('Back')}</button>
      </div>
    </main>
  );
}
