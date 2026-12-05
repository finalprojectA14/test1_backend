import { NavLink, Link } from 'react-router-dom';
import { NAV } from '../../routes/navConfig';
import { ROLE_LABELS } from '../../utils/constants';
import logo from '../../assets/logo.svg';
import { isApiEnabled } from '../../services/api';

export function Sidebar({ role, badges = {}, onNavigate }) {
  const groups = NAV[role] || [];
  return (
    <aside className="tn-sidebar" aria-label="Main navigation">
      <Link to={`/${role}/dashboard`} className="tn-sidebar-brand" onClick={onNavigate}>
        <img src={logo} alt="" />
        <span className="tn-brand-text">TaskNest</span>
      </Link>
      <div className="tn-sidebar-role" title={ROLE_LABELS[role]}>
        <i className={`bi ${role === 'faculty' ? 'bi-mortarboard' : role === 'leader' ? 'bi-star' : 'bi-person'}`} aria-hidden="true" />
        <span>{ROLE_LABELS[role]} workspace</span>
      </div>
      <nav>
        {groups.map((g) => (
          <div className="tn-nav-group" key={g.group}>
            <div className="tn-nav-group-title">{g.group}</div>
            {g.items.map((item) => (
              <NavLink
                key={item.to}
                to={`/${role}/${item.to}`}
                end={['projects', 'team', 'tasks'].includes(item.to)}
                className={({ isActive }) => `tn-nav-link ${isActive ? 'active' : ''}`}
                onClick={onNavigate}
                title={item.label}
              >
                <i className={`bi ${item.icon}`} aria-hidden="true" />
                <span className="tn-nav-label">{item.label}</span>
                {item.badge && badges[item.badge] > 0 && <span className="tn-nav-badge">{badges[item.badge]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="tn-sidebar-footer">
        <i className={`bi ${isApiEnabled ? 'bi-shield-check' : 'bi-shield-exclamation'}`} aria-hidden="true" />
        <span className="tn-footer-text">{isApiEnabled ? 'Connected to the TaskNest server' : 'Demo mode · data stays in this browser'}</span>
      </div>
    </aside>
  );
}
