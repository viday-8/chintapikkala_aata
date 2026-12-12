import type { SeedFace } from '../game/seedEngine';

/** Seven seeds, each showing the face that landed up: cream or dark. They pop in one after another. */
export function SeedsRow({ faces, onToggle }: { faces: readonly SeedFace[]; onToggle?: (i: number) => void }) {
  return (
    <div className="seeds-row" role={onToggle ? 'group' : 'img'} aria-label={`Seeds: ${faces.filter((f) => f === 'bright').length} cream, ${faces.filter((f) => f === 'dark').length} dark`}>
      {faces.map((f, i) => {
        const seed = (
          <svg viewBox="0 0 24 36" width="26" height="38" aria-hidden="true" focusable="false">
            <path d="M12 2 C21 10 21 26 12 34 C3 26 3 10 12 2 Z" fill={f === 'bright' ? '#f2e1b0' : '#5a3418'} stroke="#23120a" strokeWidth="1.4" />
            <ellipse cx="9" cy="13" rx="2.6" ry="5" fill="#fff" opacity={f === 'bright' ? 0.6 : 0.18} />
          </svg>
        );
        return onToggle ? (
          <button key={i} type="button" className="seed-btn" style={{ animationDelay: `${i * 70}ms` }} aria-label={`Seed ${i + 1}: ${f === 'bright' ? 'cream' : 'dark'}. Tap to flip`} onClick={() => onToggle(i)}>
            {seed}
          </button>
        ) : (
          <span key={i} className="seed-pop" style={{ animationDelay: `${i * 70}ms` }}>{seed}</span>
        );
      })}
    </div>
  );
}
