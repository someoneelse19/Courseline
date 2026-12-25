import { useEffect, useMemo, useRef, useState } from 'react';
import type { QuizAttempt as Attempt } from '../../api/canvas';
import type { Quiz, QuizQuestion, QuizSubmission } from '../../api/types';
import { UiIcon } from '../../components/icons';
import { actionsClass, buttonClass, Card, ErrorMessage, Spinner } from '../../components/ui';
import { useApi } from '../../context/AuthContext';
import { useAttemptQuestions } from '../../hooks/useCanvasData';
import { t, tn } from '../../i18n';
import { formatEnd, formatPoints } from '../../lib/format';
import { forgetReached, formatTimeLeft, inOrder, isAnswered, kindOf, readReached, saveReached, savedAnswer, toCanvas, type Answer } from '../../lib/quizTaking';
import { QuestionInput, QuestionText } from './QuestionInput';
import { TYPING_PAUSE_MS, useAnswerSaver, type SaveState } from './useAnswerSaver';
import { closingText, timeUpText, useHandIn } from './useHandIn';

// The open attempt: its questions (all on one page, or one at a time as the quiz says), each answer saved as it is
// given, flags, the time left, and handing it in (useHandIn.ts).

type Props = {
  courseId: number;
  quizId: number;
  quiz: Quiz;
  sub: QuizSubmission;
  accessCode?: string;
  /** `notTaken`: the numbers of the questions whose last answer Canvas did not take before the time was up. */
  onDone: (result: QuizSubmission, notTaken: number[]) => void;
};

export function QuizAttempt(props: Props) {
  const { sub } = props;
  const questions = useAttemptQuestions(sub.id, sub.attempt ?? null);
  if (questions.error) return <ErrorMessage error={questions.error} onRetry={questions.refetch} />;
  if (!questions.data) return <Spinner label={t('Opening the quiz…')} />;
  return <AttemptBody {...props} questions={inOrder(questions.data)} />;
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
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [end]);
  return end == null ? null : end - now;
}

