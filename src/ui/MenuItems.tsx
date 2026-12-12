import type { ReactNode } from 'react';
import { t } from '../i18n';

/** Small line icons for the menus, so every entry has a picture as well as its name. */
const PATHS: Record<string, ReactNode> = {
  signin: <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10M14 8l4 4-4 4M18 12H9" />,
  profile: (
    <>
      <circle cx="12" cy="8.5" r="3.4" />
      <path d="M5 19.5c.9-3.7 3.5-5.5 7-5.5s6.1 1.8 7 5.5" />
    </>
  ),
  pause: <path d="M8 5v14M16 5v14" />,
  rules: <path d="M5 4.5h8.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3V4.5zM5 17a3 3 0 0 1 3-3h8.5M9 8.5h4.5" />,
  analytics: <path d="M5 19.5V11M10 19.5V5M15 19.5v-6.5M20 19.5V9" />,
  reactions: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M9 14.2c.8 1 1.8 1.5 3 1.5s2.2-.5 3-1.5M9.3 9.6h.1M14.7 9.6h.1" />
    </>
  ),
  logout: <path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10M15 8l4 4-4 4M19 12h-9" />,
  suggest: (
    <>
      <path d="M12 3.5a6 6 0 0 0-3.4 10.9c.5.4.9.9.9 1.5V17h5v-1.1c0-.6.4-1.1.9-1.5A6 6 0 0 0 12 3.5z" />
      <path d="M9.5 20h5" />
    </>
  ),
  report: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" />
    </>
  ),
  board: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="1.5" />
      <path d="M4.5 9.5h15M4.5 14.5h15M9.5 4.5v15M14.5 4.5v15" />
    </>
  ),
  about: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 11v5M12 8v.2" />
    </>
  ),
  home: <path d="M4 11.2 12 4.5l8 6.7M6.5 10v9.5h11V10M10 19.5v-5h4v5" />,
  log: <path d="M8 6.5h11M8 12h11M8 17.5h11M4.5 6.5h.1M4.5 12h.1M4.5 17.5h.1" />,
  chevron: <path d="M9 6l6 6-6 6" />,
};

export type MenuIconName = keyof typeof PATHS;

export function MenuIcon({ name }: { name: MenuIconName }) {
  return (
    <svg className="menu-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

/** One row of a menu: the icon, then the name. */
export function MenuItem({ icon, label, onClick, expanded, danger }: { icon: MenuIconName; label: string; onClick: () => void; expanded?: boolean; danger?: boolean }) {
  return (
    <button type="button" className={`menu-item${danger ? ' is-danger' : ''}`} onClick={onClick} aria-expanded={expanded}>
      <MenuIcon name={icon} />
      <span>{t(label)}</span>
    </button>
  );
}
