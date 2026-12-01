import { useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { useAuth } from './auth/AuthContext.jsx';
import AccountMenu from './components/AccountMenu.jsx';
import { BrandMark } from './components/Icons.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import { PAGES } from './routes.jsx';

const APP_NAME = 'Task & Project Management';

export default function App() {
  const { user: currentUser, signOut } = useAuth();
  const userId = currentUser.id;
  const [unread, setUnread] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  // Poll the unread count so the badge updates without a page refresh.
  useEffect(() => {
    const load = () =>
      api('/notifications/unread-count', userId)
        .then((r) => setUnread(r.count))
        .catch(() => {});
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [userId]);

  // On a small screen the menu closes after you pick a page, and Esc closes it.
  useEffect(() => { setNavOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!navOpen) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setNavOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  // The browser tab names the page.
  useEffect(() => {
    const page = PAGES.find((p) => location.pathname === p.path || location.pathname.startsWith(`${p.path}/`));
    document.title = `${page ? page.label : 'Page not found'} \u00B7 ${APP_NAME}`;
  }, [location.pathname]);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">Skip to content</a>

      <header className="mobile-bar">
        <button
          type="button"
          className="menu-button"
          aria-label={navOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={navOpen}
          aria-controls="sidebar"
          onClick={() => setNavOpen(!navOpen)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <BrandMark size={28} />
        <span className="mobile-title">{APP_NAME}</span>
      </header>
      <div className={`scrim${navOpen ? ' open' : ''}`} onClick={() => setNavOpen(false)} aria-hidden="true" />

      <aside id="sidebar" className={`sidebar${navOpen ? ' open' : ''}`}>
        <div className="brand">
          <BrandMark />
          <span className="brand-name">Task &amp; Project<br />Management</span>
        </div>

        <nav className="nav" aria-label="Main">
          {PAGES.filter((page) => !page.hidden).map(({ path, label, Icon }) => (
            <NavLink key={path} to={path}>
              <Icon />
              <span>{label}</span>
              {path === '/notifications' && unread > 0 && (
                <span className="nav-badge" aria-label={`${unread} unread`}>{unread}</span>
              )}
            </NavLink>
          ))}
        </nav>

        <AccountMenu user={currentUser} onSignOut={signOut} />
      </aside>

      <main id="main" className="content" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Navigate to="/projects" replace />} />
          {PAGES.map(({ path, Component }) => (
            <Route key={path} path={`${path}/*`} element={<Component userId={userId} onChange={setUnread} />} />
          ))}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </div>
  );
}
