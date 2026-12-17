import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { t } from '../i18n';
import { useAuth } from '../context/AuthContext';
import { draftOwner } from '../lib/editorHtml';
import { recordVisit } from '../lib/visits';

/**
 * Adds the page shown to Courseline's own history (lib/visits.ts) once its title is known; again when the address or
 * title changes. Item pages call it (an assignment, an announcement or discussion, a group), and so do the main
 * screens (useRecordScreen) and each course tab (CourseLayout), which Canvas's own record lists too.
 */
export function useRecordVisit(title: string | null | undefined, context?: string | null): void {
  const { pathname } = useLocation();
  const { baseUrl, user } = useAuth();
  const owner = user ? draftOwner(baseUrl, user.id) : null;
  useEffect(() => {
    if (owner && title) recordVisit(owner, { path: pathname, title, ...(context ? { context } : {}) });
  }, [owner, pathname, title, context]);
}

/** The main screens, by address, as they are named in the history (Settings is left out, as Canvas leaves its own out). */
export function screenTitle(pathname: string): string | null {
  const titles: Record<string, () => string> = {
    '/': () => t('Dashboard'),
    '/courses': () => t('Courses'),
    '/assignments': () => t('All assignments'),
    '/calendar': () => t('Calendar'),
    '/messages': () => t('Messages'),
    '/communities': () => t('Communities'),
    '/groups': () => t('Groups'),
    '/files': () => t('My files'),
  };
  return titles[pathname.replace(/\/+$/, '') || '/']?.() ?? null;
}

/** A course tab's name in the history, when `pathname` is the tab itself (not an item inside it); null otherwise. */
export function courseTabTitle(pathname: string, courseId: number): string | null {
  const rest = pathname.replace(/\/+$/, '').slice(`/courses/${courseId}`.length);
  const tabs: Record<string, () => string> = {
    '': () => t('Pages'),
    '/assignments': () => t('Assignments'),
    '/announcements': () => t('Announcements'),
    '/discussions': () => t('Discussions'),
    '/people': () => t('People'),
    '/files': () => t('Files'),
    '/syllabus': () => t('Syllabus'),
    '/grades': () => t('Grades'),
    '/tools': () => t('Tools'),
  };
  return tabs[rest]?.() ?? null;
}

/** Records the main screen shown (Layout), as Canvas records its own. */
export function useRecordScreen(): void {
  useRecordVisit(screenTitle(useLocation().pathname));
}
