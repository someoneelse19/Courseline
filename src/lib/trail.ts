import { t } from '../i18n';

// The screens visited in this tab, in the browser's own order, so a back link can say where Back goes. The browser
// keeps that history too, but does not let a page read it. Kept in sessionStorage: a reload keeps the trail, another
// tab has its own. The home-screen app has no tabs, and iOS empties its sessionStorage when it closes the app, so there
// the trail is kept in localStorage as well.

/** One entry of the browser's history: React Router's key for it, and its address. */
export interface Step {
  key: string;
  path: string;
}
export interface Trail {
  steps: Step[];
  at: number;
}

const KEY = 'courseline.trail';
const MAX = 50;
/** How long after it was closed the home-screen app still goes back to the screens from before, in ms. */
const FRESH = 24 * 60 * 60 * 1000;

const homeScreen = () =>
  (navigator as { standalone?: boolean }).standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);

/**
 * The trail after a navigation. PUSH drops what was ahead and adds the new entry, REPLACE swaps the current one, and
 * POP (back, forward, a reload) moves to an entry already there. One that is not known starts a new trail, unless it is
 * the same address: a link to a part of the page ("#references"), which the browser follows by itself.
 */
export function advance(trail: Trail, step: Step, type: 'PUSH' | 'REPLACE' | 'POP'): Trail {
  const now = trail.steps[trail.at];
  if (now?.key === step.key && now.path === step.path) return trail;
  if (type === 'PUSH') {
    const steps = [...trail.steps.slice(0, trail.at + 1), step].slice(-MAX);
    return { steps, at: steps.length - 1 };
  }
  if (type === 'REPLACE' && now) return { ...trail, steps: trail.steps.map((s, i) => (i === trail.at ? step : s)) };
  const at = trail.steps.findIndex((s) => s.key === step.key && s.path === step.path);
  if (at >= 0) return { ...trail, at };
  return now?.path === step.path ? advance(trail, step, 'PUSH') : { steps: [step], at: 0 };
}

/**
 * The trail as the app starts at `step`. When the entry has lost its key (the app was closed, not reloaded) but is at
 * the address the trail ended at, the student is where they were.
 */
export function resume(trail: Trail, step: Step): Trail {
  const known = trail.steps.some((s) => s.key === step.key && s.path === step.path);
  return advance(trail, step, !known && trail.steps[trail.at]?.path === step.path ? 'REPLACE' : 'POP');
}

const read = (text: string | null): (Trail & { saved?: number }) | null => {
  const t = JSON.parse(text ?? 'null') as (Trail & { saved?: number }) | null;
  return t && Number.isInteger(t.at) && Array.isArray(t.steps) && t.steps.every((s) => typeof s?.key === 'string' && typeof s.path === 'string') ? t : null;
};

export function loadTrail(): Trail {
  try {
    const here = read(sessionStorage.getItem(KEY));
    if (here) return here;
    const before = homeScreen() ? read(localStorage.getItem(KEY)) : null;
    if (before && Date.now() - (before.saved ?? 0) < FRESH) return { steps: before.steps, at: before.at };
  } catch {
    /* ignore: start again */
  }
  return { steps: [], at: -1 };
}

export function saveTrail(trail: Trail): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(trail));
    if (homeScreen()) localStorage.setItem(KEY, JSON.stringify({ ...trail, saved: Date.now() }));
  } catch {
    /* ignore: it still works until a reload */
  }
}

/** Signing out: the next student at this computer must not be sent back to this one's screens. */
export function forgetTrail(): void {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** A short name for the screen at `path`, for a back link on the screen at `from`. "Back" when there is no plain one. */
export function placeName(path: string, from: string): string {
  const parts = path.split(/[?#]/)[0].split('/').filter(Boolean);
  const [area, id, tab, item] = parts;
  if (!area) return t('Dashboard');
  if (area === 'courses' && id) {
    if (from.split('/')[2] !== id || !from.startsWith('/courses/')) return t('Back'); // another course's: its tab alone would mislead
    if (!tab) return t('Pages');
    if (item) return { assignments: t('Assignment'), announcements: t('Announcement'), discussions: t('Discussion'), quizzes: t('Quiz') }[tab] ?? t('Back');
    return (
      {
        assignments: t('Assignments'),
        announcements: t('Announcements'),
        discussions: t('Discussions'),
        people: t('People'),
        files: t('Files'),
        syllabus: t('Syllabus'),
        grades: t('Grades'),
        tools: t('Tools'),
      }[tab] ?? t('Back')
    );
  }
  if (area === 'messages') return t('Messages');
  if (id) return t('Back');
  return (
    {
      courses: t('Courses'),
      assignments: t('All assignments'),
      calendar: t('Calendar'),
      communities: t('Communities'),
      groups: t('Groups'),
      files: t('My files'),
      settings: t('Settings'),
    }[area] ?? t('Back')
  );
}
