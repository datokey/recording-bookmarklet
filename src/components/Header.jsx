import { Link } from 'react-router-dom';
import { LogIn, LogOut, Monitor, Moon, Sun, Ticket, User } from 'lucide-react';

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', ariaLabel: 'Mode terang', Icon: Sun },
  { value: 'dark', label: 'Dark', ariaLabel: 'Mode gelap', Icon: Moon },
  { value: 'system', label: 'System', ariaLabel: 'Ikuti sistem', Icon: Monitor },
];

export default function Header({
  themePref,
  onThemeChange,
  user,
  onLogout,
  logoutPending,
}) {
  function handleKeyDown(event) {
    const idx = THEME_OPTIONS.findIndex((o) => o.value === themePref);
    let nextIdx = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIdx = (idx + 1) % THEME_OPTIONS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIdx = (idx - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = THEME_OPTIONS.length - 1;
    }
    if (nextIdx === -1) return;
    event.preventDefault();
    onThemeChange(THEME_OPTIONS[nextIdx].value);
  }

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="brand" to="/" aria-label="Ticket Prep — Case Recorder">
          <span className="brand-mark" aria-hidden="true">
            <Ticket size={20} strokeWidth={1.9} />
          </span>
          <span className="brand-copy">
            <span className="brand-name">Ticket Prep</span>
            <span className="brand-sub">Privy · Zendesk</span>
          </span>
        </Link>
        <div className="header-meta">
          {user ? (
            <div className="header-account">
              <span className="header-pill header-pill--user" title={user.email}>
                <User size={13} strokeWidth={2} aria-hidden="true" />
                <span className="header-pill-text">{user.email}</span>
              </span>
              <button
                className="btn btn-secondary btn-sm"
                type="button"
                onClick={onLogout}
                disabled={logoutPending}
              >
                <LogOut size={14} strokeWidth={2} aria-hidden="true" />
                {logoutPending ? 'Keluar…' : 'Keluar'}
              </button>
            </div>
          ) : (
            <div className="header-account">
              <Link className="btn btn-ghost btn-sm" to="/login">
                <LogIn size={14} strokeWidth={2} aria-hidden="true" />
                Masuk
              </Link>
              <Link className="btn btn-primary btn-sm" to="/register">
                Daftar
              </Link>
            </div>
          )}
          <div
            className="theme-switch"
            role="radiogroup"
            aria-label="Tema tampilan"
            onKeyDown={handleKeyDown}
          >
            {THEME_OPTIONS.map(({ value, label, ariaLabel, Icon }) => {
              const active = themePref === value;
              return (
                <button
                  key={value}
                  className={`theme-btn${active ? ' is-active' : ''}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={ariaLabel}
                  title={label}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onThemeChange(value)}
                >
                  <Icon size={13} strokeWidth={2} aria-hidden="true" />
                  <span className="theme-btn-label">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
