import { useMemo, type ReactNode } from 'react';
import type { AssignmentGroup, Course, GradingSchemeRow } from '../api/types';
import { classGradeEstimate, computeGrade, toModel, type FullStats, type PeriodWeighting } from '../lib/grades';
import { letterFloor, letterFor, lettersOnly as isLettersOnly } from '../lib/letterGrades';
import { t } from '../i18n';
import { formatDifference, formatPercent } from '../lib/format';
import { cardClass } from './ui';

// The grade card: a score inside a ring, with the class's low, mean, median and high on a track below it. One
// assignment's version is in AssignmentFeedback (points); CourseGradeCard is the whole course's (percent, the class
// figures estimated from each assignment's statistics, and your estimated percentile), on the Grades screen. MiniRing
// is the small ring of the sidebar and the dashboard.

const pct = formatPercent;
const sign = formatDifference;

/** The soft shadow ahead of a ring's end on its second lap: a few faint arcs, each a little shorter than the last. */
const SHADOW = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1];

/**
 * A ring filled to `share` (1 = once around), for every ring in the app; inside an <svg> turned so it starts at the
 * top. Past 100% it goes round again over itself, as Apple Watch's activity rings do: the end casts a shadow on the lap
 * under it, so 110% does not look like 10% or like a full ring. `color` fills it; the accent color otherwise.
 */
function RingFill({ center, r, width, share, color }: { center: number; r: number; width: number; share: number; color?: string }) {
  const around = 2 * Math.PI * r;
  const turn = (length: number) => (length / around) * 360;
  // `length` of the ring from `from`, both along it. Turned into place rather than offset: a dash stops at the path's end.
  const arc = (from: number, length: number) => ({
    cx: center,
    cy: center,
    r,
    fill: 'none',
    strokeWidth: width,
    strokeLinecap: 'round' as const,
    strokeDasharray: `${length} ${around}`,
    transform: `rotate(${turn(from)} ${center} ${center})`,
  });
  const paint = color ? { style: { stroke: color } } : { className: 'stroke-accent-600 dark:stroke-accent-400' };
  if (!(share > 0)) return null; // a round cap would leave a dot
  if (share <= 1) return <circle {...arc(0, share * around)} {...paint} />;
  const end = (share % 1) * around;
  return (
    <>
      <circle cx={center} cy={center} r={r} fill="none" strokeWidth={width} {...paint} />
      <g data-overlap stroke="#000" strokeOpacity={0.08}>
        {SHADOW.map((k) => (
          <circle key={k} {...arc(end, width * 1.3 * k)} />
        ))}
      </g>
      <circle {...arc(end - width, width)} {...paint} />
    </>
  );
}

/** A value inside a ring filled to `share` (1 = full; more goes round again), with whatever goes beside it. `column`: it is in
 * a narrow column of Grades. Just over 1024 px a smaller ring leaves room for a long word; on a tablet, in half the width, it goes under the ring. */
export function ScoreRing({ share, value, unit, column, children }: { share: number; value: string; unit?: string; column?: boolean; children?: ReactNode }) {
  const r = 52;
  const big = value.length > 4 ? 'text-2xl' : 'text-3xl';
  return (
    <div className={`flex items-center gap-5 ${column ? 'md:max-lg:flex-col md:max-lg:items-start md:max-lg:gap-3 lg:max-[1100px]:gap-2' : ''}`}>
      <div className={`relative h-32 w-32 shrink-0 ${column ? 'lg:max-[1100px]:h-29 lg:max-[1100px]:w-29' : ''}`}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="8" className="stroke-fill-strong" />
          <RingFill center={60} r={r} width={8} share={share} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`${big} font-semibold tabular-nums`}>{value}</span>
          {unit && <span className="text-xs text-muted">{unit}</span>}
        </div>
      </div>
      {children && <div className="min-w-0 text-sm text-muted">{children}</div>}
    </div>
  );
}

/**
 * A small ring filled to a grade (0 to 100), for lists such as the sidebar (28px) and the dashboard's cards (`large`,
 * 40px); the figure is in its tooltip and for screen readers. `color` (a course's) fills it; the accent color otherwise.
 * No grade yet (null): the empty track. Grades area: `letter` (a letters-only course) shows that letter inside the
 * empty track instead, and no figure anywhere.
 */
