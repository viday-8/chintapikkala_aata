import { useAdminSession } from '../admin/session';

/**
 * Developer tools. They appear inside the right-hand menu of each screen, and only for the admin account
 * (signed in as admin), in every build.
 * Nothing here changes the rules of the game.
 */
export interface DevItemsProps {
  testMode: boolean;
  onTestMode: (on: boolean) => void;
  onCrash: () => void;
  /** Only passed while a game is running. */
  onFinishCoin?: () => void;
}

export function DevItems({ testMode, onTestMode, onCrash, onFinishCoin }: DevItemsProps) {
  const admin = useAdminSession();
  if (!admin) return null;
  return (
    <section className="dev-section" aria-label="Developer tools">
      <h2>Developer</h2>
      <label className="switch dev-switch">
        <input type="checkbox" checked={testMode} onChange={(e) => onTestMode(e.target.checked)} />
        <span className="switch-track" aria-hidden="true"><span className="switch-knob" /></span>
        <span>Test mode</span>
      </label>
      {onFinishCoin && (
        <button type="button" className="dev-item" onClick={onFinishCoin}>Finish one coin</button>
      )}
      <button type="button" className="dev-item" onClick={onCrash}>Test the error screen</button>
    </section>
  );
}
