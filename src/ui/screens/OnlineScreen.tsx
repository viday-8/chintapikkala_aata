import { useEffect, useRef, useState } from 'react';
import { cleanPlayerName, MAX_NAME_LENGTH } from '../../game/playerConfig';
import type { GameTransport, RoomUpdate } from '../../net/transport';
import type { OnlineSetup } from '../../net/protocol';
import { RoomSetup, TeamBoard } from './TeamBoard';
import { LobbyBoard } from './LobbyBoard';
import { usePresenceBeat } from '../../net/presence';
import { t } from '../../i18n';
import { tError } from '../../i18n/logText';

/* ───────── Entry: create a room, or join one with its code ───────── */

type EntryStep = 'choose' | 'setup' | 'create' | 'code' | 'join';

export interface OnlineEntryProps {
  /** A room code from the invite link, if the page was opened with one. */
  initialCode: string | null;
  busy: boolean;
  error: string | null;
  /** 'standard' for Play online; 'team' for Team Up online (creates a team room). */
  mode: 'standard' | 'team';
  /** A name to start with (the signed-in player's display name). */
  defaultName?: string;
  onCreate: (setup: OnlineSetup, name: string) => void;
  onJoin: (code: string, name: string) => void;
  onBack: () => void;
}

const CODE_LENGTH = 6;

export function OnlineEntry({ initialCode, busy, error, mode, defaultName = '', onCreate, onJoin, onBack }: OnlineEntryProps) {
  const [step, setStep] = useState<EntryStep>(initialCode ? 'join' : 'choose');
  const [code, setCode] = useState((initialCode ?? '').toUpperCase());
  const [name, setName] = useState(defaultName);
  const cleanName = cleanPlayerName(name);
  const cleanCode = code.replace(/[^A-Z2-9]/g, '');
  const [setup, setSetup] = useState<OnlineSetup | null>(null);

  const back = () => {
    if (step === 'choose') onBack();
    else if (step === 'join' && initialCode) onBack();
    else if (step === 'create') setStep('setup');
    else setStep('choose');
  };

  return (
    <main className="online">
      <section className="online-card" aria-labelledby="online-title">
        <button type="button" className="online-back" onClick={back} aria-label={t('Back')}>
          ‹ {t('Back')}
        </button>

        {step === 'choose' && (
          <>
            <h1 id="online-title">{mode === 'team' ? t('Team Up online') : t('Play online')}</h1>
            <p className="online-lede">
              {mode === 'team'
                ? t('Create a team room and share it. Players join from their own devices, in teams.')
                : t('Each player plays from their own device. Create a room, then share it.')}
            </p>
            <div className="online-choices">
              <button type="button" className="online-choice" onClick={() => setStep('setup')}>
                <span className="online-choice-title">{t('Create a room')}</span>
                <span className="online-choice-sub">{t('Get a code and a link to share')}</span>
              </button>
              <button type="button" className="online-choice" onClick={() => setStep('code')}>
                <span className="online-choice-title">{t('Join a room')}</span>
                <span className="online-choice-sub">{t('Enter the code you were sent')}</span>
              </button>
            </div>
          </>
        )}

        {step === 'code' && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (cleanCode.length === CODE_LENGTH) setStep('join');
            }}
          >
            <h1 id="online-title">{t('Room code')}</h1>
            <input
              className="online-code-input"
              aria-label={t('Room code')}
              value={code}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
              maxLength={CODE_LENGTH}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''))}
            />
            <button type="submit" className="online-primary" disabled={cleanCode.length !== CODE_LENGTH}>
              {t('Continue')}
            </button>
          </form>
        )}

        {step === 'setup' && (
          <>
            <h1 id="online-title">{t('Set up the room')}</h1>
            <p className="online-lede">{mode === 'team' ? t('Choose the players and the team size.') : t('Choose how many players.')}</p>
            <RoomSetup
              mode={mode}
              busy={busy}
              onContinue={(chosen) => {
                setSetup(chosen);
                setStep('create');
              }}
            />
          </>
        )}

        {(step === 'create' || step === 'join') && (
          <form
            className="online-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!cleanName || busy) return;
              if (step === 'create' && setup) onCreate(setup, cleanName);
              else onJoin(cleanCode, cleanName);
            }}
          >
            <h1 id="online-title">{step === 'create' ? t('Your name') : t('Join {code}', { code: cleanCode })}</h1>
            <p className="online-lede">
              {step === 'create' ? t('This is how the other players will see you.') : t('Choose the name you want to play with.')}
            </p>
            <input
              className="online-name-input"
              aria-label={t('Your name')}
              value={name}
              maxLength={MAX_NAME_LENGTH}
              autoComplete="nickname"
              autoFocus
              placeholder={t('Name')}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="online-primary" disabled={!cleanName || busy}>
              {busy ? t('Connecting…') : step === 'create' ? t('Create room') : t('Join room')}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="online-error">
            {tError(error)}
          </p>
        )}
      </section>
    </main>
  );
}

