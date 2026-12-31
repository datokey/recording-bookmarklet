import { NavLink } from 'react-router-dom';

const TABS = [
  { to: '/', label: 'Case Recorder', end: true },
  { to: '/cases', label: 'Case Management' },
  { to: '/statistics', label: 'Statistics' },
  { to: '/settings', label: 'Settings' },
];

export default function NavTabs({ pendingCount, showPendingBadge }) {
  return (
    <nav className="workspace-nav" aria-label="Navigasi workspace">
      <div className="shell workspace-nav-inner">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `nav-tab${isActive ? ' is-active' : ''}`}
          >
            {tab.label}
            {tab.to === '/cases' && showPendingBadge && pendingCount > 0 && (
              <span className="nav-badge" aria-label={`${pendingCount} case pending`}>
                {pendingCount}
              </span>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
