import type { Assignment, AssignmentGroup, Course, DiscussionTopic, Enrollment, Module, ModuleItem, Page, Submission, UserProfile } from '../../api/types';
import { computeGrade, toModel } from '../../lib/grades';
import { getLanguage, t } from '../../i18n';
import type { CapturedRecord, Snapshot } from '../bridge';
import { checkedInstant, checkedNumber, ignoreIssues, type IssueContext, type IssueSink } from '../valueChecks';
import { asArray, defined, indexById, isObj, normalizeIds, type Obj } from './objects';
import { datasetOf, newestRecord, usableSnapshot } from './dataset';
import { type CourseSection, hiddenSections } from './sections';
import type { CourseSummary } from './courses';
import { fillFromPage, gradesPageGroups, normalizeAssignmentDates, validRubric } from './assignments';
import { modulesFromPage } from './modules';
import { mailFrom } from './mail';

/** Reads each thing the app shows out of one snapshot. */
export function createReaders(fullSnapshot: Snapshot, onIssue: IssueSink) {
  const snapshot = usableSnapshot(fullSnapshot);
  const ds = datasetOf(snapshot);
  let byId: Map<string, Obj[]> | null = null;
  const objectsWithId = (id: number | string) => (byId ??= indexById(snapshot.records)).get(String(id)) ?? [];

  // The snapshot never changes, so what is worked out from it (a course's assignments, pages, units...) is worked out
  // once, not on every screen and query that asks; per language, as some of it carries translated names. Results are
  // shared between callers and must not be changed.
  const memo = <A, R>(fn: (arg: A) => R, keyOf: (arg: A) => unknown = (arg) => arg) => {
    const cache = new Map<string, R>();
    return (arg: A): R => {
      const key = `${getLanguage()}:${keyOf(arg)}`;
      if (!cache.has(key)) cache.set(key, fn(arg));
      return cache.get(key)!;
    };
  };

  // Each assignment's own page (kind assignmentPage), by assignment id: the newest capture of each.
  const pageDetailsOf = memo(function pageDetailsOf(courseId: number): Map<number, { at: number; body: Obj }> {
    const out = new Map<number, { at: number; body: Obj }>();
    for (const r of ds.of('assignmentPage', courseId)) {
      if (!isObj(r.body)) continue;
      const body = normalizeIds(r.body);
      const id = Number(body.id);
      if (Number.isInteger(id) && id > 0) out.set(id, { at: r.capturedAt, body }); // oldest first, so the newest wins
    }
    return out;
  });

  // When a score for this course was last captured: the submissions list, a submission, gradebook groups, an
  // assignment list or an assignment that carry submissions, or a Grades page.
  function newestScoreAt(courseId: number): number {
    const carriesSubmission = (r: CapturedRecord) =>
      asArray(r.body).some((x) => isObj(x.submission) || asArray(x.assignments).some((a) => isObj(a.submission)));
    const scored = [
      ...ds.of('courseSubmissions', courseId),
      ...ds.of('submission', courseId),
      ...ds.of('gradesPage', courseId),
      ...ds.of('assignmentGroups', courseId).filter(carriesSubmission),
      ...ds.of('assignments', courseId).filter(carriesSubmission),
      ...ds.of('assignment', courseId).filter((r) => isObj(r.body) && isObj(r.body.submission)),
    ];
    return newestRecord(scored)?.capturedAt ?? 0;
  }

  // Assignments for a course: from the gradebook groups and the plain assignment list, with the student's own
  // submission attached from the submissions list.
  const groupsOf = memo(function groupsOf(courseId: number): AssignmentGroup[] {
    // The student's own submissions, from the submissions list; when each was captured is kept, so it can be compared
    // with a submission embedded in an assignment_groups capture of a different time.
    const submissions = new Map<number, Submission>();
    const submissionAt = new Map<number, number>();
    for (const r of ds.of('courseSubmissions', courseId)) {
      for (const s of normalizeIds(asArray(r.body))) {
        const aid = Number((s as Obj).assignment_id);
        if (!Number.isInteger(aid)) continue;
        submissions.set(aid, s as unknown as Submission); // oldest first, so the newest ends up here
        submissionAt.set(aid, r.capturedAt);
      }
    }
    // The Grades page's own data (window.ENV plus the names from its table), read by the extension from the page.
    // Its submissions join the list above; its groups join the gradebook groups below, in capture order.
    // A value that does not add up is left out of every capture, but only the newest capture of each grading period
    // reports it: an older one that a newer capture has since replaced is not the student's problem.
    const gradesPages = ds.of('gradesPage', courseId);
    const newestPerPeriod = new Map<string, CapturedRecord>();
    for (const r of gradesPages) newestPerPeriod.set(String(isObj(r.body) ? (r.body.grading_period_id ?? '') : ''), r);
    const reporting = new Set(newestPerPeriod.values());
    const sinkFor = (r: CapturedRecord): IssueSink => (reporting.has(r) ? onIssue : ignoreIssues);
    const fromGradesPage = gradesPages.map((r) => ({ r, groups: gradesPageGroups(r.body, courseId, sinkFor(r)) }));
    for (const r of gradesPages) {
      const rows = new Map(asArray(isObj(r.body) ? r.body.assignments : []).map((a) => [Number(a.id), a] as const));
      for (const s of normalizeIds(asArray(isObj(r.body) ? r.body.submissions : []))) {
        const aid = Number(s.assignment_id);
        if (!Number.isInteger(aid) || (submissionAt.get(aid) ?? 0) > r.capturedAt) continue;
        // A score that is not a number is left out (an older capture's stays); null is "not graded" and is kept.
        if ('score' in s) {
          const name = rows.get(aid)?.name;
          const score = checkedNumber(s.score, { courseId, itemId: aid, ...(typeof name === 'string' ? { item: name } : {}), field: 'score' }, sinkFor(r));
          if (score === undefined) delete s.score;
          else s.score = score;
        }
        // ENV.submissions has fewer fields than the API's (no submitted_at, graded_at, late, missing): it updates what
        // it has and keeps the rest from an older capture. The row's status pill says missing / late.
        const row = rows.get(aid);
        // Only when the row says (rows captured before the pills were read have neither field: unknown, not false).
        const flags = Object.fromEntries((['missing', 'late'] as const).filter((k) => typeof row?.[k] === 'boolean').map((k) => [k, row![k]]));
        const fresh = Object.fromEntries(Object.entries({ ...s, ...flags }).filter(([, v]) => v !== undefined));
        submissions.set(aid, { ...submissions.get(aid), ...fresh } as unknown as Submission);
        submissionAt.set(aid, r.capturedAt);
      }
    }
    const plain = new Map<number, Assignment>();
    for (const a of normalizeIds(ds.items('assignments', courseId)) as unknown as Assignment[]) plain.set(a.id, a);

    // Canvas's Assignments page and Grades page ask for the same groups with different query strings, so each is
    // saved separately and both hold the same assignments. One entry per assignment id, the newest capture winning:
    // listing them twice would also count their scores twice in the grade.
    const groups = new Map<number, AssignmentGroup>();
    const inGroup = new Map<number, Map<number, Assignment>>();
    const embeddedAt = new Map<number, number>(); // when each assignment's embedded copy was captured
    const groupSources = [
      ...ds.of('assignmentGroups', courseId).map((r) => ({ r, groups: normalizeIds(asArray(r.body)) as unknown as AssignmentGroup[] })),
      ...fromGradesPage,
    ].sort((a, b) => a.r.capturedAt - b.r.capturedAt);
    // Each assignment counts in one group only: the one its newest capture puts it in (an assignment moved to another
    // group, then captured again, must not be counted in both).
    const latestGroup = new Map<number, number>();
    for (const { r, groups: list } of groupSources) {
      for (const g of list) {
        const mine = inGroup.get(g.id) ?? new Map<number, Assignment>();
        for (const a of g.assignments ?? []) {
          // The copy from the group it was in before carries its fields over to the group it is in now.
          const before = latestGroup.get(a.id);
          const carried = before !== undefined && before !== g.id ? inGroup.get(before)?.get(a.id) : undefined;
          mine.set(a.id, { ...carried, ...mine.get(a.id), ...a });
          latestGroup.set(a.id, g.id);
          // Only a copy that carries a submission says when that submission was seen (the Grades page's copies do not).
          if (a.submission) embeddedAt.set(a.id, r.capturedAt);
        }
        inGroup.set(g.id, mine);
        groups.set(g.id, { ...groups.get(g.id), ...g });
      }
    }
    // Planner items (loaded by the dashboard, the calendar and the course home) know when an assignment was posted and
    // Canvas's own missing / late flags, which the Grades page's data does not carry.
    const planned = new Map<number, Obj>();
    for (const item of ds.items('plannerItems')) {
      if (item.plannable_type !== 'assignment' || Number(item.course_id) !== courseId) continue;
      planned.set(Number(item.plannable_id), item);
    }
    // The assignment's own page fills what the lists left empty (a course whose Assignments tab is hidden has only the
    // Grades page's data: no instructions, no rubric, and no name for a row Canvas does not link).
    const pageDetails = pageDetailsOf(courseId);
    const finish = (a: Assignment): Assignment => {
      const embedded = a.submission ?? plain.get(a.id)?.submission;
      const listed = submissions.get(a.id);
      // Whichever was captured more recently describes the submission as it is now, field by field: a newer copy with
      // fewer fields (the Grades page's) updates what it has and keeps the rest of the older one.
      const embeddedNewer = (embeddedAt.get(a.id) ?? 0) > (submissionAt.get(a.id) ?? 0);
      let submission = embedded && listed ? (embeddedNewer ? { ...listed, ...embedded } : { ...embedded, ...listed }) : (embedded ?? listed);
      const plan = planned.get(a.id);
      const plannable = isObj(plan?.plannable) ? plan.plannable : {};
      const flags = isObj(plan?.submissions) ? plan.submissions : null;
      if (flags) {
        // Only what the submission does not already say. With no submission captured at all, a bare one carrying just
        // the flags (no score or state, so the grade maths still treats it as ungraded).
        const base = submission ?? ({ assignment_id: a.id } as unknown as Submission);
        let next = base;
        if (base.missing === undefined && typeof flags.missing === 'boolean') next = { ...next, missing: flags.missing };
        if (base.late === undefined && typeof flags.late === 'boolean') next = { ...next, late: flags.late };
        if (next !== base || submission) submission = next;
      }
      const merged: Assignment = { ...plain.get(a.id), ...a, submission };
      const page = pageDetails.get(a.id);
      if (page) fillFromPage(merged as unknown as Obj, page.body);
      const ctx = (field: string): IssueContext => ({ courseId, itemId: a.id, ...(merged.name ? { item: merged.name } : {}), field });
      if (merged.created_at === undefined && plannable.created_at !== undefined) {
        const created = checkedInstant(plannable.created_at, ctx('created_at'), onIssue);
        if (typeof created === 'string') merged.created_at = created;
      }
      // A due date no other source gave (or one that did not add up and was left out) from planner items.
      if (merged.due_at === undefined && plannable.due_at !== undefined) {
        const due = checkedInstant(plannable.due_at, ctx('due_at'), onIssue);
        if (typeof due === 'string') merged.due_at = due;
      }
      normalizeAssignmentDates(merged as unknown as Obj, courseId, onIssue);
      return merged;
    };
    for (const g of groups.values()) {
      g.assignments = [...(inGroup.get(g.id)?.values() ?? [])]
        .filter((a) => latestGroup.get(a.id) === g.id)
        .map(finish).map((a) => (a.name ? a : { ...a, name: t('Assignment {id}', { id: a.id }) }));
      // A group only seen on the Grades page has no name when it has no assignments to take it from.
      if (!g.name) g.name = t('Assignment group');
    }
    return [...groups.values()].sort((a, b) => a.position - b.position);
  });

  const assignmentsOf = memo(function assignmentsOf(courseId: number): Assignment[] {
    const merged = new Map<number, Assignment>();
    for (const g of groupsOf(courseId)) for (const a of g.assignments ?? []) merged.set(a.id, a);
    // Assignments the plain list has but no group did (e.g. the Assignments page was visited, the Grades page was not).
    const submissionsById = new Map<number, Submission>();
    for (const s of ds.items('courseSubmissions', courseId)) submissionsById.set(Number(normalizeIds(s).assignment_id), normalizeIds(s) as unknown as Submission);
    for (const a of normalizeIds(ds.items('assignments', courseId)) as unknown as Assignment[]) {
      if (merged.has(a.id)) continue;
      const entry = { ...a, submission: a.submission ?? submissionsById.get(a.id) };
      normalizeAssignmentDates(entry as unknown as Obj, courseId, onIssue);
      merged.set(a.id, entry);
    }
    // Assignments only their own page knows about (opened from a link, never listed). Not in any group, so they never
    // count in the grade. The due date, if any, from planner items: the page's own date text is never read.
    const pageOnly = [...pageDetailsOf(courseId)].filter(([id]) => !merged.has(id));
    if (pageOnly.length) {
      const dueFromPlanner = new Map<number, unknown>();
      for (const item of ds.items('plannerItems')) {
        if (item.plannable_type !== 'assignment' || Number(item.course_id) !== courseId || !isObj(item.plannable)) continue;
        if (item.plannable.due_at !== undefined) dueFromPlanner.set(Number(item.plannable_id), item.plannable.due_at);
      }
      for (const [id, { body }] of pageOnly) {
        const entry: Obj = {
          id,
          course_id: courseId,
          name: body.name,
          html_url: body.html_url,
          points_possible: typeof body.points_possible === 'number' ? body.points_possible : undefined,
          description: typeof body.description === 'string' ? body.description : undefined,
          rubric: validRubric(body.rubric) ? body.rubric : undefined,
          due_at: checkedInstant(dueFromPlanner.get(id), { courseId, itemId: id, ...(typeof body.name === 'string' ? { item: body.name } : {}), field: 'due_at' }, onIssue) ?? undefined,
          submission: submissionsById.get(id),
        };
        merged.set(id, Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined)) as unknown as Assignment);
      }
    }
    return [...merged.values()].sort((a, b) => (a.due_at ?? '9999').localeCompare(b.due_at ?? '9999'));
  });

  // By course id: every summary of one snapshot says the same about a course.
  const courseWithGrade = memo(function courseWithGrade(summary: CourseSummary): Course {
    const full =
      (ds.newest('course', summary.id)?.body as Obj | undefined) ??
      ds.items('userCourses').find((c) => Number(c.id) === summary.id) ??
      {};
    const course = normalizeIds(full) as unknown as Course;
    // The dashboard card knows the course code when the captured course record does not.
    const card = ds.items('dashboardCards').find((c) => Number(c.id ?? /^course_(\d+)$/.exec(String(c.assetString ?? ''))?.[1]) === summary.id);
    if (card && !course.course_code && typeof card.courseCode === 'string') course.course_code = card.courseCode;
    // The term: a term object first (the courses list, then Canvas's GraphQL course list), the card's text last (the
    // card can show a different label than the term's name, which is what the API gives).
    if (!course.term?.name) {
      const fromList = ds.items('userCourses').find((c) => Number(c.id) === summary.id)?.term;
      const fromGraphql = ds
        .newestFirst('GetUserCourses')
        .flatMap((r) => asArray((r.body as { data?: { legacyNode?: { enrollments?: unknown } } })?.data?.legacyNode?.enrollments))
        .map((e) => (isObj(e.course) ? e.course : {}))
        .find((c) => Number(c._id) === summary.id && isObj(c.term) && typeof c.term.name === 'string' && c.term.name);
      if (isObj(fromList) && typeof fromList.name === 'string' && fromList.name) course.term = normalizeIds(fromList) as unknown as Course['term'];
      else if (fromGraphql && isObj(fromGraphql.term)) course.term = { name: fromGraphql.term.name } as Course['term'];
      else if (card && typeof card.term === 'string' && card.term) course.term = { name: card.term } as Course['term'];
    }
    const gradesRec = ds.newest('gradesPage', summary.id);
    const page = isObj(gradesRec?.body) ? gradesRec.body : {};
    // Whether the course weights its groups: the course record's own flag, else the Grades page's ENV ("percent" is
    // weighted, "equal" is not). The Grades screen reads the same field, so both agree.
    if (typeof course.apply_assignment_group_weights !== 'boolean' && typeof page.group_weighting_scheme === 'string') {
      course.apply_assignment_group_weights = page.group_weighting_scheme === 'percent';
    }
    const groups = groupsOf(summary.id);
    const existing = course.enrollments?.find((e) => e.type === 'student');
    let enrollment: Enrollment = { type: 'student', enrollment_state: 'active', ...existing };
    // Canvas's own total: from the course record if it carried one, else as the Grades page showed it (the page with no
    // grading period chosen, or "All grading periods" (0), so the course's whole total), and only when no score was
    // captured after that page (a newer score would make its total stale). Otherwise worked out from the scores that
    // were captured, and marked as an estimate.
    if (existing?.computed_current_score === undefined && groups.length) {
      const wholeCourse = page.grading_period_id === undefined || String(page.grading_period_id) === '0';
      const current = gradesRec !== undefined && gradesRec.capturedAt >= newestScoreAt(summary.id);
      const shown = wholeCourse && current && typeof page.canvas_total === 'number' && Number.isFinite(page.canvas_total) ? page.canvas_total : undefined;
      if (shown !== undefined) {
        enrollment = { ...enrollment, computed_current_score: shown };
      } else {
        const model = toModel(groups);
        const result = computeGrade(model.groups, model.items, { weighted: !!course.apply_assignment_group_weights });
        enrollment = { ...enrollment, computed_current_score: result.current, computed_final_score: result.final, estimated: true };
      }
    }
    return {
      ...course,
      id: summary.id,
      name: summary.name ?? course.name ?? `Course ${summary.id}`,
      enrollments: [...(course.enrollments?.filter((e) => e.type !== 'student') ?? []), enrollment],
    };
  }, (summary) => summary.id);

  const modulesOf = memo(function modulesOf(courseId: number): Module[] {
    const itemsByModule = new Map<number, ModuleItem[]>();
    for (const r of ds.of('moduleItems', courseId)) {
      const mid = Number(/\/modules\/(\d+)\/items/.exec(r.url)?.[1]);
      if (Number.isInteger(mid)) {
        // One entry per item id (the same list can be captured under different query strings), newest winning.
        const merged = new Map((itemsByModule.get(mid) ?? []).map((i) => [i.id, i] as const));
        for (const item of normalizeIds(asArray(r.body)) as unknown as ModuleItem[]) merged.set(item.id, { ...merged.get(item.id), ...item });
        itemsByModule.set(mid, [...merged.values()]);
      }
    }
    const byId = new Map<number, Module>();
    // The Modules page draws its modules into the HTML; the extension reads them from there (kind modulesPage).
    // Weaker than the API's own lists, so those (if any were captured) win field by field.
    const fromPage = ds.newest('modulesPage', courseId)?.body;
    if (isObj(fromPage)) for (const m of modulesFromPage(fromPage, courseId, pageSlugs(courseId))) byId.set(m.id, m);
    for (const m of normalizeIds(ds.items('modules', courseId)) as unknown as Module[]) {
      byId.set(m.id, { ...byId.get(m.id), ...m, items: m.items ?? itemsByModule.get(m.id) ?? byId.get(m.id)?.items });
    }
    return [...byId.values()].sort((a, b) => a.position - b.position);
  });

  // Announcements and discussions for a course. Canvas serves them as one topic list asked two ways: with
  // only_announcements=true (the announcements page) and without (the discussions page). Which lists were captured
  // matters: a list that was never captured is "not synced", not "empty".
  const topicsOf = memo(function topicsOf(courseId: number) {
    const announcements = new Map<number, DiscussionTopic>();
    const discussions = new Map<number, DiscussionTopic>();
    let haveAnnouncements = false;
    let haveDiscussions = false;
    const add = (target: Map<number, DiscussionTopic>, o: Obj, isAnnouncement: boolean) => {
      const topic = normalizeIds({ ...o, is_announcement: isAnnouncement }) as unknown as DiscussionTopic;
      if (typeof topic.id !== 'number' || typeof topic.title !== 'string') return;
      // In UTC "Z" (GraphQL writes an offset), so the newest-first order is right; a date that does not add up is left out.
      if ('posted_at' in topic) {
        const posted = checkedInstant(topic.posted_at, { courseId, itemId: topic.id, item: topic.title, field: 'posted_at' }, onIssue);
        if (posted === undefined) delete (topic as Partial<DiscussionTopic>).posted_at;
        else topic.posted_at = posted;
      }
      target.set(topic.id, { ...target.get(topic.id), ...topic });
    };
    for (const r of ds.of('discussions', courseId)) {
      const asked = /[?&]only_announcements=true/.test(r.url);
      if (asked) haveAnnouncements = true;
      else haveDiscussions = true;
      for (const o of asArray(r.body)) {
        const isAnnouncement = typeof o.is_announcement === 'boolean' ? o.is_announcement : asked;
        add(isAnnouncement ? announcements : discussions, o, isAnnouncement);
      }
    }
    for (const r of ds.of('announcements')) {
      // An account-wide list, asked for this course (course_17 must not match course_174293).
      if (!new RegExp(`course_${courseId}(?!\\d)`).test(r.url)) continue;
      haveAnnouncements = true;
      for (const o of asArray(r.body)) if (o.context_code === `course_${courseId}`) add(announcements, o, true);
    }
    // A discussion or announcement page opened on its own (Canvas's newer pages load it through GraphQL). Its course is
    // in the author's link (/courses/<id>/users/<id>). Fills in what the lists did not have.
    for (const r of ds.of('other')) {
      if (r.route !== 'POST /api/graphql GetDiscussionQuery') continue;
      const node = isObj(r.body) && isObj(r.body.data) && isObj(r.body.data.legacyNode) ? r.body.data.legacyNode : null;
      const author = node && isObj(node.author) ? node.author : {};
      if (!node || Number(/\/courses\/(\d+)\//.exec(String(author.htmlUrl ?? ''))?.[1]) !== courseId) continue;
      const isAnnouncement = node.isAnnouncement === true;
      const target = isAnnouncement ? announcements : discussions;
      const id = Number(node._id);
      if (!Number.isInteger(id) || target.has(id)) continue; // the list's copy is the API's own shape: keep it
      add(target, defined({ id: node._id, title: node.title, message: node.message, posted_at: node.postedAt ?? node.createdAt, html_url: `https://${r.host}/courses/${courseId}/discussion_topics/${node._id}`, author: { display_name: author.displayName } }), isAnnouncement);
      // What was opened is real, even when the list itself never was.
      if (isAnnouncement) haveAnnouncements = true;
      else haveDiscussions = true;
    }
    // The page was opened and Canvas loaded no topics for it: the course has none (that page sends no list when empty).
    // "Opened" is what the landed page said (listPage: sent only when the tab really is that list, never after a
    // redirect to the course home). `visited` holds the address asked for, even when Canvas redirected, so on its own it
    // counts only when the course menu shows the tab.
    const listed = (path: string) => ds.of('listPage', courseId).some((r) => isObj(r.body) && r.body.path === path);
    const visited = (path: string) => Object.keys(snapshot.visited ?? {}).some((u) => u.replace(/\/$/, '').endsWith(`/courses/${courseId}/${path}`));
    const opened = (path: string) => listed(path) || (!hidden(courseId, path === 'announcements' ? 'announcements' : 'discussions') && visited(path));
    if (!haveDiscussions && opened('discussion_topics')) haveDiscussions = true;
    if (!haveAnnouncements && opened('announcements')) haveAnnouncements = true;
    const newest = (m: Map<number, DiscussionTopic>) => [...m.values()].sort((a, b) => (b.posted_at ?? '').localeCompare(a.posted_at ?? ''));
    return { announcements: newest(announcements), discussions: newest(discussions), haveAnnouncements, haveDiscussions };
  });

  /** Wiki page id -> slug, from every captured page of the course (module items on the Modules page carry only the id). */
  function pageSlugs(courseId: number): Map<number, string> {
    const out = new Map<number, string>();
    for (const p of pagesOf(courseId)) if (p.page_id !== undefined && typeof p.url === 'string') out.set(Number(p.page_id), p.url);
    return out;
  }

  const pagesOf = memo(function pagesOf(courseId: number): Page[] {
    const out = new Map<string, Page>();
    const add = (p: Obj) => {
      const page = normalizeIds(p) as unknown as Page;
      const key = String(page.page_id ?? page.url);
      out.set(key, { ...out.get(key), ...page });
    };
    for (const p of ds.items('pages', courseId)) add(p);
    for (const kind of ['page', 'frontPage']) for (const r of ds.of(kind, courseId)) if (isObj(r.body)) add(r.body);
    // The front page first, then the pages in the order it links them (a course index usually lists its sections in
    // unit order, the order the API's list follows), then the rest as captured.
    const pages = [...out.values()];
    const front = pages.find((p) => p.front_page);
    const body = typeof front?.body === 'string' ? front.body : '';
    const at = (p: Page) => {
      if (p === front) return -1;
      const i = typeof p.url === 'string' ? body.indexOf(`/pages/${p.url}`) : -1;
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    return pages.map((p, i) => ({ p, i, at: at(p) })).sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.p);
  });
  const mail = memo((_all: 'all') => mailFrom(snapshot.records));

  const profile = memo((_self: 'self'): UserProfile => {
    const body = ds.newest('profile')?.body;
    if (isObj(body)) return normalizeIds(body) as unknown as UserProfile;
    // Who is signed in, read from Canvas's own page (ENV.current_user): id and display name.
    const me = ds.newest('currentUser')?.body;
    if (isObj(me) && typeof me.display_name === 'string') return { id: Number(me.id) || 0, name: me.display_name, short_name: me.display_name };
    // No profile page was visited: the user's id still rides along on every course's enrollment.
    const course = ds.newest('course')?.body;
    const userId = isObj(course) ? asArray(course.enrollments)[0]?.user_id : undefined;
    return { id: Number(userId) || 0, name: 'Student' };
  });

  // The school hides this section of the course in Canvas: say so, rather than "not synced yet".
  const hiddenIn = memo((courseId: number) => hiddenSections(snapshot, courseId));
  const hidden = (courseId: number, section: CourseSection) => hiddenIn(courseId).has(section);
  const courseNavKnown = (courseId: number) => ds.of('courseNav', courseId).length > 0;
  const sectionName: Record<CourseSection, string> = {
    assignments: t('Assignments'),
    modules: t('Units'),
    pages: t('Pages'),
    files: t('Files'),
    syllabus: t('Syllabus'),
    announcements: t('Announcements'),
    discussions: t('Discussions'),
    quizzes: t('Quizzes'),
    people: t('People'),
  };

  return { snapshot, ds, objectsWithId, groupsOf, assignmentsOf, courseWithGrade, modulesOf, topicsOf, pagesOf, mail, profile, hidden, courseNavKnown, sectionName };
}
