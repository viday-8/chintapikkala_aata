import { t } from '../../i18n';
/**
 * Team Up, first choice: play the teams on one device (pass and play), or create a Team Up room
 * that the players join from their own devices. Same card style as Play online.
 */
export function TeamUpChoice({ onBack, onPassAndPlay, onOnline }: { onBack: () => void; onPassAndPlay: () => void; onOnline: () => void }) {
  return (
    <main className="online">
      <section className="online-card" aria-labelledby="team-title">
        <button type="button" className="online-back" onClick={onBack} aria-label={t('Back')}>
          ‹ Back
        </button>
        <h1 id="team-title">{t('Team Up')}</h1>
        <p className="online-lede">{t('Players share a team. Choose how the teams play.')}</p>
        <div className="online-choices">
          <button type="button" className="online-choice" onClick={onPassAndPlay}>
            <span className="online-choice-title">{t('Pass and play')}</span>
            <span className="online-choice-sub">{t('One device, the teams take turns')}</span>
          </button>
          <button type="button" className="online-choice" onClick={onOnline}>
            <span className="online-choice-title">{t('Play online')}</span>
            <span className="online-choice-sub">{t('Create a team room and share it')}</span>
          </button>
        </div>
      </section>
    </main>
  );
}