function AttemptBody({ courseId, quizId, quiz, sub, accessCode, onDone, questions }: Props & { questions: QuizQuestion[] }) {
  const api = useApi();
  const attempt: Attempt = useMemo(
    () => ({ submissionId: sub.id, attempt: sub.attempt ?? 1, validationToken: sub.validation_token ?? '', accessCode }),
    [sub.id, sub.attempt, sub.validation_token, accessCode],
  );
  const saver = useAnswerSaver(attempt);
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => Object.fromEntries(questions.map((q) => [String(q.id), savedAnswer(q)])));
  const [flags, setFlags] = useState<Record<string, boolean>>(() => Object.fromEntries(questions.map((q) => [String(q.id), !!q.flagged])));
  const [flagError, setFlagError] = useState<Error | null>(null);
  const oneAtATime = !!quiz.one_question_at_a_time;
  const noGoingBack = oneAtATime && !!quiz.cant_go_back;
  const [index, setIndex] = useState(() => (noGoingBack ? Math.min(readReached(sub.id, attempt.attempt), questions.length - 1) : 0));
  const [confirming, setConfirming] = useState(false);
  const timeInCanvas = useTimeLeft(courseId, quizId, sub);

  // The questions to answer, numbered; text between them has no number.
  const numbered = questions.filter((q) => kindOf(q) !== 'none');
  const numberOf = new Map(numbered.map((q, i) => [String(q.id), i + 1]));
  const answered = numbered.filter((q) => isAnswered(q, answers[String(q.id)] ?? null)).length;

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
  const { handIn, handingIn, timeUp, closing, problem, hurry, timeLeft } = useHandIn({
    courseId,
    quizId,
    quiz,
    endAt: sub.end_at,
    attempt,
    saver,
    timeLeft: timeInCanvas,
    onHandedIn: (result, forTime) => {
      forgetReached(sub.id, attempt.attempt);
      // The questions whose answer on the page is not the one Canvas has: refused, or not a number yet and never sent.
      const refused = new Set(forTime ? saver.notTaken() : []);
      const unsent = (q: QuizQuestion, value: Answer) => typeof value === 'string' && value.trim() !== '' && toCanvas(q, value) === undefined;
      const lost = forTime ? numbered.filter((q) => refused.has(String(q.id)) || (kindOf(q) === 'number' && unsent(q, answersRef.current[String(q.id)] ?? null))) : [];
      onDone(result, lost.map((q) => numberOf.get(String(q.id))!));
    },
  });
  hurryRef.current = hurry;
  // The message that it is being handed in is at the top.
  useEffect(() => {
    if (timeUp) document.querySelector('main')?.scrollTo?.({ top: 0 });
  }, [timeUp]);

  const go = (to: number) => {
    if (noGoingBack) saveReached(sub.id, attempt.attempt, to);
    setIndex(to);
    document.querySelector('main')?.scrollTo?.({ top: 0 }); // Layout's scroll area, to the new question's top
  };
  const shown = oneAtATime ? questions.slice(index, index + 1) : questions;
  const last = index >= questions.length - 1;

  return (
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
        {noGoingBack && <p className="text-sm text-muted">{t('One question at a time: once you go on, you cannot come back to a question.')}</p>}
        {flagError && <ErrorMessage action error={flagError} />}
        {shown.map((q) => (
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
              } handingIn={handingIn} />
          </QuestionCard>
        ))}
        {oneAtATime && (
          <div className="flex items-center justify-between gap-3">
            <button type="button" disabled={index === 0 || noGoingBack} onClick={() => go(index - 1)} className={buttonClass('secondary')}>
              {t('Previous')}
            </button>
            <span className="text-sm text-muted">{t('{n} of {total}', { n: index + 1, total: questions.length })}</span>
            <button type="button" disabled={last} onClick={() => go(index + 1)} className={buttonClass('secondary')}>
              {t('Next')}
            </button>
          </div>
        )}
      </div>

      {/* Sticks under the course header while it is sticky (CourseLayout.tsx: a window at least 640px tall). */}
      <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start [@media(min-height:640px)_and_(min-width:64rem)]:top-[calc(var(--course-header,0px)+0.25rem)]">
        <TimeLeft ms={timeLeft} endAt={sub.end_at} />
        {closing && timeLeft != null && <p className="text-xs text-muted">{closingText()}</p>}
        <Card title={t('Questions')}>
          <ol className="grid grid-cols-5 gap-1.5">
            {questions.map((q, i) => {
              const n = numberOf.get(String(q.id));
              if (n == null) return null;
              const done = isAnswered(q, answers[String(q.id)] ?? null);
              const reachable = !oneAtATime || (!noGoingBack ? true : i >= index);
              const cls = `relative flex h-8 items-center justify-center rounded-md text-xs font-medium ${done ? 'bg-accent-600 text-white' : 'bg-fill'} ${oneAtATime && i === index ? 'ring-2 ring-accent-500' : ''}`;
              const label = t('Question {n}', { n }) + (done ? ` · ${t('answered')}` : '') + (flags[String(q.id)] ? ` · ${t('flagged')}` : '');
              return (
                <li key={q.id}>
                  {oneAtATime ? (
                    <button type="button" disabled={!reachable || i === index} onClick={() => go(i)} aria-label={label} className={`${cls} w-full disabled:cursor-default`}>
                      {n}
                      {flags[String(q.id)] && <FlagDot />}
                    </button>
                  ) : (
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
                  )}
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
            <Spinner label={t('Submitting…')} />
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
  );
}

/**
 * The time left, red in the last minute; until Canvas has said it, when the attempt ends, as plain text; nothing for an
 * attempt with no end. A `timer` is not read out as it changes.
 * `tight`: only the clock and the time on a phone, where the words do not fit beside the editor's button.
 */
function TimeLeft({ ms, endAt, tight = false, className = '' }: { ms: number | null; endAt?: string | null; tight?: boolean; className?: string }) {
  if (ms == null) return endAt ? <p className={`text-sm text-muted ${className}`}>{t('Ends at {time}', { time: formatEnd(endAt) })}</p> : null;
  const time = formatTimeLeft(ms);
  return (
    <div role="timer" className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium tabular-nums ${ms < 60_000 ? 'border-red-300 text-red-700 dark:border-red-800 dark:text-red-300' : 'border-edge'} ${className}`}>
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
    <section id={`question-${q.id}`} className="scroll-mt-24 rounded-xl border border-edge bg-surface p-4">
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
  return <span className="text-xs text-muted">{state === 'saved' ? t('Saved') : t('Saving…')}</span>;
}
