// Courses: the profile, active, past and future courses, favorites, invitations, the course menu and its tabs
// (syllabus, outcomes, conferences, collaborations), student groups, and, where the school has them on, the course
// catalogue and ePub copies of a course.

import { CanvasApiError, type CanvasClient } from '../client';
import type { CourseTab, Course, CourseFile, DiscussionTopic, Page, UserProfile, Collaboration, Conference, OutcomeResult, CourseState, Group, GroupMember, GroupMembership, NewGroupInput, OtherCourse, CatalogueCourse, EpubCourse, EpubExport, OutcomeAttempt } from '../types';
import { orHidden } from './shared';

/**
 * Grades area: asked for with every course. current_grading_period_scores adds the current grading period's score and
 * whether students may see the all-periods total; restrict_quantitative_data says whether students see letters only.
 */
const GRADE_INCLUDES = ['current_grading_period_scores', 'restrict_quantitative_data'];

interface OutcomeResultsAnswer {
  outcome_results?: { id: number | string; score?: number | null; possible?: number | null; submitted_or_assessed_at?: string | null; links?: { alignment?: string } }[];
  linked?: { alignments?: { id: string; name?: string; html_url?: string | null }[] };
}

/** The student's past results on an outcome, newest first (undated last), each with what it was assessed on. */
export function toOutcomeHistory({ outcome_results = [], linked }: OutcomeResultsAnswer): OutcomeAttempt[] {
  const alignments = new Map((linked?.alignments ?? []).map((a) => [a.id, a]));
  return outcome_results
    .map((r) => {
      const on = r.links?.alignment ? alignments.get(r.links.alignment) : undefined;
      return { id: String(r.id), score: r.score ?? null, possible: r.possible ?? undefined, assessedAt: r.submitted_or_assessed_at ?? undefined, on: on?.name, url: on?.html_url ?? undefined };
    })
    .sort((a, b) => (b.assessedAt ?? '').localeCompare(a.assessedAt ?? ''));
}

/** Catalogue courses asked for at once; a search finds the rest. */
export const CATALOGUE_PAGE = 30;

/**
 * QUIRK: the catalogue is not one of Canvas's API objects but the course record as it is stored, which may come
 * wrapped (`{ course: {…} }`, Canvas's older JSON). Only what the catalogue shows is kept.
 */
export function toCatalogueCourse(raw: unknown): CatalogueCourse | null {
  const c = (raw && typeof raw === 'object' && 'course' in raw ? (raw as { course: unknown }).course : raw) as Partial<CatalogueCourse> | null;
  if (!c || typeof c !== 'object' || typeof c.id !== 'number' || typeof c.name !== 'string') return null;
  const { id, name, course_code, public_description, is_public, open_enrollment, self_enrollment, self_enrollment_code, start_at, conclude_at } = c;
  return { id, name, course_code, public_description, is_public, open_enrollment, self_enrollment, self_enrollment_code, start_at, conclude_at };
}

/** QUIRK: Canvas answers about an ePub copy either with the copy or with its course (`{ id, name, epub_export }`). */
export function toEpubExport(raw: EpubExport | EpubCourse): EpubExport | null {
  if ('epub_export' in raw) return raw.epub_export ?? null;
  return 'workflow_state' in raw ? raw : null;
}

// --- Course tabs (outcomes and the rest) ---

/** Canvas will not show this to the student (a hidden tab, a feature off, a permission the student lacks). */
const refusedTab = (err: unknown) => err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind);

interface CanvasOutcome {
  id: number | string;
  title?: string;
  display_name?: string | null;
  points_possible?: number | null;
  mastery_points?: number | null;
  ratings?: { description?: string; points?: number }[];
}
interface OutcomeRollups {
  rollups?: { scores?: { score: number | null; links?: { outcome?: number | string } }[] }[];
  linked?: { outcomes?: CanvasOutcome[] };
}

/** One row per outcome of the course (assessed or not), in Canvas's order, with the student's score and mastery. */
export function toOutcomeResults({ rollups = [], linked }: OutcomeRollups): OutcomeResult[] {
  const scores = new Map<string, number | null>();
  for (const s of rollups[0]?.scores ?? []) if (s.links?.outcome !== undefined) scores.set(String(s.links.outcome), s.score);
  return (linked?.outcomes ?? []).map((o) => {
    const score = scores.get(String(o.id)) ?? null;
    const mastery = o.mastery_points ?? undefined;
    const reached = score === null ? undefined : [...(o.ratings ?? [])].sort((a, b) => (b.points ?? 0) - (a.points ?? 0)).find((r) => (r.points ?? 0) <= score);
    return {
      id: Number(o.id),
      title: o.display_name || o.title || '',
      score,
      points_possible: o.points_possible ?? undefined,
      mastery_points: mastery,
      mastered: score === null || mastery === undefined ? null : score >= mastery,
      rating: reached?.description || undefined,
    };
  });
}
// --- end course tabs ---

