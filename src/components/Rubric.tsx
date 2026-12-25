import { useState, type FormEvent } from 'react';
import { useUnsaved } from '../context/TrailContext';
import { TypedBack } from './TypedBack';
import type { RubricCriterion, RubricScores } from '../api/types';
import { formScores, pickRating, ratingFor, rubricMax, rubricTotal, sameScores, unscoredCriteria } from '../lib/rubric';
import { formatNumber, formatPoints } from '../lib/format';
import { discardFirst } from './Question';
import { ScoreInput } from './ScoreInput';
import { buttonClass, ErrorMessage, fieldClass, linkClass } from './ui';
import { t } from '../i18n';

// A rubric shown filled in (RubricView) and filled in by the student (RubricForm): for a classmate's work under peer
// review, or for their own (a self-assessment). Rubric settings: hidePoints shows the ratings without points;
// freeForm (free-form comments) asks for points and a comment instead of a rating.

const chosenClass = 'bg-accent-50 font-medium text-accent-800 ring-1 ring-accent-500 dark:bg-accent-950 dark:text-accent-200';

/** The criteria with each one's chosen rating marked, its points and the assessor's comment. */
export function RubricView({ criteria, scores, hidePoints = false }: { criteria: RubricCriterion[]; scores: RubricScores | undefined; hidePoints?: boolean }) {
  return (
    <ul className="space-y-4">
      {criteria.map((c) => {
        const result = scores?.[c.id];
        const chosen = ratingFor(c, result);
        return (
          <li key={c.id} className="text-sm">
            <div className="flex justify-between gap-3">
              <p className="font-medium">{c.description}</p>
              {!hidePoints && (
                <p className="shrink-0 font-medium">
                  {result?.points != null ? `${formatPoints(result.points)} / ` : ''}
                  {t('{n} pts', { n: formatNumber(c.points) })}
                </p>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {c.ratings.map((r) => (
                <span key={r.id} className={`rounded-md px-2 py-1 text-xs ${chosen?.id === r.id ? chosenClass : 'bg-fill text-muted'}`}>
                  {r.description}
                  {!hidePoints && ` · ${formatNumber(r.points)}`}
                </span>
              ))}
            </div>
            {result?.comments && <p className="mt-1.5 whitespace-pre-wrap text-xs text-muted">“{result.comments}”</p>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The rubric to fill in: a rating per criterion (or points, for free-form rubrics and ranges), an optional comment each.
 * Every criterion that counts needs a rating or points before it is sent. `onSubmit` throws to show Canvas's refusal.
 */
export function RubricForm({
  criteria,
  initial,
  hidePoints = false,
  freeForm = false,
  submitLabel,
  keepAs,
  onSubmit,
  onCancel,
}: {
  criteria: RubricCriterion[];
  /** A rubric filled in before, to change. */
  initial?: RubricScores;
  hidePoints?: boolean;
  freeForm?: boolean;
  submitLabel: string;
  /** What is filled in, for `useUnsaved`. */
  keepAs: string;
  onSubmit: (scores: RubricScores) => Promise<void>;
  onCancel?: () => void;
}) {
  const draft = useUnsaved(keepAs, { scores: formScores(criteria, initial) });
  const { scores } = draft.value;
  const setScores = (next: (now: RubricScores) => RubricScores) => draft.change({ scores: next(draft.now().scores) });
  // Criteria whose comment box is open (those with a comment start open).
  const [commenting, setCommenting] = useState<ReadonlySet<string>>(() => new Set(criteria.filter((c) => scores[c.id]?.comments).map((c) => c.id)));
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const missing = unscoredCriteria(criteria, scores);
  const total = rubricTotal(criteria, scores);

  const set = (id: string, change: Partial<RubricScores[string]>) => setScores((now) => ({ ...now, [id]: { ...now[id], ...change } }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (missing.length) return;
    setSending(true);
    setError(null);
    try {
      await draft.send(() => onSubmit(scores));
    } catch (err) {
      setError(err as Error);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <TypedBack back={draft.back} failed={draft.failed} restart={() => (draft.restart(), setError(null))} busy={sending} />
      {criteria.map((c) => {
        const s = scores[c.id] ?? {};
        const flagged = tried && missing.includes(c.id);
        const askPoints = !hidePoints && (freeForm || !!c.criterion_use_range);
        return (
          <fieldset key={c.id} className="text-sm" aria-invalid={flagged || undefined}>
            <legend className="flex w-full justify-between gap-3">
              <span className="font-medium">{c.description}</span>
              {!hidePoints && <span className="shrink-0 text-muted">{t('{n} pts', { n: formatNumber(c.points) })}</span>}
            </legend>
            {c.long_description && <p className="mt-0.5 text-xs text-muted">{c.long_description}</p>}
            {!freeForm && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {c.ratings.map((r) => {
                  const on = s.rating_id === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={on}
                      title={r.long_description || undefined}
                      onClick={() => setScores((now) => pickRating(now, c.id, r))}
                      className={`rounded-md px-2 py-1 text-left text-xs transition-colors ${on ? chosenClass : 'bg-fill text-label hover:bg-surface-2'}`}
                    >
                      {r.description}
                      {!hidePoints && ` · ${formatNumber(r.points)}`}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              {askPoints && (
                <label className="flex items-center gap-1.5 text-xs text-muted">
                  {t('Points')}
                  <ScoreInput value={s.points ?? null} onChange={(points) => set(c.id, { points })} className={`w-20 px-2 py-1 ${fieldClass}`} />
                </label>
              )}
              {!commenting.has(c.id) && (
                <button type="button" onClick={() => setCommenting((now) => new Set(now).add(c.id))} className={`text-xs ${linkClass}`}>
                  {t('Add a comment')}
                </button>
              )}
            </div>
            {commenting.has(c.id) && (
              <textarea
                value={s.comments ?? ''}
                onChange={(e) => set(c.id, { comments: e.target.value })}
                rows={2}
                aria-label={t('Comment on {criterion}', { criterion: c.description })}
                placeholder={t('Comment (optional)')}
                className={`mt-1.5 w-full px-3 py-2 ${fieldClass}`}
              />
            )}
            {flagged && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{freeForm ? t('Give this criterion points.') : t('Choose a rating for this criterion.')}</p>}
          </fieldset>
        );
      })}
      {error && <ErrorMessage action error={error} />}
      <div className="flex flex-wrap items-center gap-2 border-t border-separator pt-4">
        {!hidePoints && (
          <p className="mr-auto text-sm text-muted">
            {t('Total')}: <span className="font-medium text-label">{total != null ? formatPoints(total) : '–'}</span> / {formatPoints(rubricMax(criteria))}
          </p>
        )}
        {onCancel && (
          <button type="button" onClick={() => discardFirst(!sameScores(criteria, scores, formScores(criteria, initial)), () => (draft.forget(), onCancel()))} disabled={sending} className={buttonClass('secondary')}>
            {t('Cancel')}
          </button>
        )}
        <button disabled={sending} className={buttonClass('primary')}>
          {sending ? t('Sending…') : submitLabel}
        </button>
      </div>
    </form>
  );
}
