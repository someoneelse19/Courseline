import { useState } from 'react';
import { CanvasApiError } from '../../api/client';
import type { Quiz, QuizSubmission } from '../../api/types';
import { HtmlContent } from '../../components/HtmlContent';
import { buttonClass, Card, ErrorMessage, fieldClass } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { t, tn } from '../../i18n';
import { formatDue, formatPoints } from '../../lib/format';
import type { Attempts } from '../../lib/quizTaking';

// Before an attempt: what the quiz is (its instructions and rules), the student's attempts, and Start or Resume.
// Starting writes to Canvas (a new attempt counts even if left empty), so it is one deliberate button.

type Props = {
  courseId: number;
  quizId: number;
  quiz: Quiz;
  attempts: Attempts;
  /** Canvas has an open attempt this page did not know about (started elsewhere): read the attempts again. */
  onStale: () => void;
  onBegin: (sub: QuizSubmission, accessCode?: string) => void;
};

export function QuizIntro({ courseId, quizId, quiz, attempts, onStale, onBegin }: Props) {
  const api = useApi();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const { open, left, latest, used } = attempts;
  const needsCode = !!quiz.has_access_code;
  const accessCode = needsCode ? code.trim() : undefined;

  const begin = async () => {
    setError(null);
    if (open) {
      if (!open.validation_token) {
        setError(new Error(t('Canvas did not give Courseline what it needs to go on with this attempt. Open it in Canvas.')));
        return;
      }
      onBegin(open, accessCode);
      return;
    }
    setBusy(true);
    try {
      onBegin(await api.startQuizAttempt(courseId, quizId, accessCode), accessCode);
    } catch (err) {
      // 409: an attempt is already open (started in Canvas meanwhile); read it, and Resume takes it up.
      if (err instanceof CanvasApiError && err.status === 409) onStale();
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setBusy(false);
    }
  };

  const facts = [
    quiz.question_count != null && tn(quiz.question_count, '{n} question', '{n} questions'),
    quiz.points_possible != null && t('{points} points', { points: formatPoints(quiz.points_possible) }),
    quiz.time_limit ? tn(quiz.time_limit, '{n} minute', '{n} minutes') : t('No time limit'),
    quiz.allowed_attempts != null && quiz.allowed_attempts < 0 ? t('Unlimited attempts') : tn((quiz.allowed_attempts ?? 1) + (latest?.extra_attempts ?? 0), '{n} attempt allowed', '{n} attempts allowed'),
    quiz.due_at && t('Due {date}', { date: formatDue(quiz.due_at) }),
    quiz.lock_at && t('Closes {date}', { date: formatDue(quiz.lock_at) }),
    quiz.one_question_at_a_time && (quiz.cant_go_back ? t('One question at a time, no going back') : t('One question at a time')),
  ].filter((f): f is string => !!f);
  const showScore = latest && used > 0 && latest.kept_score != null && quiz.hide_results !== 'always';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <Card title={t('Instructions')}>{quiz.description ? <HtmlContent html={quiz.description} /> : <p className="text-sm text-muted">{t('No instructions.')}</p>}</Card>
      </div>
      <Card title={open ? t('Attempt in progress') : t('Take the quiz')}>
        <ul className="mb-4 space-y-1 text-sm">
          {facts.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        {showScore && (
          <p className="mb-3 text-sm">
            {t('Kept score: {score}', { score: `${formatPoints(latest.kept_score!)}${latest.quiz_points_possible != null ? ` / ${formatPoints(latest.quiz_points_possible)}` : ''}` })}
          </p>
        )}
        {open || left !== 0 ? (
          <>
            {!open && quiz.time_limit ? (
              <p className="mb-3 text-xs text-muted">{t('The timer starts when you start, and keeps running if you leave the page.')}</p>
            ) : null}
            {open?.end_at && <p className="mb-3 text-xs text-muted">{t('This attempt ends {date}.', { date: formatDue(open.end_at) })}</p>}
            {needsCode && (
              <label className="mb-3 block text-sm">
                <span className="mb-1 block">{t('Access code')}</span>
                <input type="text" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" className={`w-full px-3 py-1.5 ${fieldClass}`} />
              </label>
            )}
            {error && (
              <div className="mb-3">
                <ErrorMessage action error={error} />
              </div>
            )}
            <button type="button" disabled={busy || (needsCode && !code.trim())} onClick={() => void begin()} className={`${buttonClass('primary')} w-full justify-center`}>
              {busy ? t('Starting…') : open ? t('Resume attempt') : used > 0 ? t('Start a new attempt') : t('Start quiz')}
            </button>
            {left != null && !open && <p className="mt-2 text-xs text-muted">{tn(left, '{n} attempt left', '{n} attempts left')}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">{t('You have used all your attempts at this quiz.')}</p>
        )}
      </Card>
    </div>
  );
}
