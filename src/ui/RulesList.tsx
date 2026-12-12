import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { RULES } from '../game/rules';
import { t } from '../i18n';
import { HAS_DEMO, RuleDemo } from './RuleDemos';

/**
 * The rules as one short, numbered list. Used by the Rules screen and by the Rules sheet inside a game.
 * `focus` scrolls to a rule and marks it, so a "Rule 8" chip in the game lands on the right one.
 */
export function RulesList({ focus }: { focus?: number | null }) {
  const markRef = useRef<HTMLLIElement | null>(null);
  const [open, setOpen] = useState<number | null>(focus && HAS_DEMO(focus) ? focus : null);
  useEffect(() => {
    markRef.current?.scrollIntoView?.({ block: 'center' });
  }, [focus]);
  return (
    <ol className="rules-list">
      {RULES.map((r) => (
        <li key={r.n} id={`rule-${r.n}`} ref={focus === r.n ? markRef : undefined} className={focus === r.n ? 'is-focus' : undefined}>
          <span className="rules-num" aria-hidden="true">{r.n}</span>
          <div>
            <h2>
              <span className="sr-only">{t('Rule {n}', { n: r.n })}: </span>
              {t(r.title)}
            </h2>
            <p>{t(r.text)}</p>
            {HAS_DEMO(r.n) && (
              <>
                <button type="button" className="rule-try" aria-expanded={open === r.n} onClick={() => setOpen(open === r.n ? null : r.n)}>
                  {open === r.n ? t('Hide') : t('Try it')}
                </button>
                {open === r.n && <RuleDemo n={r.n} />}
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The rules over the game, so a player never has to leave the board to check one. */
export function RulesSheet({ focus, onClose }: { focus?: number | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  // Drawn on the page itself, not inside the game screen, so nothing in the game's layout can move it.
  return createPortal(
    <div className="rules-sheet-backdrop" onClick={onClose}>
      <section className="rules-sheet" role="dialog" aria-modal="true" aria-label={t('Rules')} onClick={(e) => e.stopPropagation()}>
        <header>
          <h1>{t('Rules')}</h1>
          <button type="button" className="rules-close" aria-label={t('Close rules')} onClick={onClose}>✕</button>
        </header>
        <div className="rules-sheet-body">
          <RulesList focus={focus} />
        </div>
      </section>
    </div>,
    document.body,
  );
}

/**
 * One rule in a small pop-up: its number, its words, and its "Try it" demo when it has one.
 * Tapping a "Rule N" chip opens this. "All rules" opens the whole list.
 */
export function RulePopup({ n, onClose, onAll }: { n: number; onClose: () => void; onAll?: () => void }) {
  const rule = RULES.find((r) => r.n === n);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!rule) return null;
  return createPortal(
    <div className="rules-sheet-backdrop" onClick={onClose}>
      <section className="rules-sheet rule-popup" role="dialog" aria-modal="true" aria-label={`${t('Rule {n}', { n: rule.n })}: ${t(rule.title)}`} onClick={(e) => e.stopPropagation()}>
        <header>
          <h1><span className="rules-num" aria-hidden="true">{rule.n}</span> {t(rule.title)}</h1>
          <button type="button" className="rules-close" aria-label={t('Close rule')} onClick={onClose}>✕</button>
        </header>
        <div className="rules-sheet-body">
          <p className="rule-popup-text">{t(rule.text)}</p>
          {HAS_DEMO(rule.n) && <RuleDemo n={rule.n} />}
          {onAll && (
            <button type="button" className="linkish" onClick={onAll}>{t('See all rules')}</button>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