/* ───────── Lobby: waiting for the other player ───────── */

export interface OnlineLobbyProps {
  transport: GameTransport;
  roomId: string;
  /** This browser's seat. */
  seat: number | null;
  /** The invite link to share. */
  link: string;
  /** Called once every player has joined: the game starts. */
  /** Called once the game starts, with this player's seat in the game. */
  onReady: (mySeat: number) => void;
  onLeave: () => void;
  /** The room server address (for the live player count). */
  apiBase?: string;
}

export function OnlineLobby({ transport, roomId, seat, link, onReady, onLeave, apiBase }: OnlineLobbyProps) {
  const [update, setUpdate] = useState<RoomUpdate | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => transport.subscribeToUpdates((u) => setUpdate(u)), [transport]);

  const lobby = update?.lobby;
  // Someone in a lobby is one person in play: the live count includes them.
  usePresenceBeat(apiBase, lobby?.teamMode ? 'team-online' : 'online', 1, true);

  // The room starts when the host starts it. Everyone then moves to their seat in the game.
  const mySeatInGame = lobby?.started ? (lobby.seatOf[seat ?? 0] ?? null) : null;
  useEffect(() => {
    if (mySeatInGame !== null && mySeatInGame >= 0) readyRef.current(mySeatInGame);
  }, [mySeatInGame]);

  const copy = async (what: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  if (!lobby) {
    return (
      <LobbyBoard>
        <h1 id="lobby-title">{t('Connecting…')}</h1>
      </LobbyBoard>
    );
  }

  const joinedPlayers = lobby.players.filter((p) => p.joined);
  const everyoneHere = joinedPlayers.length === lobby.players.length;
  const isHost = seat === lobby.host;
  // Team Up needs two teams with players; standard needs two players.
  const teamsWithPlayers = lobby.slots.filter((slot) => slot.some((p) => lobby.players[p]?.joined)).length;
  const canStart = lobby.teamMode ? teamsWithPlayers >= 2 : joinedPlayers.length >= 2;

  return (
    <LobbyBoard>
      <p className="lobby-kicker">{lobby.teamMode ? t('Team Up room') : t('Online room')}</p>
      <h1 id="lobby-title" className="lobby-title">
        {everyoneHere ? t('Everyone is here') : t('Waiting for others to join')}
      </h1>
      <p className="lobby-lede">
        {t('{n} of {total} joined.', { n: joinedPlayers.length, total: lobby.players.length })}
        {lobby.teamMode ? ` ${t('Move yourself to the team you want.')}` : ''}
      </p>

      <div className="lobby-invite">
        <div className="lobby-code">
          <span className="lobby-code-value" aria-label={t('Room code {code}', { code: roomId })}>{roomId}</span>
          <button type="button" className="online-ghost" onClick={() => copy('code', roomId)}>
            {copied === 'code' ? t('Copied') : t('Copy code')}
          </button>
        </div>
        <button type="button" className="online-ghost lobby-copy-link" onClick={() => copy('link', link)}>
          {copied === 'link' ? t('Link copied') : t('Copy link')}
        </button>
      </div>

      {lobby.teamMode ? (
        <TeamBoard
          layout={{ teamSize: lobby.teamSize, slots: lobby.slots }}
          chips={lobby.players.map((p) => ({
            player: p.index,
            label: p.joined ? (p.name ?? `Player ${p.index + 1}`) : t('Open seat'),
            short: p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() || '?' : '',
            open: !p.joined,
          }))}
          canMove={(player) => player === seat && !lobby.started}
          onMove={(player, toSlot) => transport.moveLobbyPlayer?.(player, toSlot)}
        />
      ) : (
        <ul className="lobby-players" aria-label={t('Players')}>
          {lobby.players.map((p) => (
            <li key={p.index} className={p.joined ? 'is-joined' : ''}>
              <span className="lobby-avatar" aria-hidden="true">{p.joined ? (p.name ?? '?').trim().charAt(0).toUpperCase() : '·'}</span>
              <span className="lobby-name">{p.joined ? p.name : t('Waiting…')}</span>
              {seat === p.index && <span className="online-seat-tag">{t('You')}</span>}
            </li>
          ))}
        </ul>
      )}

      {isHost ? (
        <>
          <button type="button" className="online-primary lobby-start" disabled={!canStart} onClick={() => transport.startLobbyGame?.()}>
            {canStart ? t(joinedPlayers.length === 1 ? 'Start game with {n} player' : 'Start game with {n} players', { n: joinedPlayers.length }) : t('Start game')}
          </button>
          {!canStart && <p className="lobby-lede">{lobby.teamMode ? t('Needs players in 2 teams.') : t('Needs 2 players.')}</p>}
        </>
      ) : (
        <p className="lobby-lede">{t('Waiting for the host to start the game.')}</p>
      )}
      <button type="button" className="online-ghost online-leave" onClick={onLeave}>
        {t('Leave room')}
      </button>
    </LobbyBoard>
  );
}
