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
  const { loading, loadError, retry, notifications, tasks: allTasks, projects } = useData();
  const nothingLoaded = !allTasks.length && !projects.length;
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
          {loading && nothingLoaded ? <Loader /> : (loadError && nothingLoaded) ? <LoadFailed message={loadError} onRetry={retry} /> : (
            <>
              {loadError && (
                <div className="tn-callout warn mb-4" role="alert">
                  <i className="bi bi-exclamation-triangle" />
                  <div className="flex-grow-1">The latest data could not be loaded: {loadError} What you see may be out of date.</div>
                  <button type="button" className="btn btn-light btn-sm" onClick={retry}>Try again</button>
                </div>
              )}
              <Outlet />
            </>
          )}
        </main>
      </div>
    </div>
  );
}

/** Shown instead of an endless spinner when the first load fails. */
function LoadFailed({ message, onRetry }) {
  return (
    <div className="tn-loading" role="alert">
      <div className="text-center" style={{ maxWidth: 420 }}>
        <i className="bi bi-cloud-slash d-block mb-2" style={{ fontSize: '2rem' }} aria-hidden="true" />
        <h2 className="h5">Couldn’t load your data</h2>
        <p className="small tn-muted">{message}</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}><i className="bi bi-arrow-clockwise" /> Try again</button>
      </div>
    </div>
  );
}
