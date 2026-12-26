import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCommunities, useCommunityNews, useCourseColors, useCourses, useMyGroups, useUnreadCount, useVisibleCourses } from '../hooks/useCanvasData';
import { splitGroups } from '../lib/groups';
import { usePhone } from '../hooks/usePhone';
import { useEscape } from '../hooks/useEscape';
import { entryShown, useSidebarChoices } from '../lib/sidebarEntries';
import type { Course } from '../api/types';
import { newCount, useHiddenCommunities } from '../lib/communities';
import { useIsNewPost } from '../hooks/useReadState';
import { API_ONLY } from '../edition';
import { ExtensionStatus } from './ExtensionStatus';
import { CourseIcon, navIcons, UiIcon } from './icons';
import { LogoutButton } from './LogoutButton';
import { MiniRing } from './GradeCard';
import { getGrade } from '../lib/format';
import { courseLetter, lettersOnly } from '../lib/letterGrades';
import { Spinner, linkClass } from './ui';
import { t, tn } from '../i18n';

// Layout: Dashboard (+ cross-course views) at the top, your courses in the middle,
// Settings pinned to the bottom. Fixed column on desktop, slide-over drawer on mobile.

const itemColors = (active: boolean) =>
  active
    ? 'bg-accent-50 text-accent-700 dark:bg-accent-950 dark:text-accent-300'
    : 'text-label hover:bg-fill';
// The icon takes the label's color (only course rows have colored icons, their own).
const item = (active: boolean) => `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${itemColors(active)}`;

