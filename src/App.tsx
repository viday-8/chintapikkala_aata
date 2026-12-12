import { useEffect, useRef, useState } from 'react';
import { NEEDS_GAME, pathFor, routeName, type RouteName } from './routes';
import { GameScreen } from './ui/screens/GameScreen';
import { SetupScreen } from './ui/screens/SetupScreen';
import { OnlineEntry, OnlineLobby } from './ui/screens/OnlineScreen';
import { LocalTeamSetup } from './ui/screens/TeamBoard';
import type { TeamLayout } from './game/teamLayout';
import { BoardPreviewScreen, HistoryScreen, HomeScreen, RulesScreen, SettingsScreen } from './ui/screens/InfoScreens';
import { HowToPlayGuide } from './ui/screens/HowToPlayGuide';
import { PracticeScreen } from './ui/screens/PracticeScreen';
import { TeamUpChoice } from './ui/screens/TeamUpChoice';
import { AboutScreen } from './ui/screens/AboutScreen';
import { createGame } from './game/gameEngine';
import type { GameConfig } from './game/types';
import { LocalGameTransport, recallRoomToken, WebSocketTransport, type GameTransport } from './net/transport';
import { usePresenceCounts } from './net/presence';
import { useVisitTotals } from './net/visits';
import { clearGame, loadGame, loadSettings, rememberNames, saveSettings, type Settings } from './persist/store';
import type { SetupRequest } from './game/playerConfig';
import type { OnlineSetup } from './net/protocol';
import { DevItems } from './ui/DevMenu';
import { applyFeedbackSettings, bindAudioUnlock } from './ui/sound';
import { applyAccessibility } from './ui/accessibility';
import { setLanguage, t, useLanguage } from './i18n';
import { API_BASE } from './net/apiBase';
import { FeedbackHost } from './ui/FeedbackDialog';
import { ToastHost } from './ui/ToastHost';
import { onGoTo } from './ui/appNav';
import { AdminDashboard } from './admin/AdminScreens';
import { ReactionsPage } from './admin/ReactionsAdmin';
import { ProfileScreen, SignInScreen, WelcomeGate } from './account/AccountScreens';
import { chosenDisplayName, chosenGuest, finishGoogle, readGoogleReturn, syncLocalHistory, useAccount } from './account/account';
import { useAdminSession, useSession } from './admin/session';
import { getAdminSession, getSession } from './admin/session';
import { setAnalyticsEnabled, startSession, track } from './diagnostics/analytics';
import { recordStep } from './diagnostics/stepLog';
import { setReportContext } from './diagnostics/report';
import { ScreenBar } from './ui/ScreenBar';
import { GAME_EXIT_MS, navKind, withViewTransition } from './ui/viewTransition';
import { tError } from './i18n/logText';

/** Where the room server runs. Dev defaults to the local Worker; production can set VITE_API_URL. */
const WS_BASE: string = API_BASE
  ? API_BASE.replace(/^http/, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

/** Online play is two human players, no bots. */

type Screen =
  | { name: 'home' }
  | { name: 'setup' }
  | { name: 'teamup' }
  | { name: 'teamchoice' }
  | { name: 'teamonline' }
  | { name: 'online' }
  | { name: 'lobby'; transport: GameTransport; roomId: string; seat: number | null; link: string }
  | { name: 'preview' }
  | { name: 'history' }
  | { name: 'rules' }
  | { name: 'about' }
  | { name: 'guide' }
  | { name: 'practice' }
  | { name: 'login' }
  | { name: 'admin' }
  | { name: 'reactions' }
  | { name: 'profile' }
  | { name: 'settings' }
  | { name: 'game'; transport: GameTransport; mode: 'local' | 'online'; mySeat: number | null; myPlayer?: number | null; inviteLink: string | null; presencePlayers?: number };

/** The plain screens (no game or room behind them) for an address, used on load and for Back and Forward. */
function plainScreen(name: RouteName | null): Screen | null {
  if (!name || NEEDS_GAME.includes(name)) return null;
  return { name } as Screen;
}

/** The room code in a screen's own data (a lobby, or an online game's invite link), for the address bar. */
function roomOf(screen: Screen): string | null {
  if (screen.name === 'lobby') return screen.roomId;
  if (screen.name === 'game' && screen.mode === 'online' && screen.inviteLink) return new URL(screen.inviteLink).searchParams.get('room');
  return null;
}

/** Puts a screen's address in the browser bar (a new history step, so Back works). */
function pushRoute(screen: Screen): void {
  const target = pathFor(screen.name, roomOf(screen));
  if (`${window.location.pathname}${window.location.search}` !== target) window.history.pushState(null, '', target);
}

function roomFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('room');
}

