// How old the captured data is, and what failed to come in.
import type { CapturedRecord, Snapshot } from '../bridge';
import { asArray } from './objects';
import { datasetOf, folderListings, newestRecord } from './dataset';
import { type CourseSection, hiddenSections } from './sections';
import { workingCourses } from './courses';

export type FreshnessKey = 'assignments' | 'grades' | 'units' | 'pages' | 'files' | 'announcements' | 'upcoming' | 'course';

export interface Freshness {
  key: FreshnessKey;
  /** When this kind of data was last captured (ms), or null if it never has been. */
  updatedAt: number | null;
  /** Older than a day. */
  stale: boolean;
  /** A type every course should have; shown as "not synced yet" when missing. The rest only appear once captured. */
  core: boolean;
  /** The school hides this in Canvas for the course (one course only): nothing to sync, so it is shown as hidden. */
  hidden?: boolean;
}

// The captured kinds behind each thing a student recognises. `account` types are not about one course.
// `section`: the Canvas course tab it comes from, so a tab the school hides reads "hidden in Canvas", not "not synced".
const FRESHNESS_TYPES: { key: FreshnessKey; kinds: string[]; core: boolean; account?: boolean; section?: CourseSection }[] = [
  { key: 'assignments', kinds: ['assignments', 'assignment', 'assignmentGroups', 'gradesPage', 'assignmentPage'], core: true, section: 'assignments' },
  { key: 'grades', kinds: ['courseSubmissions', 'submission', 'gradesPage'], core: true },
  { key: 'units', kinds: ['modules', 'moduleItems', 'modulesPage'], core: true, section: 'modules' },
  { key: 'pages', kinds: ['pages', 'page', 'frontPage'], core: true, section: 'pages' },
  { key: 'files', kinds: ['files'], core: false, section: 'files' },
  { key: 'announcements', kinds: ['announcements', 'discussions', 'listPage'], core: false },
  { key: 'upcoming', kinds: ['plannerItems', 'upcoming', 'todo', 'missingSubmissions', 'calendarEvents'], core: false, account: true },
  { key: 'course', kinds: ['course', 'userCourses', 'dashboardCards', 'GetUserCourses', 'tabs', 'enrollments', 'colors', 'courseNav', 'syllabus'], core: false },
];

const STALE_AFTER_MS = 24 * 3600e3;

/**
 * When each kind of data was last captured, for one course or (courseId null) across the working courses.
 * Each entry is the newest response of any kind in the group, so "grades 3 minutes ago" means a grades-bearing
 * response arrived 3 minutes ago, not that every part of it is that fresh.
 */
export function freshnessByType(snapshot: Snapshot, courseId: number | null, now: number = Date.now()): Freshness[] {
  const working = new Set(workingCourses(snapshot).map((c) => c.id));
  const inScope = (r: CapturedRecord) => (courseId !== null ? r.courseId === courseId : r.courseId === null || working.has(r.courseId));
  const hiddenHere = courseId !== null ? hiddenSections(snapshot, courseId) : new Set<CourseSection>();
  const ds = datasetOf(snapshot);
  const out: Freshness[] = [];
  for (const type of FRESHNESS_TYPES) {
    if (courseId !== null && type.account) continue;
    let updatedAt = newestRecord(type.kinds.flatMap((kind) => ds.of(kind).filter(inScope)))?.capturedAt ?? null;
    // Folder listings carry no course in their address; they count for the courses their files belong to.
    if (type.key === 'files') {
      const listed = folderListings(snapshot.records).filter((r) =>
        asArray(r.body).some((f) => {
          const id = Number(/^course_(\d+)$/.exec(String(f.context_asset_string ?? ''))?.[1]);
          return courseId !== null ? id === courseId : working.has(id);
        }),
      );
      updatedAt = Math.max(updatedAt ?? 0, newestRecord(listed)?.capturedAt ?? 0) || null;
    }
    const hidden = updatedAt === null && !!type.section && hiddenHere.has(type.section);
    if (!type.core && updatedAt === null && !hidden) continue;
    out.push({ key: type.key, updatedAt, stale: updatedAt !== null && now - updatedAt > STALE_AFTER_MS, core: type.core, ...(hidden ? { hidden } : {}) });
  }
  return out;
}

/** Data kinds whose latest response from Canvas had a shape we did not expect (so the data may be stale). */
export function failingKinds(snapshot: Snapshot): string[] {
  return Object.entries(snapshot.health)
    .filter(([, h]) => h.badShape > 0 && (h.lastBadAt ?? 0) >= (h.lastOkAt ?? 0))
    .map(([kind]) => kind)
    .sort();
}
