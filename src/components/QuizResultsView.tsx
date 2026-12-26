import { useState } from 'react';
import type { QuestionOutcome, QuizResult } from '../lib/quizResults';
import { formatPoints } from '../lib/format';
import { Overlay, OverlayPanel } from './Overlay';
import { t } from '../i18n';
import { linkClass } from './ui';

// A classic quiz's latest attempt, question by question (lib/quizResults.ts, the same reading as the Claude connector),
// on the assignment's "Your submission" card: a tally, and the questions in an overlay. The quiz itself opens in Canvas.

const outcomeClass: Record<QuestionOutcome, string> = {
  correct: 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-300',
  incorrect: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300',
  partial: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  ungraded: 'bg-fill text-muted',
  unknown: 'bg-fill text-muted',
};

function outcomeText(o: QuestionOutcome): string {
  return { correct: t('Right'), incorrect: t('Wrong'), partial: t('Partly right'), ungraded: t('Not graded yet'), unknown: t('Not shown') }[o];
}

/** "7 of 10 right · 1 partly right": questions whose outcome Canvas does not show are left out; '' when none is known. */
export function quizTally(r: QuizResult): string {
  const n = (o: QuestionOutcome) => r.questions.filter((q) => q.outcome === o).length;
  const known = r.questions.length - n('unknown');
  if (!known) return '';
  return [
    t('{n} of {total} right', { n: n('correct'), total: known }),
    n('partial') ? t('{n} partly right', { n: n('partial') }) : '',
    n('ungraded') ? t('{n} not graded yet', { n: n('ungraded') }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function QuizResultsSummary({ result }: { result: QuizResult | 'loading' }) {
  const [open, setOpen] = useState(false);
  if (result === 'loading')
    return (
      <div className="border-t border-separator pt-3">
        <p className="font-medium text-label">{t('Question results')}</p>
        {/* As tall as the line and the link that come here. */}
        <p role="status" className="mb-[1lh] text-muted">{t('Loading…')}</p>
      </div>
    );
  if (!result.questions.length) return null;
  const tally = quizTally(result);
  const title = result.attempt ? `${t('Question results')} · ${t('attempt {n}', { n: result.attempt })}` : t('Question results');
  return (
    <div className="border-t border-separator pt-3">
      <p className="font-medium text-label">{t('Question results')}</p>
      <p className="text-muted">{tally || t('Canvas does not show which were right.')}</p>
      <button type="button" onClick={() => setOpen(true)} className={linkClass}>
        {t('View question by question')}
      </button>
      {open && (
        <Overlay onClose={() => setOpen(false)} label={title}>
          <OverlayPanel title={title} onClose={() => setOpen(false)} bodyClassName="px-4 py-4 sm:px-6">
            <div className="mx-auto max-w-3xl space-y-4 text-sm">
              {result.note && <p className="text-muted">{t(result.note)}</p>}
              <ol className="space-y-4">
                {result.questions.map((q) => (
                  <li key={q.number} className="rounded-lg border border-separator p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium">
                        {t('Question {n}', { n: q.number })}
                        {q.name ? ` · ${q.name}` : ''}
                      </p>
                      <span className="flex items-center gap-2">
                        {q.pointsPossible != null && (
                          <span className="text-xs text-muted">
                            {q.points != null ? `${formatPoints(q.points)} / ` : ''}
                            {t('{n} pts', { n: formatPoints(q.pointsPossible) })}
                          </span>
                        )}
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${outcomeClass[q.outcome]}`}>{outcomeText(q.outcome)}</span>
                      </span>
                    </div>
                    {/* Markdown from the question's HTML, shown as plain text (React escapes it). */}
                    {q.text && <p className="mt-1.5 whitespace-pre-wrap text-label">{q.text}</p>}
                    {q.yourAnswer && (
                      <p className="mt-1.5">
                        <span className="text-muted">{t('Your answer:')} </span>
                        {q.yourAnswer}
                      </p>
                    )}
                    {q.correctAnswer && (
                      <p className="mt-1">
                        <span className="text-muted">{t('Correct answer:')} </span>
                        {q.correctAnswer}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </OverlayPanel>
        </Overlay>
      )}
    </div>
  );
}