/** The link another player opens to join this room. */
function inviteLink(roomId: string): string {
  return `${window.location.origin}/?room=${roomId}`;
}

export default function App() {
  useLanguage(); // draw everything again when the language changes
  const [screen, setScreen] = useState<Screen>(() => (roomFromUrl() ? { name: 'online' } : (plainScreen(routeName(window.location.pathname)) ?? { name: 'home' })));
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const [settings, setSettings] = useState<Settings>(() => {
    const saved = loadSettings();
    setLanguage(saved.language ?? 'en'); // the first screen is already in the chosen language
    return saved;
  });
  useEffect(() => {
    applyFeedbackSettings(settings);
    applyAccessibility(settings);
    setLanguage(settings.language ?? 'en');
    setAnalyticsEnabled(settings.analytics !== false);
    bindAudioUnlock();
    startSession({ lang: settings.language ?? 'en', theme: settings.theme ?? 'chalkboard' });
  }, [settings]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Live player counts from the room server (null when it cannot be reached). */
  const live = usePresenceCounts(API_BASE);
  const visitTotals = useVisitTotals();
  /** Developer tool: throws during render, to check the error screen. */
  const [devCrash, setDevCrash] = useState(false);
  const [gameLeaving, setGameLeaving] = useState(false);
  /** Every screen change animates: the old screen fades and slides out, the new one comes in. */
  const navigate = (next: Screen) =>
    withViewTransition(() => {
      setScreen(next);
      pushRoute(next);
    }, navKind(screenRef.current.name, next.name));

  // Who is signed in. A guest has no session. The first time someone arrives (and on a shared link),
  // they are asked once: sign in with Google, or carry on as a guest. Only when Google sign-in is set up.
  const session = useSession();
  /** Developer tools and test throws are for the admin account only. */
  const isAdmin = !!useAdminSession();
  const testMode = isAdmin && settings.defaultTestMode;
  const account = useAccount();
  const [gate, setGate] = useState(false);
  const [signInNote, setSignInNote] = useState<string | null>(null);
  // Asked once, when the game opens. Logging out later does not bring the question back.
  useEffect(() => {
    if (session || chosenGuest() || import.meta.env.MODE === 'test') return;
    setGate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (session) setGate(false);
  }, [session]);

  // Coming back from Google: finish the sign-in (or the linking), then show the profile or home.
  useEffect(() => {
    const ret = readGoogleReturn();
    if (!ret) return;
    void finishGoogle(ret).then((r) => {
      if (!r.ok) setSignInNote(r.error);
      else navigate({ name: r.mode === 'link' || r.isNew ? 'profile' : 'home' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Right after signing in, the games already on this device join the account's history.
  useEffect(() => {
    if (account) void syncLocalHistory(account.id);
  }, [account?.id]);

  // A menu anywhere can ask for the login, the analytics or the profile.
  useEffect(
    () =>
      onGoTo((target) => {
        if (target === 'login' && getAdminSession()) navigate({ name: 'admin' });
        else if (target === 'login' && getSession()) navigate({ name: 'profile' });
        else navigate({ name: target });
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // What the person opens is kept as a step for bug reports, and counted (anonymously) for the dashboard.
  useEffect(() => {
    recordStep('screen', `Opened the ${screen.name} screen`);
    setReportContext({ screen: screen.name, mode: screen.name === 'game' ? screen.mode : '' });
    if (screen.name !== 'login' && screen.name !== 'admin' && screen.name !== 'reactions' && screen.name !== 'profile') track('screen', { screen: screen.name });
  }, [screen.name]);

  const home = () => {
    setError(null);
    if ((screen.name === 'game' && screen.mode === 'online') || screen.name === 'lobby') {
      void screen.transport.disconnect();
    }
    navigate({ name: 'home' });
    setSettings(loadSettings());
  };

  const startLocal = async (req: SetupRequest, testMode: boolean) => {
    setError(null);
    try {
      const transport = new LocalGameTransport({ allowTestThrows: testMode });
      await transport.createRoom(req);
      rememberNames(req.names);
      // The setup board grows into the game board inside a view transition.
      navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
    }
  };

  /** Team Up on one device: each team is a seat, and the device passes between the teams. */
  const startLocalTeam = async (layout: TeamLayout, names: string[]) => {
    setError(null);
    try {
      rememberNames(names.filter((n, i) => n !== `Player ${i + 1}`));
      const transport = new LocalGameTransport({ allowTestThrows: testMode });
      await transport.createTeamGame(layout, testMode, names);
      navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null, presencePlayers: layout.slots.flat().length });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
    }
  };

  /** Rematch on this device: the same players and rules, a fresh board. */
  const [gameKey, setGameKey] = useState(0);
  const rematch = (config: GameConfig) => {
    clearGame();
    const transport = new LocalGameTransport({ state: createGame(config), allowTestThrows: config.allowTestThrows });
    setGameKey((k) => k + 1);
    setScreen((current) => ({
      name: 'game',
      transport,
      mode: 'local',
      mySeat: null,
      inviteLink: null,
      presencePlayers: current.name === 'game' ? current.presencePlayers : undefined,
    }));
  };

  const continueLocal = () => {
    const saved = loadGame();
    if (!saved) {
      navigate({ name: 'home' });
      return;
    }
    const transport = new LocalGameTransport({ state: saved, allowTestThrows: saved.config.allowTestThrows });
    navigate({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null });
  };

  /** New game: the game gathers into the table, the board shrinks back, and the setup opens. */
  const newGame = () => {
    clearGame();
    setError(null);
    setGameLeaving(true);
    setTimeout(() => {
      withViewTransition(() => {
        setGameLeaving(false);
        setScreen({ name: 'setup' });
        pushRoute({ name: 'setup' });
      }, 'game-exit');
    }, GAME_EXIT_MS);
  };

  /** Creates the room the player set up; the creator is the first player. Then the lobby waits for the others. */
  const createOnline = async (setup: OnlineSetup, name: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.createRoom(setup, name);
      navigate({ name: 'lobby', transport, roomId: info.roomId, seat: info.seat, link: inviteLink(info.roomId) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  };

  /** Joins by code. A player who opened the room before on this device gets their seat back (no name needed). */
  const joinOnline = async (roomId: string, name: string) => {
    setBusy(true);
    setError(null);
    try {
      const transport = new WebSocketTransport(API_BASE, WS_BASE);
      const info = await transport.joinRoom(roomId, undefined, name);
      navigate({ name: 'lobby', transport, roomId, seat: info.seat, link: inviteLink(roomId) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not join the room.');
    } finally {
      setBusy(false);
    }
  };

  // The room is full of players: the game starts.
  const startOnline = (lobby: Extract<Screen, { name: 'lobby' }>, mySeat: number) => {
    navigate({ name: 'game', transport: lobby.transport, mode: 'online', mySeat, myPlayer: lobby.seat, inviteLink: lobby.link });
  };

  // Opened on /game (a refresh during a pass-and-play game): the saved game carries on; with none, go home.
  useEffect(() => {
    if (roomFromUrl() || routeName(window.location.pathname) !== 'game') return;
    if (loadGame()) continueLocal();
    else window.history.replaceState(null, '', '/');
    // Runs once, on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An address that is not one of ours opens the home page and says so in the address bar.
  useEffect(() => {
    if (!roomFromUrl() && routeName(window.location.pathname) === null) window.history.replaceState(null, '', '/');
  }, []);

  // The browser's Back and Forward buttons: show the screen of the address that came up. A game or room that is
  // left this way is left properly (an online seat is given up like the Home button does).
  useEffect(() => {
    const onPop = () => {
      const cur = screenRef.current;
      if ((cur.name === 'game' && cur.mode === 'online') || cur.name === 'lobby') void cur.transport.disconnect();
      const code = roomFromUrl();
      const name = routeName(window.location.pathname);
      if (code) {
        withViewTransition(() => setScreen({ name: 'online' }), 'back');
      } else if (name === 'game') {
        const saved = loadGame();
        if (saved) {
          const transport = new LocalGameTransport({ state: saved, allowTestThrows: saved.config.allowTestThrows });
          withViewTransition(() => setScreen({ name: 'game', transport, mode: 'local', mySeat: null, inviteLink: null }), 'game');
        } else withViewTransition(() => setScreen({ name: 'home' }), 'back');
      } else {
        withViewTransition(() => setScreen(plainScreen(name) ?? { name: 'home' }), 'back');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Opened from an invite link on a device that already has a seat in that room: rejoin it straight away.
  useEffect(() => {
    const code = roomFromUrl();
    if (code && recallRoomToken(code)) void joinOnline(code, '');
    // Runs once, on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (devCrash) throw new Error('Deliberate test crash (developer tools)');

  const current = screen;
  const finishOneCoin =
    current.name === 'game'
      ? () => {
          const st = current.transport.currentState();
          const coin = st?.coins.find((c) => c.seat === st.currentSeat && c.state !== 'FINISHED');
          if (st && coin) current.transport.sendMove({ type: 'TEST_FINISH_COIN', coinId: coin.id }, st.version);
        }
      : undefined;

  const devItems = (
    <DevItems
      testMode={testMode}
      onTestMode={(on) => {
        const next = { ...settings, defaultTestMode: on };
        saveSettings(next);
        setSettings(next);
      }}
      onCrash={() => setDevCrash(true)}
      onFinishCoin={finishOneCoin}
    />
  );
  // Screens without their own bar get one: Home on the left, the menu (with developer tools) on the right.
  const hasOwnBar = screen.name === 'login' || screen.name === 'admin' || screen.name === 'reactions' || screen.name === 'profile' || screen.name === 'home' || screen.name === 'game' || screen.name === 'setup' || screen.name === 'teamup' || screen.name === 'teamchoice' || screen.name === 'about';
  // The lobby has its own "Leave room" button, so it does not need the top bar.
  const page = renderPage();
  return (
    <>
      {page}
      {!hasOwnBar && <ScreenBar onHome={home} />}
      <FeedbackHost />
      <ToastHost />
      {gate && (
        <WelcomeGate
          onGuest={() => setGate(false)}
          onSignIn={() => {
            setGate(false);
            navigate({ name: 'login' });
          }}
        />
      )}
      {signInNote && (
        <div className="signin-toast" role="alert">
          {tError(signInNote)}
          <button type="button" onClick={() => setSignInNote(null)} aria-label={t('Close')}>
            ×
          </button>
        </div>
      )}
    </>
  );

  function renderPage() {
  switch (screen.name) {
    case 'home':
      return (
        <HomeScreen
          canContinue={loadGame() !== null}
          onStart={() => navigate({ name: 'setup' })}
          onContinue={continueLocal}
          onOnline={() => navigate({ name: 'online' })}
          onTeamUp={() => navigate({ name: 'teamchoice' })}
          onPreview={() => navigate({ name: 'preview' })}
          onHistory={() => navigate({ name: 'history' })}
          onRules={() => navigate({ name: 'rules' })}
          onGuide={() => navigate({ name: 'guide' })}
          onAbout={() => navigate({ name: 'about' })}
          onSettings={() => navigate({ name: 'settings' })}
          liveTotal={live ? live.total : null}
          totalVisits={visitTotals ? visitTotals.visits : null}
        />
      );
    case 'setup':
      return (
        <>
          {error && <p role="alert" className="error-text">{tError(error)}</p>}
          <SetupScreen
            defaultTestMode={testMode}
            defaultName={chosenDisplayName(account)}
            onStart={startLocal}
            onBack={home}
          />
        </>
      );
    case 'teamup':
      return (
        <>
          <main className="online">
            <section className="online-card online-card-wide" aria-labelledby="team-local-title">
              <button type="button" className="online-back" onClick={() => navigate({ name: 'teamchoice' })} aria-label={t('Back')}>
                ‹ {t('Back')}
              </button>
              <h1 id="team-local-title">{t('Team Up on one device')}</h1>
              {error && <p role="alert" className="online-error">{tError(error)}</p>}
              <LocalTeamSetup onStart={startLocalTeam} busy={busy} />
            </section>
          </main>
        </>
      );
    case 'teamchoice':
      return (
        <TeamUpChoice
          onBack={home}
          onPassAndPlay={() => navigate({ name: 'teamup' })}
          onOnline={() => navigate({ name: 'teamonline' })}
        />
      );
    case 'online':
      return (
        <OnlineEntry
          defaultName={chosenDisplayName(account)}
          initialCode={roomFromUrl()}
          mode="standard"
          onCreate={createOnline}
          onJoin={joinOnline}
          onBack={home}
          error={error}
          busy={busy}
        />
      );
    case 'teamonline':
      return (
        <OnlineEntry
          defaultName={chosenDisplayName(account)}
          initialCode={roomFromUrl()}
          mode="team"
          onCreate={createOnline}
          onJoin={joinOnline}
          onBack={() => navigate({ name: 'teamchoice' })}
          error={error}
          busy={busy}
        />
      );
    case 'lobby':
      return (
        <OnlineLobby
          key={screen.roomId}
          transport={screen.transport}
          roomId={screen.roomId}
          seat={screen.seat}
          link={screen.link}
          onReady={(mySeat) => startOnline(screen, mySeat)}
          apiBase={API_BASE}
          onLeave={home}
        />
      );
    case 'preview':
      return <BoardPreviewScreen onBack={home} />;
    case 'history':
      return <HistoryScreen onBack={home} />;
    case 'rules':
      return <RulesScreen onBack={home} />;
    case 'about':
      return <AboutScreen onHome={home} />;
    case 'guide':
      return (
        <HowToPlayGuide
          onBack={home}
          onRules={() => navigate({ name: 'rules' })}
          onStart={() => navigate({ name: 'setup' })}
          onPractice={() => navigate({ name: 'practice' })}
        />
      );
    case 'practice':
      return <PracticeScreen onBack={home} onGuide={() => navigate({ name: 'guide' })} onStart={() => navigate({ name: 'setup' })} />;
    case 'settings':
      return <SettingsScreen onBack={home} devItems={devItems} />;
    case 'login':
      return <SignInScreen onBack={home} onDone={(a) => navigate({ name: a.displayName === 'Player' ? 'profile' : 'home' })} />;
    case 'admin':
      return <AdminDashboard onBack={home} />;
    case 'reactions':
      return <ReactionsPage onBack={home} />;
    case 'profile':
      return <ProfileScreen onBack={home} onAnalytics={() => navigate({ name: 'admin' })} onReactions={() => navigate({ name: 'reactions' })} onSignedOut={home} />;
    case 'game':
      return (
        <GameScreen
          key={gameKey}
          transport={screen.transport}
          mode={screen.mode}
          mySeat={screen.mySeat}
          myPlayer={screen.myPlayer ?? null}
          settings={settings}
          inviteLink={screen.inviteLink}
          onHome={home}
          onNewGame={newGame}
          onRematch={screen.mode === 'local' ? rematch : undefined}
          leaving={gameLeaving}
          apiBase={API_BASE}
          presencePlayers={screen.presencePlayers}
        />
      );
  }
  }
}
