import { useMemo, useState, type DragEvent } from 'react';
import { loadProfiles } from '../../persist/store';
import { autoSplit, MAX_TEAM_PLAYERS, MAX_TEAM_SIZE, MIN_TEAM_PLAYERS, MIN_TEAM_SIZE, movePlayer, teamLayoutProblems, teamSetupProblems, type TeamLayout } from '../../game/teamLayout';
import type { OnlineSetup } from '../../net/protocol';
import { t } from '../../i18n';

export interface TeamChip {
  player: number;
  label: string;
  /** A seat nobody has taken yet: drawn as an empty coin. */
  open?: boolean;
  /** Short text on the coin (a number or an initial). */
  short?: string;
}

interface TeamBoardProps {
  layout: TeamLayout;
  /** One chip per player: the label shown on it. */
  chips: TeamChip[];
  /** Which players this viewer may move. */
  canMove: (player: number) => boolean;
  onMove: (player: number, toSlot: number) => void;
}

/**
 * The four team slots. Drag a player into another team, or tap a player and then a team (for
 * touch screens). A full team does not take another player.
 */
export function TeamBoard({ layout, chips, canMove, onMove }: TeamBoardProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const chipOf = (p: number) => chips.find((c) => c.player === p);
  const labelOf = (p: number) => chipOf(p)?.label ?? t('Player {n}', { n: p + 1 });
  const shortOf = (p: number) => chipOf(p)?.short ?? labelOf(p).charAt(0).toUpperCase();

  const dropOn = (slot: number) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const player = Number(e.dataTransfer.getData('text/plain'));
    if (Number.isInteger(player) && canMove(player)) onMove(player, slot);
    setPicked(null);
  };

  return (
    <div className="team-board">
      {layout.slots.map((members, slot) => {
        const full = members.length >= layout.teamSize;
        return (
          <section
            key={slot}
            className={`team-slot${members.length === 0 ? ' is-empty' : ''}${full ? ' is-full' : ''}${over === slot ? ' is-over' : ''}`}
            aria-label={t('Team {n}, {m} of {size}', { n: slot + 1, m: members.length, size: layout.teamSize })}
            onDragOver={(e) => e.preventDefault()}
            onDragEnter={() => setOver(slot)}
            onDragLeave={() => setOver((o) => (o === slot ? null : o))}
            onDrop={dropOn(slot)}
            onClick={() => {
              if (picked !== null && canMove(picked) && !full) {
                onMove(picked, slot);
                setPicked(null);
              }
            }}
          >
            <h3 className="team-title">
              Team {slot + 1}
              <span className="team-count">{members.length}/{layout.teamSize}</span>
            </h3>
            <ul className="team-members">
              {members.map((p) => (
                <li key={p}>
                  <button
                    type="button"
                    draggable={canMove(p)}
                    className={`coin-token${picked === p ? ' is-picked' : ''}${chipOf(p)?.open ? ' is-open' : ''}`}
                    title={labelOf(p)}
                    aria-label={t('{name}, team {n}', { name: labelOf(p), n: slot + 1 })}
                    aria-pressed={picked === p}
                    disabled={!canMove(p)}
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', String(p))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPicked(picked === p ? null : p);
                    }}
                  >
                    {shortOf(p)}
                  </button>
                </li>
              ))}
              {members.length === 0 && <li className="team-empty-note">{t('Drop here')}</li>}
            </ul>
          </section>
        );
      })}
      <p className="team-hint">{t('Drag a coin to another team, or tap a coin and then a team.')}</p>
    </div>
  );
}

/* ───────── Set up a room: standard or Team Up ───────── */

