// People: a course's roster for the People tab, Canvas's people search, and a person's profile.

import { type CanvasClient } from '../client';
import type { CoursePerson, CourseRoster, PersonProfile } from '../types';
import { orHidden } from './shared';

/** Students read before the People tab offers "Load everyone". */
export const STUDENTS_FIRST = 500;
/** A safety valve even for "everyone": 1,000 pages of 100. */
const PEOPLE_SAFETY_MAX = 100_000;

/** At most this many students per People search (searchCoursePeople): a search that finds more needs more letters. */
export const PEOPLE_SEARCH_MAX = 200;

/** A user of /courses/:id/users as the People tab asks for them (PERSON_INCLUDE). */
type CanvasPersonUser = { id: number; name: string; sortable_name?: string; avatar_url?: string; email?: string; login_id?: string; sis_user_id?: string; enrollments?: Array<{ type: string }> };
const PERSON_INCLUDE = ['enrollments', 'email', 'avatar_url'];

/** Email and student id (sis_user_id, else login_id) only when this Canvas gives them to students. */
function toCoursePerson(u: CanvasPersonUser): CoursePerson & { sortable: string } {
  const types = u.enrollments?.map((e) => e.type) ?? [];
  return {
    id: u.id,
    name: u.name,
    role: types.includes('TeacherEnrollment') ? 'teacher' : types.includes('TaEnrollment') ? 'ta' : 'student',
    sortable: u.sortable_name ?? u.name,
    ...(u.avatar_url ? { avatar_url: u.avatar_url } : {}),
    ...(u.email ? { email: u.email } : {}),
    ...(u.sis_user_id || u.login_id ? { student_id: u.sis_user_id || u.login_id } : {}),
  };
}

/** Teachers first, then TAs, then students, each by sortable name. */
function sortPeople(list: (CoursePerson & { sortable: string })[]): CoursePerson[] {
  const rank: Record<string, number> = { teacher: 0, ta: 1, student: 2 };
  return [...list].sort((a, b) => rank[a.role ?? 'student'] - rank[b.role ?? 'student'] || a.sortable.localeCompare(b.sortable)).map(({ sortable: _sortable, ...p }) => p);
}

export function peopleApi(client: CanvasClient) {
  return {
    /**
     * Everyone in a course (teachers, TAs, students), for its People tab: teachers first, then by name. Email and
     * student id (sis_user_id, else login_id) come only when this Canvas lets students see them; many do not (the
     * school's permissions read_sis / view_user_logins), and then they are simply absent.
     */
    /**
     * A course's teachers, TAs and students. A university-wide course can have tens of thousands of students, so unless
     * `everyone` is set only the first STUDENTS_FIRST students are read (`more` says Canvas has others). Teachers and
     * TAs are read apart and always in full, so they are never the ones cut off.
     */
    getCoursePeople: async (courseId: number, everyone = false): Promise<CourseRoster> => {
      const path = `/courses/${courseId}/users`;
      const include = PERSON_INCLUDE;
      const [staff, students] = await Promise.all([
        client.getAll<CanvasPersonUser>(path, { enrollment_type: ['teacher', 'ta'], include }),
        client.getUpTo<CanvasPersonUser>(path, { enrollment_type: ['student'], include }, everyone ? PEOPLE_SAFETY_MAX : STUDENTS_FIRST),
      ]);
      // Someone in both lists (a TA who is also enrolled as a student) is listed once, by their staff role.
      const byId = new Map<number, CanvasPersonUser>();
      for (const u of [...students.items, ...staff]) byId.set(u.id, { ...u, enrollments: [...(byId.get(u.id)?.enrollments ?? []), ...(u.enrollments ?? [])] });
      return { people: sortPeople([...byId.values()].map(toCoursePerson)), complete: !students.more, more: students.more };
    },

    /**
     * A course's students that Canvas's own search finds for `term` (two characters or more): the name, and the login,
     * SIS id or email where this Canvas lets students search by them. For the People tab when its list was cut short
     * (see getCoursePeople), so a search still reaches the whole class without reading it. At most PEOPLE_SEARCH_MAX.
     */
    searchCoursePeople: async (courseId: number, term: string): Promise<CourseRoster> => {
      const q = term.trim();
      if (q.length < 2) return { people: [], complete: true, more: false };
      const found = await client.getUpTo<CanvasPersonUser>(
        `/courses/${courseId}/users`,
        { enrollment_type: ['student'], include: PERSON_INCLUDE, search_term: q },
        PEOPLE_SEARCH_MAX,
      );
      return { people: sortPeople(found.items.map(toCoursePerson)), complete: !found.more, more: found.more };
    },

    /** Someone's profile (title, bio, pronouns). Many schools refuse it for anyone but the student: then null. */
    getPersonProfile: (userId: number) => orHidden(() => client.get<PersonProfile>(`/users/${userId}/profile`)),
  };
}
