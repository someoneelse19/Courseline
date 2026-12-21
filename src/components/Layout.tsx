import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AccountBanner } from './AccountBanner';
import { TokenExpiryBanner } from './TokenExpiry';
import { ErrorBoundary } from './ErrorBoundary';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Spinner } from './ui';
import { Welcome } from './Welcome';
import { useRecordScreen } from '../hooks/useRecordVisit';

/**
 * App shell: header on top, sidebar (dashboard / courses / settings) on the left,
 * routed page on the right. THIS is the only place page padding lives — pages must
 * not add their own outer padding, so spacing is identical everywhere.
 */
export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useRecordScreen(); // the main screens go in Courseline's history (Settings → Account)

  // Messages fills the whole area like a chat app (its own panes scroll), so it gets no page padding.
  const fullBleed = pathname === '/messages' || pathname.startsWith('/messages/');

  // Close the mobile drawer after navigating.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="app-shell flex flex-col">
      <Header onMenu={() => setMenuOpen((o) => !o)} />
      <div className="relative flex flex-1 overflow-hidden">
        <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
        <main className={`min-w-0 flex-1 ${fullBleed ? 'flex flex-col overflow-hidden' : 'relative isolate overflow-x-hidden overflow-y-auto p-4 pb-[calc(1rem+var(--safe-bottom))] md:p-6'}`}>
          {/* School-wide announcements (calendar-dashboard); on padded screens the padding already spaces them. */}
          <div className={fullBleed ? '' : '-mx-4 -mt-4 mb-4 md:-mx-6 md:-mt-6'}>
            <TokenExpiryBanner />
            <AccountBanner />
          </div>
          {/* key=pathname resets the boundary when navigating away from a crashed page */}
          <ErrorBoundary key={pathname}>
            {/* Most screens load on first visit (App.tsx). */}
            <Suspense fallback={<Spinner />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Welcome onMenu={setMenuOpen} />
    </div>
  );
}
