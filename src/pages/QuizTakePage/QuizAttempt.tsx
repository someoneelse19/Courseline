import { useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAttempt as Attempt } from '../../api/canvas';
import type { Quiz, QuizQuestion, QuizSubmission } from '../../api/types';
import { UiIcon } from '../../components/icons';
import { actionsClass, buttonClass, Card, ErrorMessage, Spinner } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { useAttemptQuestions } from '../../hooks/useCanvasData';
import { t, tn } from '../../i18n';
import { formatEnd, formatPoints } from '../../lib/format';
import { formatTimeLeft, inOrder, isAnswered, kindOf, savedAnswer, toCanvas, type Answer } from '../../lib/quizTaking';
import { steadyTimeout } from '../../lib/steadyTimer';
import { QuestionInput, QuestionText } from './QuestionInput';
import { TYPING_PAUSE_MS, useAnswerSaver, type SaveState } from './useAnswerSaver';
import { closingText, timeUpText, useHandIn } from './useHandIn';

// The open attempt: its questions (all on one page), each answer saved as it is
// given, flags, the time left, and handing it in (useHandIn.ts).

type Props = {
  courseId: number;
  quizId: number;
  quiz: Quiz;
  sub: QuizSubmission;
  accessCode?: string;
  /** `forTime`: because the time was up. The numbers of the questions whose last answer Canvas did not take, or may not have. */
  onDone: (result: QuizSubmission, forTime: boolean, notTaken: number[], unsure: number[]) => void;
};

export function QuizAttempt(props: Props) {
  const { sub } = props;
  const [readAt] = useState(Date.now);
  const questions = useAttemptQuestions(sub.id, sub.attempt ?? null);
  if (questions.error) return <ErrorMessage error={questions.error} onRetry={questions.refetch} />;
  if (!questions.data) return <Spinner label={t('Opening the quiz…')} />;
  return <AttemptBody {...props} readAt={readAt} questions={inOrder(questions.data)} />;
}

/** How long to wait for Canvas to say how much time is left before asking again. */
const ASK_AGAIN_MS = 15_000;

/** Milliseconds left by Canvas's clock, then counted here; null for an attempt with no end, and until Canvas has said. */
function useTimeLeft(courseId: number, quizId: number, sub: QuizSubmission): number | null {
  const api = useApi();
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!sub.end_at) return;
    let answered = false;
    // The computer's clock may be off: Canvas says how long is left, and the end is counted from that. Nothing is counted
    // before (TimeLeft shows when it ends instead): with a clock that is ahead, the attempt would look over and be handed in
    // as it opens. Canvas is asked again until it answers.
    const ask = () =>
      api.getQuizTimeLeft(courseId, quizId, sub.id).then(
        (r) => {
          if (answered || typeof r.time_left !== 'number') return;
          answered = true;
          clearInterval(again);
          setNow(Date.now()); // still the time the page opened
          setEnd(Date.now() + r.time_left * 1000);
        },
        () => {},
      );
    const again = setInterval(() => void ask(), ASK_AGAIN_MS);
    void ask();
    return () => {
      answered = true;
      clearInterval(again);
    };
  }, [api, courseId, quizId, sub.id, sub.end_at]);
  useEffect(() => {
    if (end == null) return;
    // On time in a tab in the background too, so the hand-in is.
    let stop = () => {};
    const tick = () => {
      setNow(Date.now());
      stop = steadyTimeout(tick, 1000);
    };
    stop = steadyTimeout(tick, 1000);
    return () => stop();
  }, [end]);
  return end == null ? null : end - now;
}

/** What is jumped to stops under what stays on top: the course header, and below `lg` the line with the time. */
const JUMP_ROOM = 'scroll-mt-[calc(var(--course-header,0px)+4rem)] lg:scroll-mt-[calc(var(--course-header,0px)+1.75rem)]';
/** The same for a field or button reached with the Tab key. */
const FIELD_ROOM = '[&_:is(input,textarea,button)]:scroll-mt-[calc(var(--course-header,0px)+4.5rem)]';

