import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '../components/layout/Sidebar';
import { Navbar } from '../components/layout/Navbar';
import { Loader } from '../components/common/Loader';
import { useAuth } from '../hooks/useAuth';
import { useData } from '../hooks/useData';
import { useScope } from '../hooks/useScope';
import { storage } from '../utils/storage';
import { STORAGE_KEYS } from '../utils/constants';

export default function DashboardLayout() {
  const { user } = useAuth();
  const { loading, notifications, tasks: allTasks } = useData();
  const { myTasks, tasks, reviews, suggestions } = useScope();
  const [collapsed, setCollapsed] = useState(() => storage.get(STORAGE_KEYS.SIDEBAR, false));
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const toggle = () => {
    if (window.matchMedia('(max-width: 991.98px)').matches) setMobileOpen((o) => !o);
    else setCollapsed((c) => { storage.set(STORAGE_KEYS.SIDEBAR, !c); return !c; });
  };

  const pendingEvidence = tasks.reduce((n, t) => n + t.evidence.filter((e) => e.reviewStatus === 'Pending').length, 0);
  const badges = {
    unread: notifications.filter((n) => !n.read).length,
    pendingTasks: myTasks.filter((t) => t.effectiveStatus !== 'Completed').length,
    overdueTasks: tasks.filter((t) => t.effectiveStatus === 'Overdue').length,
    pendingEvidence,
    upcomingReviews: reviews.filter((r) => r.status === 'Scheduled').length,
    openSuggestions: suggestions.filter((s) => !s.acknowledged && s.authorId !== user.id).length,
  };

  return (
    <div className={`tn-shell ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}>
      <Sidebar role={user.role} badges={badges} onNavigate={() => setMobileOpen(false)} />
      <div className="tn-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />
      <div className="tn-main">
        <Navbar onToggleSidebar={toggle} />
        <main className="tn-content" id="main">
          {loading && !allTasks.length ? <Loader /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
