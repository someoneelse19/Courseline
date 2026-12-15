import type { Recipient } from '../../api/types';
import type { CapturedRecord } from '../bridge';
import { asArray, isObj } from './objects';

/** The record the extension leaves once it has read a course's whole class list (extension/background.js loadPeopleViaTab). */
export const PEOPLE_COMPLETE = 'peopleComplete';

/** Teachers, TAs and classmates of a course, from its People page (the class list the page loaded). */
export function peopleFrom(records: readonly CapturedRecord[], courseId: number): Recipient[] {
  const out = new Map<number, Recipient>();
  for (const r of records) {
    if (r.courseId !== courseId || !(r.kind === 'enrollments' || (r.kind === 'other' && r.route === 'GET /courses/:id/users'))) continue;
    for (const o of asArray(r.body)) {
      const user = isObj(o.user) ? o.user : o;
      const roles = [...asArray(o.enrollments).map((e) => String(e.type ?? e.role ?? '')), String(o.type ?? o.role ?? '')];
      const role = roles.some((x) => /Teacher/i.test(x)) ? 'teacher' : roles.some((x) => /^Ta|TaEnrollment/i.test(x)) ? 'ta' : roles.some((x) => /Student/i.test(x)) ? 'student' : null;
      const id = Number(user.id ?? o.user_id);
      if (role && Number.isInteger(id) && typeof (user.name ?? user.short_name) === 'string') out.set(id, { id, name: String(user.name ?? user.short_name), role });
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