/** Small count pill on a sidebar row. */
function CountBadge({ n, label }: { n: number; label: string }) {
  return (
    <span className="ml-auto min-w-5 rounded-full bg-accent-600 px-1.5 text-center text-[11px] font-semibold leading-5 text-white">
      <span aria-hidden>{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** New posts across the communities the student has not hidden. */
function useCommunityNewCount(): number {
  const { data: communities } = useCommunities();
  const ids = useMemo(() => (communities ?? []).map((c) => c.id), [communities]);
  const { data: news } = useCommunityNews(ids);
  const { hidden } = useHiddenCommunities();
  const isNewPost = useIsNewPost();
  return (news ?? []).reduce((sum, n) => sum + (hidden.has(n.courseId) ? 0 : newCount(n.posts, (p) => isNewPost(n.courseId, p))), 0);
}

/**
 * A course in the list: its icon and name lead to the course; the grade ring on the right (Canvas's current grade from
 * the course list, so no extra request; none yet, no ring), in the course's color, leads to its Grades screen. Two
 * links side by side (a link cannot hold another), sharing the row's background.
 */
function CourseRow({ course: c, active }: { course: Course; active: boolean }) {
  const colorOf = useCourseColors();
  const score = getGrade(c).score;
  // Grades area: a letters-only course shows its letter in the ring, no figure.
  const letter = lettersOnly(c) ? courseLetter(c) : undefined;
  return (
    <div className={`flex items-center rounded-md text-sm font-medium ${itemColors(active)}`}>
      <Link to={`/courses/${c.id}`} title={c.name} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 pr-1">
        <CourseIcon courseId={c.id} />
        <span className="truncate">{c.name}</span>
      </Link>
      {(letter === undefined ? score != null : !!letter) && (
        <Link
          to={`/courses/${c.id}/grades`}
          aria-label={t('Grades for {name}', { name: c.name ?? '' })}
          className="mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-md hover:bg-fill-strong"
        >
          <MiniRing score={score} letter={letter} color={colorOf(c.id)} />
        </Link>
      )}
    </div>
  );
}

/**
 * The drawer with a keyboard or a screen reader. Closed on a phone it is only out of sight, so it is inert too. Opened, it
 * takes the focus, and Escape closes it. Closed again, the focus goes to the menu button, unless it is somewhere else by
 * then. From `md` up it is the sidebar, always there, and nothing of this applies.
 */
function useDrawer(open: boolean, touring: boolean, onClose: () => void, menuButton: RefObject<HTMLButtonElement | null>) {
  const ref = useRef<HTMLElement>(null);
  const phone = usePhone();
  const drawer = phone && open;
  const closed = phone && !open && !touring;
  useEscape(onClose, drawer);
  useEffect(() => {
    const el = ref.current!;
    if (!drawer) return;
    el.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      // Not when the window has become wider: the sidebar stays, and what has the focus in it.
      if (el.hasAttribute('inert') && (!now || now === document.body || el.contains(now))) menuButton.current?.focus({ preventScroll: true });
    };
  }, [drawer, menuButton]);
  return { ref, ...(phone && { tabIndex: -1 }), ...(closed && { inert: '' }) };
}

/** Is the student in a current group? Asked only when Groups may show (token mode, switched on). */
function useInAGroup(ask: boolean): boolean {
  const { data: groups } = useMyGroups(ask);
  const { data: courses } = useCourses();
  return useMemo(() => ask && splitGroups(groups ?? [], new Set((courses ?? []).map((c) => c.id))).current.length > 0, [ask, groups, courses]);
}

/** `touring`: the tour has it open on a phone, and looks after the focus and Escape itself. */
export function Sidebar({ open, touring, onClose, menuButton }: { open: boolean; touring: boolean; onClose: () => void; menuButton: RefObject<HTMLButtonElement | null> }) {
  const drawer = useDrawer(open, touring, onClose, menuButton);
  const phone = usePhone();
  const shown = open || touring;
  const { data: courses, error } = useVisibleCourses();
  const { data: unread, refetch: refetchUnread } = useUnreadCount();
  // The unread count stays current while the app is open (and reloads at once after reading, see MessagesPage). Not
  // while the tab is in the background: it catches up when the student comes back to it.
  useEffect(() => {
    const timer = setInterval(() => document.hidden || refetchUnread(), 60_000);
    const onVisible = () => document.hidden || refetchUnread();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refetchUnread]);
  const communityNew = useCommunityNewCount();
  const { pathname } = useLocation();
  const currentCourseId = pathname.match(/^\/courses\/(\d+)/)?.[1];
  const { source } = useAuth(); // courses-groups: groups and personal files need a token
  const choices = useSidebarChoices();
  const groupsShown = useInAGroup(entryShown('groups', choices, source === 'token'));

  return (
    <>
      {/* Mobile backdrop */}
      {shown && <div className="absolute inset-0 z-20 bg-black/40 md:hidden" onClick={onClose} aria-hidden />}
      <aside
        {...drawer}
        className={`absolute outline-none inset-y-0 left-0 z-30 flex w-60 shrink-0 flex-col border-r border-edge bg-surface pl-[env(safe-area-inset-left)] transition-transform max-md:w-72 md:static md:translate-x-0 ${
          shown ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* On a phone the bar has the page's title, so the app's name is here. */}
        <p className="shrink-0 px-6 pt-3 text-lg font-bold md:hidden">Courseline</p>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <NavLink to="/" end data-tour="dashboard" className={({ isActive }) => item(isActive)}>
            {navIcons.dashboard}
            <span className="truncate">{t('Dashboard')}</span>
          </NavLink>
          {choices.assignments && (
            <NavLink to="/assignments" data-tour="assignments" className={({ isActive }) => item(isActive)}>
              {navIcons.assignments}
              <span className="truncate">{t('All assignments')}</span>
            </NavLink>
          )}
          {choices.calendar && (
            <NavLink to="/calendar" data-tour="calendar" className={({ isActive }) => item(isActive)}>
              {navIcons.calendar}
              <span className="truncate">{t('Calendar')}</span>
            </NavLink>
          )}
          <NavLink to="/messages" data-tour="messages" className={({ isActive }) => item(isActive)}>
            {navIcons.messages}
            <span className="truncate">{t('Messages')}</span>
            {!!unread && <CountBadge n={unread} label={t('{n} unread', { n: unread })} />}
          </NavLink>
          {choices.communities && (
            <NavLink to="/communities" className={({ isActive }) => item(isActive)}>
              {navIcons.communities}
              <span className="truncate">{t('Communities')}</span>
              {!!communityNew && <CountBadge n={communityNew} label={tn(communityNew, '{n} new post', '{n} new posts')} />}
            </NavLink>
          )}
          {/* courses-groups */}
          {groupsShown && (
            <NavLink to="/groups" className={({ isActive }) => item(isActive)}>
              {navIcons.groups}
              <span className="truncate">{t('Groups')}</span>
            </NavLink>
          )}
          {entryShown('myFiles', choices, source === 'token') && (
            <NavLink to="/files" className={({ isActive }) => item(isActive)}>
              {navIcons.myFiles}
              <span className="truncate">{t('My files')}</span>
            </NavLink>
          )}

          <div data-tour="courses" className="space-y-1">
            <h3 className="px-3 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-muted">{t('Courses')}</h3>
            {error ? (
              <p className="px-3 text-xs text-red-600 dark:text-red-400">{t('Couldn’t load courses.')}</p>
            ) : !courses ? (
              <Spinner label="" />
            ) : courses.length === 0 ? (
              <p className="px-3 text-xs text-muted">
                {t('None selected.')} <Link to="/settings?tab=courses" className={linkClass}>{t('Choose your courses')}</Link>
              </p>
            ) : (
              courses.map((c) => (
                <CourseRow key={c.id} course={c} active={currentCourseId === String(c.id)} />
              ))
            )}
          </div>

          {/* Extension mode only: how current the captured data is (collapsed to a status dot). */}
          {!API_ONLY && <ExtensionStatus />}
        </nav>

        <div className="border-t border-edge p-3 pb-[calc(0.75rem+var(--safe-bottom))]">
          <NavLink to="/settings" data-tour="settings" className={({ isActive }) => item(isActive)}>
            {navIcons.settings}
            <span className="truncate">{t('Settings')}</span>
          </NavLink>
          {/* On a wider screen it is in the top bar. */}
          {phone && (
            <LogoutButton className={`mt-1 w-full ${item(false)}`}>
              <UiIcon name="logOut" className="h-4 w-4 shrink-0" />
              <span className="truncate">{t('Log out')}</span>
            </LogoutButton>
          )}
        </div>
      </aside>
    </>
  );
}
