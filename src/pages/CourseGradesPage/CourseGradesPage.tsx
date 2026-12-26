import { Fragment, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { usePhone } from '../../hooks/usePhone';
import type { Assignment } from '../../api/types';
import { CourseGradeCard } from '../../components/GradeCard';
import type { TrendDatum } from '../../components/GradeTrendChart';
import { Select } from '../../components/Select';
import { BackLink, buttonClass, Card, chipClass, EmptyState, ErrorMessage, FailedLine, Spinner, fieldClass, stackClass } from '../../components/ui';
import { Disclosure } from '../../components/icons';
import { useAuth } from '../../context/AuthContext';
import { useAssignmentGroups, useCourse, useGradingPeriods, useGradingStandard, usePeriodGrades } from '../../hooks/useCanvasData';
import { useNewFeedbackKind } from '../../hooks/useReadState';
import { assignmentTone, FADED_NAME, isDone, TONE_CLASSES } from '../../lib/assignmentState';
import { startFeedbackRecord } from '../../lib/feedback';
import { loadFailure } from '../../lib/loadFailure';
import { computeGrade, defaultPeriod, gradeTrend, groupShares, periodsAreWeighted, periodWeighting, toModel } from '../../lib/grades';
import { formatDifference, formatDue, formatGradeText, formatNumber, formatPercent, formatPoints } from '../../lib/format';
import { fillScoresFromLetters, letterFor, letterMidpoint, lettersOnly as isLettersOnly, schemeFor, submissionLetter } from '../../lib/letterGrades';
import { t, tc } from '../../i18n';
import { GradeFilter, type Filter, type FilterOption } from './GradeFilter';
import { GradeLinks, gradesView } from './GradeLinks';
import { NewLabels } from '../../components/NewLabels';
import { GradeRowDetails } from './GradeRowDetails';
import { PeriodPicker } from './PeriodPicker';
import { ScoreInput } from '../../components/ScoreInput';
import { TrendCard, WorkStatusCard } from './SummaryCards';

// Per-course grades: how the grade has moved, with the grade card (current grade, estimated class percentile and the
// class's low / mean / median / high) and the work status beside it, then every assignment by category (each with its
// share of the grade, empty ones too) with a what-if calculator. All the maths lives in lib/grades.ts. An assignment
// with feedback not looked at yet has a dot and says what is new: "New grade", "New feedback" (comments) or both.
// Clicking its row opens your submission and the feedback on it below the row (which marks it read, as opening the
// assignment does); the open row and its panel share one lighter background so they read as one raised piece.
// On a phone the tab opens on the grade card with links to the rest (GradeLinks.tsx).

const pct = formatPercent;
const pts = formatPoints;
/** A share of the grade: whole numbers as they are, anything else to one decimal. */
const share = (n: number) => `${formatNumber(n, Number.isInteger(n) ? 0 : 1)}%`;
const sign = formatDifference;

function rowStatus(a: Assignment | undefined, graded: boolean): { label: string; className: string } {
  const s = a?.submission;
  // Same colors as the calendar and every other assignment list (lib/assignmentState.ts).
  const className = TONE_CLASSES[graded ? 'done' : a ? assignmentTone(a) : 'todo'];
  if (s?.excused) return { label: t('Excused'), className };
  if (graded) return { label: s?.late ? t('Graded · late') : t('Graded'), className };
  if (s?.missing) return { label: t('Missing'), className };
  if (s?.workflow_state === 'submitted' || s?.workflow_state === 'pending_review') return { label: s.late ? t('Submitted (late)') : t('Submitted'), className };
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
  const periods = (periodsQ.error && !loadFailure(periodsQ.error) ? null : periodsQ.data) ?? [];
  const periodsFailed = !periodsQ.data && loadFailure(periodsQ.error);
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
  const phone = usePhone();
  const navigate = useNavigate();
  const [params] = useSearchParams();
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

  // A phone's screens inside this tab are in the address (?view=), so Back works.
  const view = phone ? gradesView(params.get('view')) : null;
  const picker =
    periods.length > 0 ? (
      <PeriodPicker
        periods={periods}
        value={period}
        allowAll={allPeriodsAllowed}
        bare={phone}
        onChange={(p) => {
          setChosenPeriod(p);
          setOverrides({});
          setOpenId(null);
        }}
      />
    ) : null;

  // On a phone the grade card has it beside its title; on a screen inside this tab, the way back is on the same line.
  const top = view ? (
    <div className="flex items-center justify-between gap-3">
      <span className="shrink-0">
        <BackLink to={`/courses/${courseId}/grades`}>{t('Grades')}</BackLink>
      </span>
      {picker}
    </div>
  ) : (
    picker
  );

  if (groupsQ.error) return <ErrorMessage error={groupsQ.error} onRetry={groupsQ.refetch} />;
  if (!model || !real || !shares || !course.data) return <Spinner />;
  if (model.items.length === 0) {
    const empty = <EmptyState>{periodId != null ? t('No graded assignments in this grading period yet.') : t('No graded assignments in this course yet.')}</EmptyState>;
    // On a phone the period stays where the grade card has it (GradeCard.tsx), on the title's line.
    if (phone && picker && !view)
      return (
        <Card title={t('Current grade')} action={<div className="-my-1.5 max-w-3/5 shrink-0">{picker}</div>}>
          {empty}
        </Card>
      );
    return (
      <div className={stackClass}>
        {top}
        {empty}
      </div>
    );
  }

  const kind = (id: number): Exclude<Filter, 'all'> => {
    const item = model.items.find((i) => i.id === id)!;
    if (item.score != null && !item.pending) return 'graded';
    return byId.get(id)?.submission?.missing ? 'missing' : 'pending';
  };
  const counts = { graded: 0, missing: 0, pending: 0 };
  for (const i of model.items) if (!i.excused && !i.omitted) counts[kind(i.id)]++;

  const setScore = (id: number, score: number | null) =>
    setOverrides((o) => {
      const next = { ...o };
      if (score === null) delete next[id];
      else next[id] = score;
      return next;
    });

  const hasStats = !lettersOnly && [...byId.values()].some((a) => a.score_statistics);
  const newKind = (id: number) => {
    const a = byId.get(id);
    return a ? kindOf(a) : null;
  };
  const isUnread = (id: number) => newKind(id) != null;
  const unreadIn = (f: Filter) => model.items.some((i) => (f === 'all' || kind(i.id) === f) && isUnread(i.id));
  const filters: FilterOption[] = [
    { key: 'all', label: t('All'), n: model.items.length, unread: unreadIn('all') },
    { key: 'graded', label: tc('Graded', 'many'), n: counts.graded, unread: unreadIn('graded') },
    { key: 'missing', label: tc('Missing', 'many'), n: counts.missing, unread: unreadIn('missing') },
    { key: 'pending', label: t('Not graded'), n: counts.pending, unread: unreadIn('pending') },
  ];
  // No what-if on a phone, where it leaves the names no room. The what-if column works out totals: none when the total is hidden. Its cells stay (empty, no width) so the last one
  // still carries the row's rounded right edge.
  // Grades area: a letters-only course's what-if picks a letter, so it needs the scheme; it shows no % column.
  const showWhatIf = !phone && !totalHidden && (!lettersOnly || !!scheme);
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
    if (phone) navigate(`/courses/${courseId}/assignments/${id}`);
    else toggle(id);
  };
  const input = `px-2 py-1 placeholder:text-faint ${fieldClass}`;

  const unread = model.items.some((i) => isUnread(i.id));
  const trendCard = <TrendCard data={trend} totalHidden={totalHidden} lettersOnly={lettersOnly} />;
  const statusCard = <WorkStatusCard counts={counts} />;
  const gradeCard = <CourseGradeCard course={course.data} groups={groups} canvasGrade={canvasGrade} periods={byPeriod} scheme={scheme} action={phone && picker}>
      {periodsFailed && (
        <FailedLine error={periodsFailed} onRetry={periodsQ.refetch} className="mb-3">
          {t('Couldn’t load the grading periods, so this may not be your grade for the current one.')}
        </FailedLine>
      )}
    </CourseGradeCard>;
  // Assignments + what-if
  const assignmentsCard = (
      <Card
        title={t('Assignments')}
        action={<GradeFilter options={filters} value={filter} onPick={setFilter} />}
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
            {/* On a phone the names and scores speak for themselves; the headings are for a screen reader, and take no room. */}
            <thead className="text-left text-xs text-muted max-md:[&_th]:p-0">
              <tr>
                <th className="px-3 py-2 font-medium"><span className="max-md:sr-only">{t('Assignment')}</span></th>
                {/* Under 1024 px, next to the sidebar, there is no room for this column nor the next: the date goes under the name, the status beside it. */}
                <th className="hidden px-3 py-2 font-medium lg:table-cell">{t('Due')}</th>
                {/* On a phone the status goes under the assignment's name instead, so the table fits without scrolling sideways. */}
                <th className="hidden px-3 py-2 font-medium sm:max-md:table-cell lg:table-cell"><span className="max-md:sr-only">{t('Status')}</span></th>
                <th className="px-3 py-2 text-right font-medium"><span className="max-md:sr-only">{lettersOnly ? t('Grade') : t('Score')}</span></th>
                {!lettersOnly && <th className="hidden px-3 py-2 text-right font-medium sm:table-cell"><span className="max-md:sr-only">%</span></th>}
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
                <tbody key={g.id} className="group/kind">
                  <tr>
                    <th colSpan={columns} className="px-0 pb-1 pt-4 text-left font-normal max-md:group-first-of-type/kind:pt-0">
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
                          {/* Under 1024 px a tag with no room beside the name goes under the name, not under the arrow. */}
                          <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${a ? 'md:max-lg:pl-5' : ''}`}>
                          {a ? (
                            // The arrow (like the rest of the row) opens the preview; the name is a link to the assignment.
                            // On a phone the whole row goes there.
                            <span className="inline-flex items-center gap-1.5 md:max-lg:-ml-5">
                              {!phone && <button
                                type="button"
                                aria-expanded={isOpen}
                                aria-controls={`grade-details-${i.id}`}
                                aria-label={i.name}
                                onClick={() => toggle(i.id)}
                                className="-m-1 grid place-items-center rounded-sm p-1"
                              >
                                <Disclosure open={isOpen} className="h-3.5 w-3.5" />
                              </button>}
                              {fresh && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-accent-600 dark:bg-accent-400" />}
                              <Link to={`/courses/${courseId}/assignments/${a.id}`} className={`text-left hover:underline ${isDone(a) ? FADED_NAME : 'font-medium'}`}>
                                {i.name}
                              </Link>
                            </span>
                          ) : (
                            <span className="font-medium">{i.name}</span>
                          )}
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs sm:max-md:hidden lg:hidden ${st.className}`}>{st.label}</span>
                          {kind && a && <NewLabels courseId={courseId} assignment={a} kind={kind} />}
                          {isDropped && <span className={chipClass}>{t('dropped')}</span>}
                          {i.omitted && <span className={chipClass}>{t('not in final grade')}</span>}
                          </div>
                          {i.dueAt && <p className={`mt-0.5 hidden text-xs text-muted md:block lg:hidden ${a ? 'pl-5' : ''}`}>{formatDue(i.dueAt)}</p>}
                        </td>
                        <td className={cell('hidden whitespace-nowrap px-3 py-2 text-muted lg:table-cell')}>{i.dueAt ? formatDue(i.dueAt) : '—'}</td>
                        <td className={cell('hidden px-3 py-2 sm:max-md:table-cell lg:table-cell')}>
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${st.className}`}>{st.label}</span>
                        </td>
                        {lettersOnly ? (
                          <td className={cell('whitespace-nowrap px-3 py-2 text-right font-medium')}>{(a && submissionLetter(a, scheme)) ?? (i.score != null && i.points > 0 ? letter((i.score / i.points) * 100) : null) ?? '—'}</td>
                        ) : (
                          <>
                            <td className={cell('whitespace-nowrap px-3 py-2 text-right tabular-nums')}>
                              {i.score != null ? pts(i.score) : '—'} / {pts(i.points)}
                              {/* Grades area: a letter-graded assignment shows Canvas's letter too. */}
                              {a && i.score != null && ['letter_grade', 'gpa_scale'].includes(a.grading_type ?? '') && a.submission?.grade && <span className="ml-1 text-xs text-muted">({formatGradeText(a.submission.grade)})</span>}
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
                            <Select
                              label={t('What-if letter for {name}', { name: i.name })}
                              size="sm"
                              className="w-16 sm:w-20"
                              value={chosenLetter(i.id)}
                              disabled={i.excused || i.omitted || i.points <= 0}
                              onChange={(name) => setLetter(i.id, i.points, name)}
                              options={[{ value: '', label: '—' }, ...(scheme ?? []).map((r) => ({ value: r.name, label: r.name }))]}
                            />
                          )}
                          {showWhatIf && !lettersOnly && <ScoreInput
                            label={t('What-if score for {name}', { name: i.name })}
                            placeholder={i.score != null ? pts(i.score) : '—'}
                            value={overrides[i.id] ?? null}
                            disabled={i.excused || i.omitted}
                            onChange={(score) => setScore(i.id, score)}
                            className={`${input} w-16 text-right tabular-nums disabled:opacity-40 sm:w-20`}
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
  );

  // On a phone: the grade first, then links to the rest, each a screen of its own.
  if (phone)
    return (
      <div className={stackClass}>
        {view && top}
        {!view && gradeCard}
        {!view && <GradeLinks unread={unread} />}
        {view === 'status' && statusCard}
        {view === 'trend' && trendCard}
        {view === 'assignments' && assignmentsCard}
      </div>
    );

  return (
    <div className={stackClass}>
      {picker}
      {/* The grade over time, with the headline numbers beside it */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {trendCard}
        {/* Beside the chart, or side by side under it. */}
        <div className="grid grid-cols-1 gap-6 md:max-lg:grid-cols-2 lg:content-start">
          {gradeCard}
          {statusCard}
        </div>
      </div>
      {assignmentsCard}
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
