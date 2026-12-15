import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Assignment, GradingPeriod } from '../api/types';
import { FeedbackCard, SubmissionCard } from '../components/AssignmentFeedback';
import { CourseGradeCard } from '../components/GradeCard';
import { GradeTrendChart, type TrendDatum } from '../components/GradeTrendChart';
import { buttonClass, Card, chipClass, EmptyState, ErrorMessage, NewPill, pillClass, Spinner, fieldClass } from '../components/ui';
import { Disclosure } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { useAssignmentGroups, useCourse, useGradingPeriods, useGradingStandard, useMySubmission, usePeriodGrades } from '../hooks/useCanvasData';
import { resolveNewGrade, useOpenFeedback, useNewFeedbackKind, type NewFeedbackKind } from '../hooks/useReadState';
import { assignmentTone, TONE_CLASSES } from '../lib/assignmentState';
import { startFeedbackRecord } from '../lib/feedback';
import { computeGrade, defaultPeriod, gradeTrend, groupShares, periodsAreWeighted, periodWeighting, toModel } from '../lib/grades';
import { formatDay, formatPoints } from '../lib/format';
import { fillScoresFromLetters, letterFor, letterMidpoint, lettersOnly as isLettersOnly, schemeFor, submissionLetter } from '../lib/letterGrades';
import { t } from '../i18n';

// Per-course grades: how the grade has moved, with the grade card (current grade, estimated class percentile and the
// class's low / mean / median / high) and the work status beside it, then every assignment by category (each with its
// share of the grade, empty ones too) with a what-if calculator. All the maths lives in lib/grades.ts. An assignment
// with feedback not looked at yet has a dot and says what is new: "New grade", "New feedback" (comments) or both.
// Clicking its row opens your submission and the feedback on it below the row (which marks it read, as opening the
// assignment does); the open row and its panel share one lighter background so they read as one raised piece.

type Filter = 'all' | 'graded' | 'missing' | 'pending';