interface RoomSetupProps {
  onContinue: (setup: OnlineSetup) => void;
  busy: boolean;
  /** Play online creates standard rooms; Team Up online creates team rooms. */
  mode: 'standard' | 'team';
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="setup-stepper">
      <span className="setup-stepper-label">{t(label)}</span>
      <button type="button" aria-label={t('Fewer {what}', { what: t(label).toLowerCase() })} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output aria-label={t(label)}>{value}</output>
      <button type="button" aria-label={t('More {what}', { what: t(label).toLowerCase() })} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

/**
 * Set up a room before creating it: standard or Team Up, and how many players. The teams are chosen
 * on the next screen (the board), where each player moves themselves.
 */
export function RoomSetup({ onContinue, busy, mode: lockedMode }: RoomSetupProps) {
  const [mode, setMode] = useState<'standard' | 'team'>(lockedMode);
  const [players, setPlayers] = useState(2);
  const [teamSize, setTeamSize] = useState(2);
  const problems = mode === 'team' ? teamSetupProblems(players, teamSize) : [];

  return (
    <div className="room-setup">
      {lockedMode === 'team' ? null : (
        <div className="setup-modes" role="radiogroup" aria-label={t('Game type')}>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'standard'}
            className={`setup-mode${mode === 'standard' ? ' is-on' : ''}`}
            onClick={() => {
              setMode('standard');
              setPlayers((p) => Math.min(p, 4));
            }}
          >
            {t('Standard')}
            <small>{t('2 to 4 players, each alone')}</small>
          </button>
          <button type="button" role="radio" aria-checked={mode === 'team'} className={`setup-mode${mode === 'team' ? ' is-on' : ''}`} onClick={() => { setMode('team'); setPlayers((p) => Math.max(p, MIN_TEAM_PLAYERS)); }}>
            {t('Team Up')}
            <small>{t('3 to 8 players, 2 to 4 teams')}</small>
          </button>
        </div>
      )}

      <Stepper label="Players" value={players} min={mode === 'team' ? MIN_TEAM_PLAYERS : 2} max={mode === 'team' ? MAX_TEAM_PLAYERS : 4} onChange={setPlayers} />
      <div className={`expand${mode === 'team' ? ' is-open' : ''}`} {...(mode === 'team' ? {} : { inert: '' })}>
        <div className="expand-inner">
          <Stepper label="Per team" value={teamSize} min={MIN_TEAM_SIZE} max={MAX_TEAM_SIZE} onChange={setTeamSize} />
        </div>
      </div>
      <p className="setup-note">{t('You choose the teams on the next screen. Each player moves themselves.')}</p>

      {problems.length > 0 && <p role="alert" className="online-error">{problems[0]}</p>}

      <button
        type="button"
        className="online-primary"
        disabled={busy || problems.length > 0}
        onClick={() => onContinue(mode === 'standard' ? { mode: 'standard', players: players as 2 | 3 | 4 } : { mode: 'team', players, teamSize })}
      >
        {t('Continue')}
      </button>
    </div>
  );
}

/* ───────── Team Up on one device: set up the teams, then pass the device ───────── */

export function LocalTeamSetup({ onStart, busy }: { onStart: (layout: TeamLayout, names: string[]) => void; busy: boolean }) {
  const [names, setNames] = useState<string[]>(() => Array.from({ length: MAX_TEAM_PLAYERS }, () => ''));
  const profiles = useMemo(() => loadProfiles(), []);
  const nameOf = (p: number) => names[p]?.trim() || t('Player {n}', { n: p + 1 });
  const [players, setPlayers] = useState(4);
  const [teamSize, setTeamSize] = useState(2);
  const [manual, setManual] = useState<TeamLayout | null>(null);
  const layout = useMemo(() => autoSplit(players, teamSize), [players, teamSize]);
  const shown = manual ?? layout;
  const teamsInUse = shown.slots.filter((s) => s.length > 0).length;
  const problems = [...teamSetupProblems(players, teamSize), ...teamLayoutProblems(shown, players)];
  if (problems.length === 0 && teamsInUse < 2) problems.push(t('Put players in at least two teams.'));
  const chips: TeamChip[] = Array.from({ length: players }, (_, p) => ({ player: p, label: nameOf(p), short: String(p + 1) }));

  return (
    <div className="room-setup">
      <Stepper label="Players" value={players} min={MIN_TEAM_PLAYERS} max={MAX_TEAM_PLAYERS} onChange={(v) => { setPlayers(v); setManual(null); }} />
      <Stepper label="Per team" value={teamSize} min={MIN_TEAM_SIZE} max={MAX_TEAM_SIZE} onChange={(v) => { setTeamSize(v); setManual(null); }} />
      <TeamBoard layout={shown} chips={chips} canMove={() => true} onMove={(player, toSlot) => { const next = movePlayer(shown, player, toSlot); if (next) setManual(next); }} />
      <div className="team-names" aria-label={t('Player names')}>
        {Array.from({ length: players }, (_, p) => (
          <label key={p} className="team-name-field">
            <span className="team-name-num" aria-hidden="true">{p + 1}</span>
            <input
              type="text"
              list="team-profile-names"
              maxLength={20}
              value={names[p]}
              placeholder={t('Player {n}', { n: p + 1 })}
              aria-label={t('Name for player {n}', { n: p + 1 })}
              onChange={(e) => setNames((prev) => prev.map((n, i) => (i === p ? e.target.value : n)))}
            />
          </label>
        ))}
        <datalist id="team-profile-names">
          {profiles.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      </div>
      <p className="setup-note">{t('Each team plays as one side: it shares its seven coins and takes one turn at a time. The device passes from team to team.')}</p>
      {problems.length > 0 && <p role="alert" className="online-error">{problems[0]}</p>}
      <button type="button" className="btn-primary start-big" disabled={busy || problems.length > 0} onClick={() => onStart(shown, Array.from({ length: players }, (_, p) => nameOf(p)))}>
        {t('Start game')}
      </button>
    </div>
  );
}
