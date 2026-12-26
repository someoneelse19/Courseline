import type { Course } from '../api/types';
import { getLocale, t } from '../i18n';
import { currentHourCycle, withClock } from './systemClock';

// Formatters follow the app language (not just the browser's) and the computer's 12/24-hour clock, cached per pair (both can change in Settings).
const formatters = new Map<string, Intl.DateTimeFormat>();
function dateFmt(): Intl.DateTimeFormat {
  const locale = getLocale();
  const key = `${locale} ${currentHourCycle()}`;
  let fmt = formatters.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, withClock({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }));
    formatters.set(key, fmt);
  }
  return fmt;
}

export function formatDue(iso: string | null | undefined): string {
  return iso ? dateFmt().format(new Date(iso)) : t('No due date');
}

/** The time without AM or PM ("11:00" for "11:00 a. m."), for the calendar's red label of the time now, which has no room for it. */
export const formatClock = (at: Date): string =>
  new Intl.DateTimeFormat(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' }))
    .formatToParts(at)
    .map((p) => (p.type === 'dayPeriod' ? '' : p.value))
    .join('')
    .trim();

/** A time today ("14:30"); on another day, the day too. */
export function formatEnd(iso: string): string {
  const at = new Date(iso);
  return at.toDateString() === new Date().toDateString() ? at.toLocaleTimeString(getLocale(), withClock({ hour: 'numeric', minute: '2-digit' })) : formatDue(iso);
}

/**
 * A number to show the student, with the decimal mark of the app's language ("85,0" in Spanish and Portuguese), and
 * `digits` decimals, or as many as it has. Only for the screen: what is sent, kept or read back has a point.
 */
export function formatNumber(n: number, digits?: number): string {
  const text = digits === undefined ? String(n) : n.toFixed(digits);
  return getLocale() === 'en' ? text : text.replace('.', ',');
}

/** "85.0%"; "—" for none. */
export const formatPercent = (n: number | null | undefined, digits = 1): string => (n == null ? '—' : `${formatNumber(n, digits)}%`);

/** How far apart two scores are, with its sign: "+4.2", "−0.5". */
export const formatDifference = (n: number): string => `${n >= 0 ? '+' : '−'}${formatNumber(Math.abs(n), 1)}`;

/** A grade as Canvas writes it: a letter as it is, a number or percentage ("85.5%") as formatNumber does. */
export const formatGradeText = (grade: string): string => (/^-?\d+\.\d+%?$/.test(grade.trim()) ? grade.trim().replace(/[\d.]+/, (n) => (getLocale() === 'en' ? n : n.replace('.', ','))) : grade);

/**
 * Points as a person writes them: at most two decimals, none when whole. Canvas sends sums like 7.1999999999999975
 * (New Quizzes adds up fractional question scores in floating point).
 */
export function formatPoints(n: number): string {
  return formatNumber(Math.round(n * 100) / 100);
}

export function isPast(iso: string | null | undefined): boolean {
  return !!iso && new Date(iso).getTime() < Date.now();
}

export interface Grade {
  score: number | null; // percent
  letter: string | null;
}

/**
 * The user's grade for a course, from the student enrollment.
 * QUIRK: both fields are null when the instructor hides totals or nothing is
 * graded yet — render "—", don't treat it as 0%.
 */
export function getGrade(course: Course): Grade {
  const e = course.enrollments?.find((x) => x.type === 'student');
  // Grades area: a total the teacher hides is never shown, whatever a cached or captured record still carries.
  if (totalHidden(course)) return { score: null, letter: null };
  // Grades area: with grading periods whose all-periods total students may not see, the current period's grade.
  if (e?.has_grading_periods && e.totals_for_all_grading_periods_option === false)
    return { score: e.current_period_computed_current_score ?? null, letter: e.current_period_computed_current_grade ?? null };
  return { score: e?.computed_current_score ?? null, letter: e?.computed_current_grade ?? null };
}

/** Grades area: the teacher hides the course total from students ("Hide totals in student grades summary"). */
export function totalHidden(course: Course): boolean {
  return !!course.hide_final_grades;
}

export function formatGrade(g: Grade): string {
  if (g.score === null) return '—';
  return g.letter ? `${formatPercent(g.score)} (${g.letter})` : formatPercent(g.score);
}

/** "course_123" → 123 (used with upcoming_events' context_code). */
export function courseIdFromContext(code: string | undefined): number | null {
  const m = code?.match(/^course_(\d+)$/);
  return m ? Number(m[1]) : null;
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${formatNumber(bytes / 1024 / 1024, 1)} MB`;
}

const isThisYear = (iso: string) => new Date(iso).getFullYear() === new Date().getFullYear();

/** "Oct 5", with the year when it is not this one (`year`: always, where it matters, as for an access token). */
export function formatDay(iso: string | null | undefined, year?: boolean): string {
  return iso ? new Date(iso).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', ...(year || !isThisYear(iso) ? { year: 'numeric' } : {}) }) : '';
}

/** "Sep 20 – Oct 13", or the one day. The year on both when either is not in this one. */
export function formatDays(from: string, to: string | null | undefined): string {
  const year = !isThisYear(from) || (!!to && !isThisYear(to));
  const [first, last] = [formatDay(from, year), formatDay(to, year)];
  return !last || first === last ? first : `${first} – ${last}`;
}

/** "5 minutes ago", "yesterday": relative time in the app's language. */
export function formatAgo(thenMs: number, nowMs: number = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' });
  const seconds = Math.round((thenMs - nowMs) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  return rtf.format(Math.round(seconds / 86400), 'day');
}

/** The same, short enough for a narrow column: "now", "9 min", "3 hr", "2 days" (in the app's language). */
export function formatAgoShort(thenMs: number, nowMs: number = Date.now()): string {
  const abs = Math.abs(Math.round((nowMs - thenMs) / 1000));
  const unit = (value: number, u: 'minute' | 'hour' | 'day') => new Intl.NumberFormat(getLocale(), { style: 'unit', unit: u, unitDisplay: 'short' }).format(value);
  if (abs < 45) return new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' }).format(0, 'second');
  if (abs < 3600) return unit(Math.round(abs / 60), 'minute');
  if (abs < 86400) return unit(Math.round(abs / 3600), 'hour');
  return unit(Math.round(abs / 86400), 'day');
}