function AttemptBody({ courseId, quizId, quiz, sub, accessCode, onDone, questions, readAt }: Props & { questions: QuizQuestion[]; readAt: number }) {
  const api = useApi();
  const attempt: Attempt = useMemo(
    () => ({ submissionId: sub.id, attempt: sub.attempt ?? 1, validationToken: sub.validation_token ?? '', accessCode }),
    [sub.id, sub.attempt, sub.validation_token, accessCode],
  );
  const timeInCanvas = useTimeLeft(courseId, quizId, sub);
  const saver = useAnswerSaver(attempt, readAt, timeInCanvas == null ? Infinity : Date.now() + timeInCanvas);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(
      questions.map((q) => {
        const kept = saver.kept.get(String(q.id)); // given before the page was left, and Canvas may not have it
        return [String(q.id), savedAnswer(kept ? { ...q, answer: kept.answer } : q)];
      }),
    ),
  );
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(questions.map((q) => [String(q.id), !!q.flagged])));
  const [flagError, setFlagError] = useState<Error | null>(null);
  const [confirming, setConfirming] = useState(false);

  // The questions to answer, numbered; text between them has no number.
  const numbered = questions.filter((q) => kindOf(q) !== 'none');
  const numberOf = new Map(numbered.map((q, i) => [String(q.id), i + 1]));
  const answered = numbered.filter((q) => isAnswered(q, answers[String(q.id)] ?? null)).length;

  const uploading = useRef(new Set<string>()); // the questions with a file on its way
  const hurryRef = useRef(false);
  const change = (q: QuizQuestion, value: Answer, typing: boolean) => {
    const id = String(q.id);
    setAnswers((a) => ({ ...a, [id]: value }));
    const write = toCanvas(q, value);
    if (write !== undefined) saver.save(id, { id: Number(q.id), answer: write }, typing && !hurryRef.current ? TYPING_PAUSE_MS : 0);
  };

  const flag = async (q: QuizQuestion) => {
    const id = String(q.id);
    const on = !flags[id];
    setFlags((f) => ({ ...f, [id]: on }));
    setFlagError(null);
    try {
      await saver.other(() => api.flagQuizQuestion(attempt, Number(q.id), on));
    } catch (err) {
      setFlags((f) => ({ ...f, [id]: !on }));
      setFlagError(err instanceof Error ? err : new Error(String(err)));
    }
  };

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const { handIn, handingIn, timeUp, closing, problem, hurry, early, timeLeft } = useHandIn({
    courseId,
    quizId,
    quiz,
    endAt: sub.end_at,
    attempt,
    saver,
    timeLeft: timeInCanvas,
    onHandedIn: (result, forTime) => {
      // The questions whose answer on the page is not the one Canvas has: refused, not a number yet and so never
      // sent, or a file that was still uploading (the hand-in does not wait for it).
      const refused = new Set([...saver.notTaken(), ...uploading.current]);
      const unsent = (q: QuizQuestion, value: Answer) => typeof value === 'string' && value.trim() !== '' && toCanvas(q, value) === undefined;
      // When the student hands it in, only what was answered while it was on its way.
      const lost = numbered.filter((q) => refused.has(String(q.id)) || (forTime && kindOf(q) === 'number' && unsent(q, answersRef.current[String(q.id)] ?? null)));
      const unsure = new Set(saver.unsure());
      const numbers = (qs: QuizQuestion[]) => qs.map((q) => numberOf.get(String(q.id))!);
      onDone(result, forTime, numbers(lost), numbers(numbered.filter((q) => unsure.has(String(q.id)) && !lost.includes(q))));
    },
  });
  hurryRef.current = hurry;
  // The message that it is being handed in is at the top.
  useEffect(() => {
    if (timeUp) document.querySelector('main')?.scrollTo?.({ top: 0 });
  }, [timeUp]);

  const timed = timeLeft != null || !!sub.end_at;
  const side = useRef<HTMLElement>(null);
  const toEnd = () => {
    side.current?.scrollIntoView();
    side.current?.focus({ preventScroll: true }); // the keyboard and a screen reader go on from there
  };

  return (
    <div>
      {timed && !timeUp && (
        <>
          {/* Above `lg` the side column has the time and stays; under it that column is after the questions, so the time
              stays here: on top, under the course header where that one stays (CourseLayout.tsx), 1px behind it. */}
          <div className="sticky top-[calc(var(--course-header,0px)-1rem-1px)] z-10 -mx-4 mb-4 flex items-center justify-between gap-3 border-b border-separator bg-page px-4 py-1.5 md:-top-6 md:-mx-6 md:px-6 lg:hidden [@media(min-height:640px)_and_(min-width:48rem)]:top-[calc(var(--course-header,0px)-0.75rem-1px)]">
            <TimeLeft ms={timeLeft} endAt={sub.end_at} line tight />
            <button type="button" onClick={toEnd} className={buttonClass('ghost', 'sm')}>
              {t('Questions and Submit')}
              <UiIcon name="chevronDown" className="ml-1 h-4 w-4" />
            </button>
          </div>
          {closing && timeLeft != null && <p className="mb-4 text-xs text-muted lg:hidden">{closingText(early)}</p>}
        </>
      )}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_14rem]">
        {timeUp && (
          <Card className="lg:col-span-2">
            <div role="status">
              <Spinner label={timeUpText(closing)} />
            </div>
            {problem && (
              <div className="mt-3 space-y-2">
                <ErrorMessage action error={problem} />
                <p className="text-sm">{t('Canvas has not confirmed it yet. Keep this page open: Courseline tries again every half minute. The answers marked as saved are in Canvas.')}</p>
              </div>
            )}
          </Card>
        )}
        {/* Nothing can be changed any more once the time is up. */}
        <div className="min-w-0 space-y-4" {...(timeUp && { inert: '' })}>
          {flagError && <ErrorMessage action error={flagError} />}
          {questions.map((q) => (
            <QuestionCard
              key={q.id}
              q={q}
              number={numberOf.get(String(q.id)) ?? null}
              flagged={!!flags[String(q.id)]}
              onFlag={() => void flag(q)}
              state={saver.states[String(q.id)]}
            >
              <QuestionInput q={q} value={answers[String(q.id)] ?? null} onChange={(v, typing) => change(q, v, typing)} courseId={courseId} quizId={quizId} note={
                  <>
                    <TimeLeft ms={timeLeft} endAt={sub.end_at} tight className="mr-auto" />
                    <SaveNote state={saver.states[String(q.id)]} />
                  </>
                } handingIn={handingIn} onUploading={(on) => void (on ? uploading.current.add(String(q.id)) : uploading.current.delete(String(q.id)))} />
            </QuestionCard>
          ))}
        </div>

        {/* Sticks under the course header while it is sticky (CourseLayout.tsx: a window at least 640px tall). */}
        <aside ref={side} tabIndex={-1} className={`space-y-4 outline-none ${JUMP_ROOM} lg:sticky lg:top-4 lg:self-start [@media(min-height:640px)_and_(min-width:64rem)]:top-[calc(var(--course-header,0px)+0.25rem)]`}>
          <div className="max-lg:hidden">
            <TimeLeft ms={timeLeft} endAt={sub.end_at} />
          </div>
          {closing && timeLeft != null && <p className="max-lg:hidden text-xs text-muted">{closingText(early)}</p>}
          <Card title={t('Questions')}>
            <ol className="grid grid-cols-5 gap-1.5">
              {questions.map((q) => {
                const n = numberOf.get(String(q.id));
                if (n == null) return null;
                const done = isAnswered(q, answers[String(q.id)] ?? null);
                const cls = `relative flex h-8 items-center justify-center rounded-md text-xs font-medium ${done ? 'bg-accent-600 text-white' : 'bg-fill'}`;
                const label = t('Question {n}', { n }) + (done ? ` · ${t('answered')}` : '') + (flags[String(q.id)] ? ` · ${t('flagged')}` : '');
                return (
                  <li key={q.id}>
                    <a
                      href={`#question-${q.id}`}
                      onClick={(e) => {
                        e.preventDefault(); // no step in the history for Back to undo
                        document.getElementById(`question-${q.id}`)?.scrollIntoView();
                      }}
                      aria-label={label}
                      className={cls}
                    >
                      {n}
                      {flags[String(q.id)] && <FlagDot />}
                    </a>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-xs text-muted">{t('{n} of {total} answered', { n: answered, total: numbered.length })}</p>
          </Card>
          <Card>
            {problem && !timeUp && (
              <div className="mb-3">
                <ErrorMessage action error={problem} />
              </div>
            )}
            {handingIn ? (
              <div role="status">
                <Spinner label={t('Submitting…')} />
                {saver.waiting && !timeUp && (
                  <p className="text-sm">{t('Canvas has not answered your last save yet. Courseline waits for it, so that no answer is lost. This can take about a minute.')}</p>
                )}
              </div>
            ) : confirming ? (
              <div className="space-y-2">
                <p className="text-sm">
                  {answered < numbered.length
                    ? tn(numbered.length - answered, '{n} of {total} questions is not answered. Submit anyway?', '{n} of {total} questions are not answered. Submit anyway?', { total: numbered.length })
                    : t('Submit this attempt? You cannot change it afterwards.')}
                </p>
                <div className={actionsClass}>
                  <button type="button" onClick={() => setConfirming(false)} className={buttonClass('secondary', 'sm')}>
                    {t('Keep working')}
                  </button>
                  <button type="button" onClick={() => void handIn()} className={buttonClass('primary', 'sm')}>
                    {t('Submit')}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className={`${buttonClass('primary')} w-full justify-center`}>
                {t('Submit quiz')}
              </button>
            )}
            <p className="mt-3 text-xs text-muted">{t('Each answer is saved in Canvas as you give it.')}</p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

/**
 * The time left, red in the last minute; until Canvas has said it, when the attempt ends, as plain text; nothing for an
 * attempt with no end. A `timer` is not read out as it changes.
 * `line`: in the line that stays on top, without a box of its own.
 * `tight`: only the clock and the time on a phone, where the words do not fit beside a button.
 */
function TimeLeft({ ms, endAt, tight = false, line = false, className = '' }: { ms: number | null; endAt?: string | null; tight?: boolean; line?: boolean; className?: string }) {
  if (ms == null) return endAt ? <p className={`text-sm text-muted ${className}`}>{t('Ends at {time}', { time: formatEnd(endAt) })}</p> : null;
  const time = formatTimeLeft(ms);
  return (
    <div role="timer" className={`flex items-center gap-2 text-sm font-medium tabular-nums ${line ? '' : 'rounded-xl border px-3 py-2'} ${ms < 60_000 ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300' : 'border-edge'} ${className}`}>
      <UiIcon name="clock" className="h-4 w-4" />
      <span className={tight ? 'max-sm:sr-only' : ''}>{ms <= 0 ? t('Time is up') : t('Time left: {time}', { time })}</span>
      {tight && (
        <span aria-hidden className="sm:hidden">
          {time}
        </span>
      )}
    </div>
  );
}

const FlagDot = () => <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500" aria-hidden />;

function QuestionCard({ q, number, flagged, onFlag, state, children }: { q: QuizQuestion; number: number | null; flagged: boolean; onFlag: () => void; state: SaveState | undefined; children: React.ReactNode }) {
  const kind = kindOf(q);
  return (
    <section id={`question-${q.id}`} className={`${JUMP_ROOM} rounded-xl border border-edge bg-surface p-4 ${FIELD_ROOM}`}>
      {kind !== 'none' && (
        <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="text-sm font-semibold">{t('Question {n}', { n: number ?? '' })}</h3>
          {q.points_possible != null && <span className="text-xs text-muted">{tn(q.points_possible, '{n} pt', '{n} pts', { n: formatPoints(q.points_possible) })}</span>}
          <span className="ml-auto flex items-center gap-2">
            <SaveNote state={state} />
            <button
              type="button"
              onClick={onFlag}
              aria-pressed={flagged}
              title={flagged ? t('Remove the flag') : t('Flag to come back to it')}
              className={`${buttonClass('ghost', 'xs')} ${flagged ? 'text-amber-600 dark:text-amber-400' : ''}`}
            >
              <UiIcon name="flag" className="h-4 w-4" />
              {flagged ? t('Flagged') : t('Flag')}
            </button>
          </span>
        </header>
      )}
      <div className="mb-3 text-sm">
        <QuestionText q={q} />
      </div>
      {children}
    </section>
  );
}

function SaveNote({ state }: { state: SaveState | undefined }) {
  if (!state) return null;
  if (typeof state === 'object')
    return (
      <span role="alert" className="text-xs text-red-700 dark:text-red-300" title={state.error}>
        {t('Not saved')}
      </span>
    );
  if (state === 'unanswered') return <span className="text-xs text-amber-700 dark:text-amber-400">{t('No answer from Canvas yet')}</span>;
  return <span className="text-xs text-muted">{state === 'saved' ? t('Saved') : t('Saving…')}</span>;
}