const pct = (n: number | null | undefined, digits = 1) => (n == null ? '—' : `${n.toFixed(digits)}%`);
const pts = formatPoints;
/** A share of the grade: whole numbers as they are, anything else to one decimal. */
const share = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
const sign = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}`;

function rowStatus(a: Assignment | undefined, graded: boolean): { label: string; className: string } {
  const s = a?.submission;
  // Same colors as the calendar and every other assignment list (lib/assignmentState.ts).
  const className = TONE_CLASSES[graded ? 'done' : a ? assignmentTone(a) : 'todo'];
  if (s?.excused) return { label: t('Excused'), className };
  if (graded) return { label: s?.late ? t('Graded · late') : t('Graded'), className };
  if (s?.missing) return { label: t('Missing'), className };
  if (s?.workflow_state === 'submitted' || s?.workflow_state === 'pending_review') return { label: t('Awaiting grade'), className };
  if (a?.due_at && new Date(a.due_at).getTime() < Date.now()) return { label: t('Past due'), className };
  return { label: t('To do'), className };
}

export function CourseGradesPage() {
  const courseId = Number(useParams().courseId);
  const course = useCourse(courseId);
  // Grading periods: the picker opens on the current one; "All grading periods" only when the course lets students see
  // that total. Canvas's course record says whether there are periods; when it does not say, they are asked for (and a
  // refusal means none, as in extension mode).
  const enrollment = course.data?.enrollments?.find((e) => e.type === 'student');
  const periodsQ = useGradingPeriods(courseId, enrollment?.has_grading_periods === false);
  const periods = periodsQ.error ? [] : (periodsQ.data ?? []);
  const allPeriodsAllowed = enrollment?.totals_for_all_grading_periods_option !== false;
  const [chosenPeriod, setChosenPeriod] = useState<number | 'all' | null>(null);
  const firstPeriod = defaultPeriod(periods, enrollment?.current_grading_period_id);
  const period: number | 'all' =
    !periods.length || (chosenPeriod === 'all' && allPeriodsAllowed)
      ? 'all'
      : typeof chosenPeriod === 'number' && periods.some((p) => p.id === chosenPeriod)
        ? chosenPeriod
        : (firstPeriod ?? 'all');
  const periodId = period === 'all' ? null : period;
  const groupsQ = useAssignmentGroups(courseId, periodId);
  // Canvas's own grade for the period shown: the current one comes with the course, any other is asked for.
  const isCurrentPeriod = periodId != null && periodId === enrollment?.current_grading_period_id;
  const periodGrades = usePeriodGrades(courseId, periodId != null && !isCurrentPeriod ? periodId : null);
  const canvasGrade =
    periodId == null
      ? undefined
      : isCurrentPeriod
        ? { score: enrollment?.current_period_computed_current_score ?? null, letter: enrollment?.current_period_computed_current_grade ?? null }
        : { score: periodGrades.data?.current_score ?? null, letter: periodGrades.data?.current_grade ?? null };
  const [overrides, setOverrides] = useState<Record<number, number | null>>({});
  const [filter, setFilter] = useState<Filter>('all');
  // The assignment opened below its row (one at a time).
  const [openId, setOpenId] = useState<number | null>(null);
  const { user } = useAuth();
  const courseIds = useMemo(() => [courseId], [courseId]);
  const kindOf = useNewFeedbackKind(user?.id, courseIds);
  // The first visit starts the course's feedback record (the fallback when Canvas's read state is not known).
  useEffect(() => startFeedbackRecord(courseIds), [courseIds]);

  const weighted = !!course.data?.apply_assignment_group_weights;
  // Grades area: the teacher hides the course total: no total anywhere (trend, what-if totals), a note instead.
  const totalHidden = !!course.data?.hide_final_grades;
  // Grades area: letter grades. The course's scheme (its own standard, else Canvas's default when it uses letters); a
  // letters-only course shows letters instead of points and percentages, and its letters stand in for missing scores
  // in the maths (the middle of each letter's range).
  const standard = useGradingStandard(courseId, course.data?.grading_standard_id, !!course.data);
  const scheme = useMemo(() => schemeFor(course.data, standard.data), [course.data, standard.data]);
  const lettersOnly = isLettersOnly(course.data);
  const groups = useMemo(() => (groupsQ.data && lettersOnly ? fillScoresFromLetters(groupsQ.data, scheme) : groupsQ.data), [groupsQ.data, lettersOnly, scheme]);
  const model = useMemo(() => (groups ? toModel(groups) : null), [groups]);
  const byId = useMemo(() => {
    const m = new Map<number, Assignment>();
    for (const g of groupsQ.data ?? []) for (const a of g.assignments ?? []) m.set(a.id, a);
    return m;
  }, [groupsQ.data]);

  // All grading periods, weighted: each period's grade counts by its weight (the what-ifs and the trend too).
  const canvasTotal = enrollment?.estimated ? null : enrollment?.computed_current_score;
  const byPeriod = useMemo(
    () =>
      model && period === 'all' && periods.length && periodsAreWeighted(model.groups, model.items, weighted, periods, canvasTotal)
        ? periodWeighting(model.items, periods)
        : undefined,
    [model, period, periods, weighted, canvasTotal],
  );
  const hasWhatIf = Object.keys(overrides).length > 0;
  const real = useMemo(() => (model ? computeGrade(model.groups, model.items, { weighted, periods: byPeriod }) : null), [model, weighted, byPeriod]);
  const whatIf = useMemo(
    () => (model && hasWhatIf ? computeGrade(model.groups, model.items, { weighted, overrides, periods: byPeriod }) : null),
    [model, weighted, overrides, hasWhatIf, byPeriod],
  );
  const trend = useMemo<TrendDatum[]>(
    () =>
      model
        ? gradeTrend(model.groups, model.items, weighted, byPeriod).map((p) => ({
            name: p.item.name,
            running: p.running,
            score: p.item.score ?? 0,
            points: p.item.points,
            date: p.item.gradedAt ?? p.item.dueAt,
          }))
        : [],
    [model, weighted, byPeriod],
  );
  const shares = useMemo(() => (model ? groupShares(model.groups, model.items, weighted) : null), [model, weighted]);

  const picker =
    periods.length > 0 ? (
      <PeriodPicker
        periods={periods}
        value={period}
        allowAll={allPeriodsAllowed}
        onChange={(p) => {
          setChosenPeriod(p);
          setOverrides({});
          setOpenId(null);
        }}
      />
    ) : null;

  if (groupsQ.error) return <ErrorMessage error={groupsQ.error} onRetry={groupsQ.refetch} />;
  if (!model || !real || !shares || !course.data) return <Spinner />;
  if (model.items.length === 0)
    return (
      <div className="space-y-6">
        {picker}
        <EmptyState>{periodId != null ? t('No graded assignments in this grading period yet.') : t('No graded assignments in this course yet.')}</EmptyState>
      </div>
    );

  const kind = (id: number): Exclude<Filter, 'all'> => {
    const item = model.items.find((i) => i.id === id)!;
    if (item.score != null && !item.pending) return 'graded';
    return byId.get(id)?.submission?.missing ? 'missing' : 'pending';
  };
  const counts = { graded: 0, missing: 0, pending: 0 };
  for (const i of model.items) if (!i.excused && !i.omitted) counts[kind(i.id)]++;

  const setScore = (id: number, raw: string) =>
    setOverrides((o) => {
      const next = { ...o };
      if (raw.trim() === '' || Number.isNaN(Number(raw))) delete next[id];
      else next[id] = Math.max(0, Number(raw));
      return next;
    });

  const hasStats = !lettersOnly && [...byId.values()].some((a) => a.score_statistics);
  const newKind = (id: number) => {
    const a = byId.get(id);
    return a ? kindOf(a) : null;
  };
  const isUnread = (id: number) => newKind(id) != null;
  const unreadIn = (f: Filter) => model.items.some((i) => (f === 'all' || kind(i.id) === f) && isUnread(i.id));
  const filters: { key: Filter; label: string; n: number }[] = [
    { key: 'all', label: t('All'), n: model.items.length },
    { key: 'graded', label: t('Graded'), n: counts.graded },
    { key: 'missing', label: t('Missing'), n: counts.missing },
    { key: 'pending', label: t('Not graded yet'), n: counts.pending },
  ];
  // The what-if column works out totals: none when the total is hidden. Its cells stay (empty, no width) so the last one
  // still carries the row's rounded right edge.
  // Grades area: a letters-only course's what-if picks a letter, so it needs the scheme; it shows no % column.
  const showWhatIf = !totalHidden && (!lettersOnly || !!scheme);
  const columns = (hasStats ? 7 : 6) - (lettersOnly ? 1 : 0);
  const letter = (n: number | null | undefined) => letterFor(n, scheme);
  /** A what-if letter: the middle of its range, in points. */
  const setLetter = (id: number, points: number, name: string) =>
    setOverrides((o) => {
      const next = { ...o };
      const mid = letterMidpoint(name, scheme);
      if (!name || mid == null || points <= 0) delete next[id];
      else next[id] = mid * points;
      return next;
    });
  const chosenLetter = (id: number) => (overrides[id] == null ? '' : (letter((overrides[id]! / (model.items.find((i) => i.id === id)?.points || 1)) * 100) ?? ''));
  const toggle = (id: number) => setOpenId((o) => (o === id ? null : id));
  // A click anywhere on the row opens it, except on what does something of its own (the what-if box, a link).
  const onRowClick = (id: number) => (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('input, a, button')) return;
    toggle(id);
  };
  const input = `px-2 py-1 placeholder:text-faint ${fieldClass}`;

  return (
    <div className="space-y-6">
      {picker}
      {/* The grade over time, with the headline numbers beside it */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={t('Grade over time')} className="flex flex-col lg:col-span-2">
          <p className="-mt-2 mb-2 text-xs text-muted">{t('Your current grade over time: it changes on the day each assignment is graded.')}</p>
          {totalHidden ? (
            <EmptyState>{t('Your teacher hides the course total, so there is no grade over time to show.')}</EmptyState>
          ) : lettersOnly ? (
            <EmptyState>{t('This course shows letter grades only, so there is no grade over time to show.')}</EmptyState>
          ) : trend.length < 2 ? (
            <EmptyState>{t('Not enough graded work yet to show a trend.')}</EmptyState>
          ) : (
            <GradeTrendChart data={trend} />
          )}
        </Card>

        <div className="flex flex-col gap-6">
          <CourseGradeCard course={course.data} groups={groups} canvasGrade={canvasGrade} periods={byPeriod} scheme={scheme} />
          <Card title={t('Work status')}>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                [t('Graded'), counts.graded],
                [t('Missing'), counts.missing],
                [t('Not graded'), counts.pending],
              ].map(([k, v]) => (
                <div key={k}>
                  <dd className="text-2xl font-semibold">{v}</dd>
                  <dt className="text-xs text-muted">{k}</dt>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>

      {/* Assignments + what-if */}
      <Card
        title={t('Assignments')}
        action={
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('Filter assignments')}>
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={pillClass(filter === f.key)}
              >
                {f.label} · {f.n}
                {unreadIn(f.key) && (
                  <span className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${filter === f.key ? 'bg-white' : 'bg-accent-600 dark:bg-accent-400'}`} title={t('New feedback')}>
                    <span className="sr-only">{t('New feedback')}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        }
      >
        {whatIf && (
          <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent-200 bg-accent-50 px-3 py-2 text-sm dark:border-accent-900 dark:bg-accent-950">
            {lettersOnly ? (
              <span>
                <strong>{t('What-if:')}</strong> {t('current')} <strong>{letter(whatIf.current) ?? '—'}</strong>
                {' · '}{t('if the rest were zero')} <strong>{letter(whatIf.final) ?? '—'}</strong>
              </span>
            ) : (
              <span>
                <strong>{t('What-if:')}</strong> {t('current')} <strong>{pct(whatIf.current)}</strong>
                {letter(whatIf.current) && <strong> ({letter(whatIf.current)})</strong>}
                {whatIf.current != null && real.current != null && <span className="text-muted"> ({t('{delta} vs now', { delta: sign(whatIf.current - real.current) })})</span>}
                {' · '}{t('if the rest were zero')} <strong>{pct(whatIf.final)}</strong>
                {letter(whatIf.final) && <strong> ({letter(whatIf.final)})</strong>}
              </span>
            )}
            <button type="button" onClick={() => setOverrides({})} className={buttonClass('secondary', 'xs')}>
              {t('Reset what-ifs')}
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          {/* Separate borders (none between cells): table cells only take rounded corners that way. */}
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">{t('Assignment')}</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">{t('Due')}</th>
                <th className="px-3 py-2 font-medium">{t('Status')}</th>
                <th className="px-3 py-2 text-right font-medium">{lettersOnly ? t('Grade') : t('Score')}</th>
                {!lettersOnly && <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">%</th>}
                {hasStats && <th className="hidden px-3 py-2 text-right font-medium lg:table-cell">{t('Class median')}</th>}
                <th className={`${showWhatIf ? 'px-3' : 'w-0 px-0'} py-2 text-right font-medium`}>{showWhatIf && (lettersOnly ? t('What-if (letter)') : t('What-if (points)'))}</th>
              </tr>
            </thead>
            {model.groups.map((g) => {
              const rows = model.items
                .filter((i) => i.groupId === g.id && (filter === 'all' || kind(i.id) === filter))
                .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9') || a.id - b.id);
              // Every category shows in the full list, empty ones too (they still carry their share of the grade);
              // a filter shows only the ones with something in it.
              const empty = !model.items.some((i) => i.groupId === g.id);
              if (rows.length === 0 && !(filter === 'all' && empty)) return null;
              const dropped = real.groups[g.id].current.dropped;
              const groupNow = real.groups[g.id].current.pct;
              return (
                <tbody key={g.id}>
                  <tr>
                    <th colSpan={columns} className="px-0 pb-1 pt-4 text-left font-normal">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-fill px-3 py-1.5 text-xs text-muted">
                        <span className="font-semibold uppercase tracking-wide">{g.name}</span>
                        <span className="tabular-nums">
                          <span className="font-semibold text-label">{t('{value} of the grade', { value: share(shares.get(g.id) ?? 0) })}</span>
                          {groupNow != null && !lettersOnly && ` · ${t('you have {value}', { value: pct(groupNow) })}`}
                        </span>
                      </div>
                    </th>
                  </tr>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={columns} className="px-3 py-2 text-muted">
                        {t('Nothing in this category yet.')}
                      </td>
                    </tr>
                  )}
                  {rows.map((i, n) => {
                    const a = byId.get(i.id);
                    const st = rowStatus(a, i.score != null && !i.pending);
                    const isDropped = dropped.includes(i.id);
                    const stats = a?.score_statistics;
                    const isOpen = openId === i.id && !!a;
                    const kind = newKind(i.id);
                    const fresh = kind != null;
                    // A line between rows, but not above the first one, the open one or the one just after an open panel.
                    const divider = n > 0 && !isOpen && rows[n - 1].id !== openId;
                    // The background goes on the cells (not the row) so the outer corners of the open row and of a hovered
                    // one can be rounded. The lines above and below a hovered row go away so they don't cut across its
                    // rounded ends.
                    const cell = (more: string) =>
                      `${more} ${
                        isOpen
                          ? `border-t ${OPEN_BORDER.t}`
                          : divider
                            ? 'border-t border-t-separator group-hover/row:border-t-transparent [tr:hover+tr>&]:border-t-transparent'
                            : ''
                      } ${
                        isOpen ? OPEN_BG : a ? 'group-hover/row:bg-fill' : ''
                      }`;
                    return (
                      <Fragment key={i.id}>
                      <tr
                        onClick={a ? onRowClick(i.id) : undefined}
                        className={`group/row ${i.excused || i.omitted ? 'text-muted' : ''} ${a ? 'cursor-pointer' : ''}`}
                      >
                        <td className={cell(`border-l px-3 py-2 ${isOpen ? `rounded-tl-lg ${OPEN_BORDER.l}` : 'rounded-l-lg border-l-transparent'}`)}>
                          {/* One centered row, so the tags line up with the name whatever the arrow icon does to the text baseline. */}
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {a ? (
                            // The arrow (like the rest of the row) opens the preview; the name is a link to the assignment.
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={`grade-details-${i.id}`}
                                aria-label={i.name}
                                onClick={() => toggle(i.id)}
                                className="-m-1 grid place-items-center rounded-sm p-1"
                              >
                                <Disclosure open={isOpen} className="h-3.5 w-3.5" />
                              </button>
                              {fresh && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400" />}
                              <Link to={`/courses/${courseId}/assignments/${a.id}`} className="text-left font-medium hover:underline">
                                {i.name}
                              </Link>
                            </span>
                          ) : (
                            <span className="font-medium">{i.name}</span>
                          )}
                          {kind && a && <NewLabels courseId={courseId} assignment={a} kind={kind} />}
                          {isDropped && <span className={chipClass}>{t('dropped')}</span>}
                          {i.omitted && <span className={chipClass}>{t('not in final grade')}</span>}
                          </div>
                        </td>
                        <td className={cell('hidden whitespace-nowrap px-3 py-2 text-muted md:table-cell')}>{i.dueAt ? formatDay(i.dueAt) : '—'}</td>
                        <td className={cell('px-3 py-2')}>
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${st.className}`}>{st.label}</span>
                        </td>
                        {lettersOnly ? (
                          <td className={cell('whitespace-nowrap px-3 py-2 text-right font-medium')}>{(a && submissionLetter(a, scheme)) ?? (i.score != null && i.points > 0 ? letter((i.score / i.points) * 100) : null) ?? '—'}</td>
                        ) : (
                          <>
                            <td className={cell('whitespace-nowrap px-3 py-2 text-right tabular-nums')}>
                              {i.score != null ? pts(i.score) : '—'} / {pts(i.points)}
                              {/* Grades area: a letter-graded assignment shows Canvas's letter too. */}
                              {a && i.score != null && ['letter_grade', 'gpa_scale'].includes(a.grading_type ?? '') && a.submission?.grade && <span className="ml-1 text-xs text-muted">({a.submission.grade})</span>}
                            </td>
                            <td className={cell('hidden px-3 py-2 text-right font-medium tabular-nums sm:table-cell')}>{i.score != null && i.points > 0 ? pct((i.score / i.points) * 100, 0) : '—'}</td>
                          </>
                        )}
                        {hasStats && (
                          <td className={cell('hidden whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted lg:table-cell')}>
                            {stats ? (
                              <>
                                {pts(stats.median)}
                                {i.score != null && <span className="ml-1 text-xs">({sign(i.score - stats.median)})</span>}
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                        )}
                        <td className={cell(`border-r ${showWhatIf ? 'px-3' : 'w-0 px-0'} py-2 text-right ${isOpen ? `rounded-tr-lg ${OPEN_BORDER.r}` : 'rounded-r-lg border-r-transparent'}`)}>
                          {showWhatIf && lettersOnly && (
                            <select
                              aria-label={t('What-if letter for {name}', { name: i.name })}
                              value={chosenLetter(i.id)}
                              disabled={i.excused || i.omitted || i.points <= 0}
                              onChange={(e) => setLetter(i.id, i.points, e.target.value)}
                              className={`${input} w-20 disabled:opacity-40`}
                            >
                              <option value="">—</option>
                              {(scheme ?? []).map((r) => (
                                <option key={r.name} value={r.name}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          )}
                          {showWhatIf && !lettersOnly && <input
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            aria-label={t('What-if score for {name}', { name: i.name })}
                            placeholder={i.score != null ? pts(i.score) : '—'}
                            value={overrides[i.id] ?? ''}
                            disabled={i.excused || i.omitted}
                            onChange={(e) => setScore(i.id, e.target.value)}
                            className={`${input} w-20 text-right tabular-nums disabled:opacity-40`}
                          />}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr id={`grade-details-${i.id}`}>
                          <td colSpan={columns} className={`${OPEN_BG} rounded-b-lg border-x border-b p-0 ${OPEN_BORDER.l} ${OPEN_BORDER.r} ${OPEN_BORDER.b}`}>
                            <GradeRowDetails courseId={courseId} assignment={a} />
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
        {showWhatIf && <p className="mt-3 text-xs text-muted">
          {t('What-if scores are only for planning: they never leave this page. Totals are calculated the way Canvas does it (group weights and drop rules included).')}
          {lettersOnly && ` ${t('With letter grades only, each letter counts as the middle of its range.')}`}
        </p>}
      </Card>
    </div>
  );
}

/**
 * The open row and its panel: one background, lighter than the card in dark mode (raised, not a hole punched through
 * it) and the page's gray in light mode. Opaque, so the fade band at the panel's foot can blend into it.
 */
const OPEN_BG = 'bg-surface-2';
/**
 * Its outline, the cards' edge (none in light mode, where the gray panel on the white card is enough). Per side
 * (a row line's color must not tint the cell's other sides); every row's first and last cells carry a transparent side
 * border so opening a row does not shift the columns.
 */
const OPEN_BORDER = {
  t: 'border-t-edge',
  r: 'border-r-edge',
  b: 'border-b-edge',
  l: 'border-l-edge',
};


/** Grades area: which grading period the screen shows ("All grading periods" when the course allows that total). */
function PeriodPicker({ periods, value, allowAll, onChange }: { periods: GradingPeriod[]; value: number | 'all'; allowAll: boolean; onChange: (p: number | 'all') => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">{t('Grading period')}</span>
      <select
        value={String(value)}
        onChange={(e) => onChange(e.target.value === 'all' ? 'all' : Number(e.target.value))}
        className={`px-2 py-1 ${fieldClass}`}
      >
        {allowAll && <option value="all">{t('All grading periods')}</option>}
        {periods.map((p) => (
          <option key={p.id} value={p.id}>
            {p.is_closed ? t('{title} (closed)', { title: p.title }) : p.title}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "New grade", "New feedback" (comments) or both, beside an assignment's name. */
function NewLabels({ courseId, assignment, kind }: { courseId: number; assignment: Assignment; kind: NewFeedbackKind }) {
  return (
    <span className="inline-flex gap-1">
      {kind.grade === undefined && kind.canvas ? (
        <ResolvedGradeLabel courseId={courseId} assignmentId={assignment.id} canvas={kind.canvas} />
      ) : (
        kind.grade && <NewPill small dot={false}>{t('New grade')}</NewPill>
      )}
      {kind.comments && <NewPill small dot={false}>{t('New feedback')}</NewPill>}
    </span>
  );
}

/** Graded and with unread comments: whether the grade is new too takes the comments' times (one request, cached for the row's panel). */
function ResolvedGradeLabel({ courseId, assignmentId, canvas }: { courseId: number; assignmentId: number; canvas: NonNullable<NewFeedbackKind['canvas']> }) {
  const { user } = useAuth();
  const full = useMySubmission(courseId, assignmentId);
  return resolveNewGrade(full.data, user?.id, canvas) ? <NewPill small dot={false}>{t('New grade')}</NewPill> : null;
}

/** The height of the band at the foot of an opened row (h-16). */
const BAND_PX = 64;
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * Makes every control in `box` that is cut off, or that sits under the band over its bottom `band` px, inert: Tab
 * skips it and nothing can click it, since it cannot be seen. Checked again whenever the box or what is in it changes
 * (the reply box appears once the submission has loaded, comments arrive, the window is resized).
 */
function useInertBelow(box: RefObject<HTMLElement | null>, band: number) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const cutoff = el.getBoundingClientRect().bottom - band;
      for (const c of el.querySelectorAll<HTMLElement>(FOCUSABLE)) {
        if (c.hasAttribute('data-band')) continue;
        c.inert = c.getBoundingClientRect().bottom > cutoff + 1;
      }
    };
    const sizes = new ResizeObserver(update);
    sizes.observe(el);
    for (const child of el.children) sizes.observe(child);
    const changes = new MutationObserver(update);
    changes.observe(el, { childList: true, subtree: true });
    update();
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, [box, band]);
}

/**
 * An assignment opened on its row: your submission and the feedback on it, side by side, in a box of limited height,
 * and the way to the full assignment. The box does not scroll: what does not fit is cut off, and the rest is on the
 * assignment's page. Every panel ends the same way: a band at the bottom that fades the content out and is the link
 * ("View assignment" at its foot). The box keeps the band's height free under its content, so when everything fits
 * the band covers only that empty space (nothing is faded or made unclickable, the reply button included); when it does
 * not, the band lies over the cut-off part. The reply box (with a token) is always there, even where it is cut off,
 * but then inert (useInertBelow): nothing hidden under the band or below it can be clicked or tabbed to.
 * Opening it marks the feedback read.
 */
function GradeRowDetails({ courseId, assignment: a }: { courseId: number; assignment: Assignment }) {
  const { source } = useAuth();
  const submission = useMySubmission(courseId, a.id);
  const { sub, newGrade, newCommentIds } = useOpenFeedback(courseId, a.id, submission, a.submission);
  const to = `/courses/${courseId}/assignments/${a.id}`;
  const box = useRef<HTMLDivElement>(null);
  useInertBelow(box, BAND_PX);
  return (
    // w-0 min-w-full: as wide as the table, without widening its columns (they would shift when a row opens).
    <div className="w-0 min-w-full">
      {/* pb-16: room for the band (h-16) under content that fits. overflow-clip, not hidden: a clipped box cannot be
          scrolled at all (not by focus, a drag that selects text, or a script), so what is cut off never slides up into
          view under the band. */}
      <div ref={box} className="relative max-h-[28rem] overflow-clip px-3 pb-16 pt-1">
        <div className="grid items-start gap-3 md:grid-cols-2">
          <SubmissionCard assignment={a} submission={submission} sub={sub} newGrade={newGrade} />
          <FeedbackCard
            courseId={courseId}
            assignmentId={a.id}
            comments={sub?.submission_comments ?? []}
            newCommentIds={newCommentIds}
            readOnly={source === 'extension'}
            onSent={submission.refetch}
          />
        </div>
        {/* Hover darkens the band in both themes. */}
        <Link
          to={to}
          data-band
          className="absolute inset-x-0 bottom-0 flex h-16 items-end justify-center rounded-b-lg bg-linear-to-t from-surface-2 from-40% to-transparent pb-2.5 text-sm font-medium text-accent-600 hover:brightness-95 dark:text-accent-400 dark:hover:brightness-75"
        >
          {t('View assignment')}
        </Link>
      </div>
    </div>
  );
}
