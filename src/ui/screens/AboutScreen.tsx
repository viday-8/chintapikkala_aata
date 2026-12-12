import { CELL, GRID, MARGIN, VIEW } from '../boardGeometry';

import platformLogo from '../../assets/platform-logo.png';
import { t } from '../../i18n';
/**
 * A light, blurred board behind the credits. Plain lines only: the full game board has chalk filters,
 * which are too heavy to blur behind scrolling text.
 */
function BoardBackdrop() {
  const lines: JSX.Element[] = [];
  for (let i = 0; i <= 7; i++) {
    const p = MARGIN + i * CELL;
    lines.push(<line key={`v${i}`} x1={p} y1={MARGIN} x2={p} y2={MARGIN + GRID} />);
    lines.push(<line key={`h${i}`} x1={MARGIN} y1={p} x2={MARGIN + GRID} y2={p} />);
  }
  return (
    <svg viewBox={`0 0 ${VIEW} ${VIEW}`} className="about-grid" aria-hidden="true" focusable="false">
      {lines}
    </svg>
  );
}

export function AboutScreen({ onHome }: { onHome: () => void }) {
  return (
    <main className="about-stage">
      <div className="about-backdrop" aria-hidden="true">
        <BoardBackdrop />
      </div>

      <div className="about-window">
        {/* When the last line has left the screen, the game goes back to the home screen. */}
        <div className="about-credits" onAnimationEnd={(e) => { if (e.target === e.currentTarget) onHome(); }}>
          <p className="about-kicker">{t('About')}</p>
          <h1 className="about-title">
            Ashta Chamma
            <span className="telugu" lang="te">అష్టాచెమ్మా</span>
          </h1>
          <p className="about-line">{t('Seven seeds, a chalk board, and a throw that decides everything.')}</p>

          <h2 className="about-heading">{t('Crafted and developed by')}</h2>
          <p className="about-name">Viday Tenali</p>

          <h2 className="about-heading">{t('Origin of the game')}</h2>
          <p className="about-text">
            {t('Ashta Chamma is a traditional game of the Telugu-speaking regions of India, played with tamarind seeds on a board drawn in chalk. For generations, children and families have played it in village courtyards and homes.')}
          </p>

          <h2 className="about-heading">{t('Why we made it')}</h2>
          <p className="about-text">
            {t('We wanted the games we grew up with to stay alive, and to be playable from anywhere. Families and friends who have moved far apart can sit down to the same board again, virtually, and share the same enjoyment we had as children.')}
          </p>

          <p className="about-thanks">{t('Thanks for playing.')}</p>
          <p className="about-end">Ashta Chamma</p>
          <img className="about-platform-logo" src={platformLogo} alt="VGames" />
        </div>
      </div>

      <div className="about-home">
        <button type="button" className="btn-primary" onClick={onHome}>
          Home
        </button>
      </div>
    </main>
  );
}
