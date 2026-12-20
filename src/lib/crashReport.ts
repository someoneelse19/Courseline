import { getLanguage } from '../i18n';

// A crash report: what the student can send from the crash screen (components/SendCrashReport.tsx), after seeing it.
// Nothing is ever sent by itself. It says what broke and where in the app, never who, which school or which course:
// numbers in the address are taken out, and so is anything that looks like a token or an email address.
// reports/worker.js receives it and keeps the same fields (keep the two in step).

export interface CrashReport {
  version: string; // the commit the build was made from
  screen: string; // the path, its numbers taken out
  message: string;
  stack: string;
  browser: string;
  language: string;
}

/** Where reports go (the courseline.app build), or undefined: then the student can only copy them. */
export const REPORTS_URL: string | undefined = import.meta.env.VITE_REPORTS_URL || undefined;

/** Takes out what could tell who it was: Canvas tokens, email addresses, the queries of addresses, long numbers. */
export function scrub(text: string): string {
  return text
    .replace(/\b\d+~[A-Za-z0-9]{8,}/g, '[token]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/(https?:\/\/[^\s?#)]+)[?#][^\s):]*/g, '$1')
    .replace(/\d{5,}/g, '#');
}

/** "/courses/123/pages/week-one" → "/courses/#/…": the screen, without which course or page it was. */
export function screenOf(pathname: string): string {
  // A slug can be the title of a page: only plain words of the app's own addresses stay.
  const own = /^(announcements|assignments|calendar|communities|conversations|courses|discussion_topics|discussions|files|grades|groups|items|messages|modules|new|pages|peer-reviews|people|privacy|quizzes|settings|submission|syllabus|take|tools)$/;
  return pathname.split('/').map((part) => (part === '' || own.test(part) ? part : '#')).join('/');
}

export function crashReport(error: unknown, pathname = window.location.pathname): CrashReport {
  const e = error instanceof Error ? error : new Error(String(error));
  return {
    version: (import.meta.env.VITE_COMMIT ?? '').slice(0, 7) || 'dev',
    screen: screenOf(pathname),
    message: scrub(`${e.name}: ${e.message}`).slice(0, 500),
    stack: scrub(e.stack ?? '').slice(0, 4000),
    browser: navigator.userAgent.slice(0, 300),
    language: getLanguage(),
  };
}

/** The report as the student reads it, and as it is copied. */
export const reportText = (r: CrashReport) => [`Version: ${r.version}`, `Screen: ${r.screen}`, `Language: ${r.language}`, `Browser: ${r.browser}`, r.message, r.stack].join('\n');

/** Sends it; rejects when it did not arrive. */
export async function sendCrashReport(report: CrashReport, url = REPORTS_URL): Promise<void> {
  if (!url) throw new Error('no address for reports');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!res.ok) throw new Error(`reports answered ${res.status}`);
}
