import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AccountBanner } from './AccountBanner';
import { TokenExpiryBanner } from './TokenExpiry';
import { BarProvider } from '../context/BarContext';
import { useFilePage } from '../context/FilePageContext';
import { ErrorBoundary } from './ErrorBoundary';
import { FilePage } from './FilePage';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Spinner } from './ui';
import { UnsentNote } from './UnsentNote';
import { Welcome } from './Welcome';
import { usePhone } from '../hooks/usePhone';
import { useRecordScreen } from '../hooks/useRecordVisit';
import { useScrollMemory } from '../hooks/useScrollMemory';

/**
 * App shell: header on top, sidebar (dashboard / courses / settings) on the left,
 * routed page on the right. THIS is the only place page padding lives — pages must
 * not add their own outer padding, so spacing is identical everywhere.
 */
export function Layout({ owner = null }: { owner?: string | null }) {
  return (
    <BarProvider>
      <Frame owner={owner} />
    </BarProvider>
  );
}

function Frame({ owner }: { owner: string | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [touring, setTouring] = useState(false); // the tour shows the menu, and has the focus and Escape itself
  const menuButton = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useRecordScreen(); // the main screens go in Courseline's history (Settings → Account)

  const main = useRef<HTMLElement>(null);
  const phone = usePhone();
  useScrollMemory(main);

  const fileOpen = !!useFilePage(); // a file open as a screen, over this one (phones)

  useEffect(() => {
    if (main.current) main.current.inert = fileOpen;
  }, [fileOpen]);

  // Messages fills the whole area like a chat app (its own panes scroll), so it gets no page padding; on a phone, the
  // calendar too.
  const fullBleed = pathname === '/messages' || pathname.startsWith('/messages/') || (phone && pathname === '/calendar');

  // Close the mobile drawer after navigating.
  useEffect(() => setMenuOpen(false), [pathname]);
  // A wider window has the sidebar instead; narrow again, the drawer does not come back by itself.
  useEffect(() => {
    if (!phone) setMenuOpen(false);
  }, [phone]);

  return (
    <div className="app-shell flex flex-col">
      <Header menuOpen={menuOpen} menuButton={menuButton} onMenu={() => setMenuOpen((o) => !o)} />
      <div className="relative flex flex-1 overflow-hidden">
        <Sidebar open={menuOpen} touring={touring} menuButton={menuButton} onClose={() => setMenuOpen(false)} />
        {/* Behind the open drawer: Tab does not reach it. */}
        <div {...(phone && menuOpen && { inert: '' })} className="relative flex min-w-0 flex-1">
          <main ref={main} className={`min-w-0 flex-1 ${fullBleed ? 'flex flex-col overflow-hidden' : 'relative isolate overflow-x-hidden overflow-y-auto p-4 pb-[calc(1rem+var(--safe-bottom))] md:p-6'}`}>
            {/* School-wide announcements (calendar-dashboard); on padded screens the padding already spaces them. */}
            {/* Gone on a phone while there is no banner: its margins would push down a course's tabs, which start right under the bar. */}
            <div className={fullBleed ? '' : '-mx-4 -mt-4 mb-4 max-md:empty:hidden md:-mx-6 md:-mt-6'}>
              <UnsentNote owner={owner} />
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
          <FilePage />
        </div>
      </div>
      <Welcome onMenu={setTouring} menuButton={menuButton} />
    </div>
  );
}