export function coursesApi(client: CanvasClient) {
  return {
    /** Also doubles as the "is this token valid?" check at login. */
    getProfile: () => client.get<UserProfile>('/users/self/profile'),

    /**
     * Active courses the user is enrolled in, with current grades.
     *
     * - enrollment_state=active hides concluded/invited courses.
     * - include[]=total_scores puts computed_current_score/grade on each enrollment,
     *   so we get ALL grades in this single request instead of one call per course.
     * - include[]=term gives us the term name for grouping later.
     */
    getCourses: async (): Promise<Course[]> => {
      const courses = await client.getAll<Course>('/courses', {
        enrollment_state: 'active',
        include: ['total_scores', 'term', ...GRADE_INCLUDES],
      });
      // QUIRK: date-restricted courses are returned as stubs with no `name`.
      return courses.filter((c) => c.name && !c.access_restricted_by_date);
    },

    getCourse: (courseId: number) =>
      client.get<Course>(`/courses/${courseId}`, { include: ['total_scores', 'term', ...GRADE_INCLUDES] }),

    /** A course with its syllabus (HTML). Kept apart from getCourse because the body can be large. */
    getCourseSyllabus: (courseId: number) => client.get<Course>(`/courses/${courseId}`, { include: ['syllabus_body', 'term'] }),

    /** The course's Canvas menu as the student sees it: what the school hides is left out, external tools included. */
    getCourseTabs: async (courseId: number): Promise<CourseTab[]> =>
      (await client.getAll<CourseTab>(`/courses/${courseId}/tabs`)).filter((tab) => !tab.hidden).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),

    // --- Course tabs (syllabus, outcomes, conferences, collaborations) ---
    // Each returns null when Canvas refuses the student (401/403/404: the school or teacher keeps it closed), and the
    // Tools tab then shows the Canvas menu entry as an "Open in Canvas" card instead.

    /** The student's own result on each of the course's outcomes. QUIRK: many schools refuse this to students (403). */
    getOutcomeResults: async (courseId: number, userId: number): Promise<OutcomeResult[] | null> => {
      try {
        return toOutcomeResults(await client.get<OutcomeRollups>(`/courses/${courseId}/outcome_rollups`, { user_ids: [String(userId)], include: ['outcomes'] }));
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },

    /**
     * The student's past results on one outcome (`GET /courses/:id/outcome_results`, one page of 100), with what each
     * was assessed on. null when Canvas refuses them, as it may even where the overall results are allowed.
     */
    getOutcomeHistory: async (courseId: number, userId: number, outcomeId: number): Promise<OutcomeAttempt[] | null> => {
      try {
        return toOutcomeHistory(
          await client.get<OutcomeResultsAnswer>(`/courses/${courseId}/outcome_results`, { user_ids: [String(userId)], outcome_ids: [String(outcomeId)], include: ['alignments'], per_page: 100 }),
        );
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },

    /** The course's web conferences. QUIRK: the list comes wrapped, as `{ conferences: [...] }`, so one page is read. */
    getConferences: async (courseId: number): Promise<Conference[] | null> => {
      try {
        return (await client.get<{ conferences?: Conference[] }>(`/courses/${courseId}/conferences`, { per_page: 100 })).conferences ?? [];
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },

    /** The collaborations the student has access to in the course. */
    getCollaborations: async (courseId: number): Promise<Collaboration[] | null> => {
      try {
        return await client.getAll<Collaboration>(`/courses/${courseId}/collaborations`);
      } catch (err) {
        if (refusedTab(err)) return null;
        throw err;
      }
    },
    // --- end course tabs ---

    // --- Courses and groups (past and future courses, favorites, student groups, personal files) ---------------------

    /** The student's groups (with Canvas's menu for each). Groups of courses that have ended are left to the caller. */
    getMyGroups: () => client.getAll<Group>('/users/self/groups', { include: ['tabs'] }),

    getGroup: (groupId: number) => client.get<Group>(`/groups/${groupId}`, { include: ['tabs'] }),

    /** A group's announcements, newest first; null when the group does not show them to the student. */
    getGroupAnnouncements: (groupId: number) =>
      orHidden(async () =>
        (await client.getAll<DiscussionTopic>(`/groups/${groupId}/discussion_topics`, { only_announcements: true, order_by: 'recent_activity' })).sort((a, b) =>
          (b.posted_at ?? '').localeCompare(a.posted_at ?? ''),
        ),
      ),

    getGroupDiscussions: (groupId: number) => orHidden(() => client.getAll<DiscussionTopic>(`/groups/${groupId}/discussion_topics`, { order_by: 'recent_activity' })),

    getGroupPages: (groupId: number) => orHidden(() => client.getAll<Page>(`/groups/${groupId}/pages`, { sort: 'title', include: ['body'] })),

    getGroupFiles: (groupId: number) => orHidden(() => client.getAll<CourseFile>(`/groups/${groupId}/files`, { sort: 'updated_at', order: 'desc' })),

    getGroupMembers: (groupId: number) => orHidden(() => client.getAll<GroupMember>(`/groups/${groupId}/users`, { include: ['avatar_url'] })),

    /** A course's groups (null when Canvas does not list them to students). */
    getCourseGroups: (courseId: number) => orHidden(() => client.getAll<Group>(`/courses/${courseId}/groups`)),

    /**
     * Joins a group, or asks to (Canvas decides by the group's `join_level`). In a self sign-up group set Canvas moves
     * the student out of their other group of that set.
     */
    joinGroup: (groupId: number) => client.send<GroupMembership>('POST', `/groups/${groupId}/memberships`, { user_id: 'self' }),

    /** Leaves a group, where Canvas lets the student (self sign-up groups; a teacher's groups cannot be left). */
    leaveGroup: (groupId: number) => client.send<void>('DELETE', `/groups/${groupId}/users/self`),

    /**
     * A group the student starts. QUIRK: without a group set (which only a teacher has), Canvas makes it a group of the
     * whole school. A group inside a course comes only from Canvas's own page. The student is its first member, and runs it.
     */
    createGroup: (group: NewGroupInput) => client.send<Group>('POST', '/groups', { ...group, is_public: false }),
    /** Canvas emails each address an invitation to a group the student runs. */
    inviteToGroup: (groupId: number, emails: string[]) => client.send<unknown>('POST', `/groups/${groupId}/invite`, { invitees: emails }),

    /** Uploads a file to a group's files (its top folder; a name already there gets a number added). */
    uploadGroupFile: (groupId: number, file: File) => client.uploadFile(`/groups/${groupId}/files`, file),

    /**
     * Past (`completed`) or future (`invited_or_pending`) courses. Date-restricted stubs (no name) are left out. A course
     * the student is invited to carries the invitation's enrollment id, from their own enrollments, so it can be accepted.
     */
    getOtherCourses: async (state: CourseState): Promise<OtherCourse[]> => {
      const courses = (await client.getAll<Course>('/courses', { enrollment_state: state, include: ['term'] })).filter((c) => c.name && !c.access_restricted_by_date);
      if (state !== 'invited_or_pending' || !courses.length) return courses;
      const invites = await client
        .getAll<{ id: number; course_id: number; enrollment_state: string }>('/users/self/enrollments', { state: ['invited', 'creation_pending'] })
        .catch(() => []);
      const byCourse = new Map(invites.map((e) => [e.course_id, e.id]));
      return courses.map((c) => (byCourse.has(c.id) ? { ...c, invitation: { enrollmentId: byCourse.get(c.id)! } } : c));
    },

    /** Accept or decline an invitation to a course. */
    answerInvitation: (courseId: number, enrollmentId: number, accept: boolean) =>
      client.send<{ success?: boolean }>('POST', `/courses/${courseId}/enrollments/${enrollmentId}/${accept ? 'accept' : 'reject'}`),

    /**
     * Ids of the student's favorite (starred) active courses, from GET /courses?include[]=favorites (each says
     * is_favorite). Not /users/self/favorites/courses: with no favorites chosen it answers with a selection of current
     * courses instead, which would look as if they were all starred.
     */
    getFavoriteCourseIds: async (): Promise<number[]> =>
      (await client.getAll<Course & { is_favorite?: boolean }>('/courses', { enrollment_state: 'active', include: ['favorites'] })).filter((c) => c.is_favorite === true).map((c) => c.id),

    setFavoriteCourse: (courseId: number, favorite: boolean) => client.send<unknown>(favorite ? 'POST' : 'DELETE', `/users/self/favorites/courses/${courseId}`),

    // --- Only where the school has them on: the course catalogue and ePub copies ---

    /**
     * The school's public course catalogue (`GET /search/all_courses`): the courses teachers listed in it, whose name
     * matches `search`, at most `max` (`more`: there are others). Empty where the school has none, or refuses it.
     */
    searchCatalogue: async (search: string, max = CATALOGUE_PAGE): Promise<{ courses: CatalogueCourse[]; more: boolean }> => {
      const found = await orHidden(() => client.getUpTo<unknown>('/search/all_courses', { search: search.trim() || undefined, per_page: max }, max, 1));
      const courses = (found?.items ?? []).map(toCatalogueCourse).filter((c): c is CatalogueCourse => c !== null);
      return { courses, more: found?.more ?? false };
    },

    /**
     * The courses whose ePub copy the student may ask for (those with Canvas's ePub export on), each with the latest
     * copy asked for. [] where the school has ePub exports off.
     */
    getEpubCourses: async (): Promise<EpubCourse[]> => {
      const answer = await orHidden(() => client.get<{ courses?: EpubCourse[] } | EpubCourse[]>('/epub_exports'));
      return (Array.isArray(answer) ? answer : answer?.courses) ?? [];
    },

    /** Asks Canvas to make an ePub of a course; it is made in the background (`getEpubExport` says when it is ready). */
    startEpubExport: async (courseId: number): Promise<EpubExport | null> =>
      toEpubExport(await client.send<EpubExport | EpubCourse>('POST', `/courses/${courseId}/epub_exports`)),

    getEpubExport: async (courseId: number, exportId: number): Promise<EpubExport | null> =>
      toEpubExport(await client.get<EpubExport | EpubCourse>(`/courses/${courseId}/epub_exports/${exportId}`)),
  };
}