export function MiniRing({ score, letter, color, large, className = '' }: { score: number | null; letter?: string | null; color?: string; large?: boolean; className?: string }) {
  const r = 8;
  const lettersOnly = letter !== undefined;
  const share = lettersOnly || score == null ? 0 : score / 100;
  const label = lettersOnly
    ? letter
      ? t('Current grade: {grade}', { grade: letter })
      : t('No grade yet')
    : score == null
      ? t('No grade yet')
      : t('Current grade: {grade}', { grade: pct(score) });
  return (
    <span title={label} className={`relative inline-flex shrink-0 ${className}`}>
      <svg viewBox="0 0 20 20" className={`${large ? 'h-10 w-10' : 'h-7 w-7'} -rotate-90`} aria-hidden="true">
        <circle cx="10" cy="10" r={r} fill="none" strokeWidth="3" className="stroke-fill-strong" />
        <RingFill center={10} r={r} width={3} share={share} color={color} />
      </svg>
      {lettersOnly && letter && (
        <span aria-hidden="true" className={`absolute inset-0 grid place-items-center font-semibold leading-none ${large ? 'text-xs' : 'text-[0.6rem]'}`}>
          {letter.length > 3 ? letter.slice(0, 3) : letter}
        </span>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * The class's low, mean, median and high, like the Canvas app's grade card: a track from 0 to `top` with ticks at both
 * ends and at the low and high, a heavier band between them, a line each at the mean (amber) and the median, and a dot
 * for you.
 */
export function StatsTrack({
  low,
  mean,
  median,
  high,
  you,
  top,
  format,
  compact,
}: {
  low: number;
  mean: number;
  median: number;
  high: number;
  you: number;
  top: number;
  format: (n: number) => string;
  /** A narrow card: the four figures in two columns. */
  compact?: boolean;
}) {
  const end = Math.max(top, high, you);
  const at = (n: number) => `${end > 0 ? Math.min(100, Math.max(0, (n / end) * 100)) : 0}%`;
  const tick = (n: number) => (
    <div className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-faint" style={{ left: at(n) }} />
  );
  return (
    <div className="rounded-lg bg-surface-2 p-4">
      <div
        className="relative mx-1 h-4"
        role="img"
        aria-label={t('Your score {score}; class low {low}, mean {mean}, median {median}, high {high}', { score: format(you), low: format(low), mean: format(mean), median: format(median), high: format(high) })}
      >
        <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-control" />
        <div className="absolute top-1/2 h-1.5 -translate-y-1/2 bg-faint" style={{ left: at(low), right: `calc(100% - ${at(high)})` }} />
        {tick(0)}
        {tick(low)}
        {tick(high)}
        {tick(end)}
        <div className="absolute top-1/2 h-5 w-1 -translate-x-1/2 -translate-y-1/2 bg-label" style={{ left: at(median) }} />
        <div className="absolute top-1/2 h-5 w-1 -translate-x-1/2 -translate-y-1/2 bg-amber-500 dark:bg-amber-400" style={{ left: at(mean) }} />
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-600 ring-2 ring-surface-2 dark:bg-accent-400" style={{ left: at(you) }} />
      </div>
      <div className={`mt-4 gap-x-3 gap-y-1 text-xs tabular-nums text-muted ${compact ? 'grid grid-cols-2' : 'flex flex-wrap justify-between'}`}>
        <span>{t('Low: {n}', { n: format(low) })}</span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-1 bg-amber-500 dark:bg-amber-400" aria-hidden="true" />
          {t('Mean: {n}', { n: format(mean) })}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-1 bg-label" aria-hidden="true" />
          {t('Median: {n}', { n: format(median) })}
        </span>
        <span>{t('High: {n}', { n: format(high) })}</span>
      </div>
    </div>
  );
}

/**
 * A course's grade card: the current grade in a ring (Canvas's own figure when it gave one), your estimated class
 * percentile beside it, and the class's estimated low / mean / median / high below. `groups` (with scores and
 * statistics) is optional: without it the card shows Canvas's grade alone. On the Grades screen.
 */
export function CourseGradeCard({
  course,
  groups,
  canvasGrade,
  periods,
  scheme,
  action,
  children,
}: {
  course: Course;
  groups: AssignmentGroup[] | undefined;
  /** Grades area: Canvas's grade for the grading period shown, in place of the course total. */
  canvasGrade?: { score: number | null; letter: string | null };
  /** Grades area: "All grading periods" with weighted periods. */
  periods?: PeriodWeighting;
  /** Grades area: the course's letter scheme (lib/letterGrades.ts schemeFor), for a letter Canvas did not give. */
  scheme?: GradingSchemeRow[] | null;
  /** On the title's line: the grading period, on a phone. */
  action?: ReactNode;
  /** Under the title: what to know before reading the grade. */
  children?: ReactNode;
}) {
  const weighted = !!course.apply_assignment_group_weights;
  const numbers = useMemo(() => {
    if (!groups) return null;
    const model = toModel(groups);
    const real = computeGrade(model.groups, model.items, { weighted, periods });
    const stats = new Map<number, FullStats>();
    for (const g of groups) for (const a of g.assignments ?? []) if (a.score_statistics) stats.set(a.id, a.score_statistics);
    return { real, estimate: stats.size ? classGradeEstimate(model.groups, model.items, weighted, stats, periods) : null };
  }, [groups, weighted, periods]);

  const enrollment = course.enrollments?.find((e) => e.type === 'student');
  // An estimate (the extension worked it out, Canvas's own total was not seen) is not Canvas's figure.
  const canvasCurrent = canvasGrade ? canvasGrade.score : enrollment?.estimated ? null : (enrollment?.computed_current_score ?? null);
  const rebuilt = numbers?.real.current ?? null;
  const headline = canvasCurrent ?? rebuilt ?? (canvasGrade ? null : enrollment?.computed_current_score) ?? null;
  // Our maths mirrors Canvas, but if it ever disagrees (rules we don't model), say so instead of hiding it.
  const mismatch = canvasCurrent != null && rebuilt != null && Math.abs(canvasCurrent - rebuilt) > 0.6;
  const e = numbers?.estimate;
  const showTrack = e && e.you != null && e.low != null && e.mean != null && e.median != null && e.high != null;
  // Grades area: Canvas's letter when it gave one, else the letter the headline earns in the course's scheme.
  const letter = (canvasGrade ? canvasGrade.letter : enrollment?.computed_current_grade) || letterFor(headline, scheme);
  // Grades area: a letters-only course shows the letter in the ring (filled to that letter's lowest bound), no figures.
  const lettersOnly = isLettersOnly(course);

  const body = lettersOnly ? (
    <ScoreRing column share={letterFloor(letter, scheme) ?? 0} value={letter || '—'}>
      <p>{letter ? t('graded work only') : t('No grade yet')}</p>
      <p className="mt-1 text-xs">{t('This course shows letter grades only.')}</p>
      {enrollment?.estimated && <p className="mt-1 text-xs">{t('Worked out by Courseline from the scores it has seen')}</p>}
    </ScoreRing>
  ) : (
    <>
      <ScoreRing column share={(headline ?? 0) / 100} value={pct(headline)}>
        {letter && <p className="text-lg font-semibold text-label">{letter}</p>}
        <p>{headline == null ? t('No grade yet') : t('graded work only')}</p>
        {mismatch && <p className="mt-1 text-xs">{t('Rebuilt here from your scores: {value}', { value: pct(rebuilt) })}</p>}
        {enrollment?.estimated && <p className="mt-1 text-xs">{t('Worked out by Courseline from the scores it has seen')}</p>}
        {e?.percentile != null && (
          <div className="mt-2">
            <p className="text-xs">{t('Class percentile (estimate)')}</p>
            <p className="text-2xl font-semibold tabular-nums text-label">{Math.round(e.percentile)}</p>
          </div>
        )}
      </ScoreRing>
      {showTrack && (
        <div className="mt-4 space-y-2">
          <StatsTrack low={e.low!} mean={e.mean!} median={e.median!} high={e.high!} you={e.you!} top={100} format={(n) => pct(n)} compact />
          <p className="text-xs text-muted">
            {t('Class figures are estimates from each assignment’s statistics.')}{' '}
            {t('You are {delta} points vs the median', { delta: sign(e.you! - e.median!) })}
            {e.covered < e.graded && (
              <span className="block">{t('Based on {n} of {total} graded assignments that show class statistics. On the rest, the class is counted as scoring the same as you.', { n: e.covered, total: e.graded })}</span>
            )}
          </p>
        </div>
      )}
    </>
  );

  return (
    <section className={`${cardClass} p-4`}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{t('Current grade')}</h2>
        {/* A dropdown is taller than the title: some of that goes into the card's padding. A narrow phone breaks the title, not the dropdown's words. */}
        {action && <div className="-my-1.5 max-w-3/5 shrink-0">{action}</div>}
      </div>
      {children}
      {/* Grades area: a total the teacher hides is not shown, nor worked out here (nor the class figures built on it). */}
      {course.hide_final_grades ? <p className="text-sm text-muted">{t('Your teacher hides the course total. Your scores on each assignment are below.')}</p> : body}
    </section>
  );
}
