// Graded work across courses, for the Calendar and All assignments. With a token it comes from Canvas's planner (one
// list for every course, work with a due date only); with the extension, or at a school that refuses the planner, from
// each course's own assignment list.

import { useCallback, useMemo } from 'react';
import type { Assignment } from '../../api/types';
import { useApi, useAuth } from '../../context/AuthContext';
import { useQueryStore } from '../../context/DataContext';
import { submissionKey, useReadHere } from '../../lib/canvasRead';
import { plannerWork, stretches, workContexts, type PlannedAssignment } from '../../lib/plannerWork';
import { useUnreadFeedback } from '../useReadState';
import { useQuery, type QueryResult } from '../useQuery';

/**
 * The work due between two "YYYY-MM-DD" dates in these courses. Its key starts like the To Do's (`plannerItems:`), so
 * what reloads one after a submission reloads the other.
 */
export function useDatedWork(courseIds: number[], start: string, end: string): QueryResult<PlannedAssignment[]> {
  const api = useApi();
  const store = useQueryStore();
  const token = useAuth().source === 'token';
  return useQuery(`plannerItems:work:${courseIds.join(',')}:${start}:${end}`, async () => {
    const listOf = async (ids: readonly number[]): Promise<PlannedAssignment[]> =>
      (await Promise.all(ids.map((id) => store.ensure(`assignments:${id}`, () => api.getAssignments(id))))).flat().filter((a) => a.due_at);
    if (!token || !courseIds.length) return listOf(courseIds);

    const contexts = workContexts(courseIds);
    const [parts, missing] = await Promise.all([
      Promise.all(stretches(start, end).map((s) => api.getPlannerItemsOf(contexts, s.start, s.end))),
      // Only tells "missing" from "missing, and closed": the list shows without it.
      store.ensure('missingSubmissions', () => api.getMissingSubmissions()).catch(() => undefined),
    ]);
    if (parts.some((p) => p === null)) return listOf(courseIds);
    const { work, unclear } = plannerWork(parts.flatMap((p) => p!), missing && new Set(missing.map((a) => Number(a.id))));
    return unclear.size ? [...work, ...(await listOf([...unclear]))] : work;
  });
}

/** `list` with the scores the planner leaves out, once they are in. */
export function useWithScores(list: PlannedAssignment[] | undefined): PlannedAssignment[] | undefined {
  const api = useApi();
  const token = useAuth().source === 'token';
  const wanted = token && !!list?.some((a) => a.submission?.workflow_state === 'graded' && a.submission.score === undefined);
  const { data } = useQuery(wanted ? 'gradedScores' : 'gradedScores:none', async () => (wanted ? api.getGradedScores() : null));
  return useMemo(() => {
    if (!list || !data?.length) return list;
    const byId = new Map(data.map((g) => [Number(g.assignment_id), g]));
    return list.map((a) => {
      const g = a.submission?.workflow_state === 'graded' && a.submission.score === undefined ? byId.get(a.id) : undefined;
      return g ? { ...a, submission: { ...a.submission!, score: g.score, grade: g.grade } } : a;
    });
  }, [list, data]);
}

/**
 * `unread(a)`: feedback the student has not opened, from what the planner says; only the courses with work it can't
 * tell about are asked for their read states.
 */
export function useUnreadWork(list: readonly PlannedAssignment[]): (a: Assignment) => boolean {
  const { user } = useAuth();
  const readHere = useReadHere();
  const askKey = [...new Set(list.filter((a) => a.newFeedback === undefined).map((a) => a.course_id))].sort((a, b) => a - b).join(',');
  const asked = useUnreadFeedback(user?.id, useMemo(() => (askKey ? askKey.split(',').map(Number) : []), [askKey]));
  return useCallback(
    (a: PlannedAssignment) => (a.newFeedback === undefined ? asked(a) : a.newFeedback && !readHere.has(submissionKey(a.course_id, a.id))),
    [asked, readHere],
  );
}

/** Work with no due date, which the planner leaves out: each course's own list, asked for only when `enabled`. */
export function useUndatedWork(courseIds: number[], enabled: boolean): QueryResult<Assignment[]> {
  const api = useApi();
  const store = useQueryStore();
  return useQuery(enabled ? `assignments:all:undated:${courseIds.join(',')}` : 'undatedWork:none', async () =>
    enabled ? (await Promise.all(courseIds.map((id) => store.ensure(`assignments:${id}`, () => api.getAssignments(id))))).flat().filter((a) => !a.due_at) : [],
  );
}
