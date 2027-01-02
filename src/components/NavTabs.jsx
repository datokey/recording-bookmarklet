import { NavLink } from 'react-router-dom';

const TABS = [
  { to: '/', label: 'Case Recorder', end: true },
  { to: '/cases', label: 'Case Management' },
  { to: '/statistics', label: 'Statistics' },
  { to: '/admin/members', label: 'Anggota', superadminOnly: true },
  { to: '/settings', label: 'Settings' },
];

export default function NavTabs({ pendingCount, showPendingBadge, isSuperadmin = false }) {
  const visibleTabs = TABS.filter((tab) => !tab.superadminOnly || isSuperadmin);
  return (
    <nav className="workspace-nav" aria-label="Navigasi workspace">
      <div className="shell workspace-nav-inner">
        {visibleTabs.map((tab) => (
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
