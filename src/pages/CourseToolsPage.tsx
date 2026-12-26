import { type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import type { Assignment, Collaboration, Conference, CourseTab, OutcomeResult, Quiz } from '../api/types';
import { assignmentStatus } from '../components/AssignmentList';
import { ToolCard } from '../components/ToolCard';
import { Card, EmptyState, ErrorMessage, linkClass, rowsClass, Spinner, stackClass } from '../components/ui';
import { OutcomeHistory } from '../components/OutcomeHistory';
import { useAuth } from '../context/AuthContext';
import { useAssignments, useCollaborations, useConferences, useCourseQuizzes, useCourseTabs, useOutcomeResults } from '../hooks/useCanvasData';
import { TONE_CLASSES } from '../lib/assignmentState';
import { conferenceState, externalTools, isAttendanceTool, isQuiz, unmappedTabs } from '../lib/canvasTab';
import { formatDue, formatPoints } from '../lib/format';
import { loadFailure } from '../lib/loadFailure';
import { quizTakePath } from '../lib/quizTaking';
import { t } from '../i18n';
import { useKept } from '../context/TrailContext';

// The "Tools" tab: the course's quizzes (graded ones from the assignments, practice quizzes and surveys from the quiz
// list, which Canvas refuses when the Quizzes tab is hidden), its outcomes, conferences and collaborations (when its Canvas menu has them),
// the external tools in its Canvas menu (attendance and the like), and under "More from Canvas" every other entry of the
// menu Courseline has no screen for (lib/canvasTab.ts COURSELINE_TAB). Canvas will not let tools and its own pages be
// shown inside Courseline, so each opens in a new tab, without Canvas's menus.

const PRACTICE_LABEL: Record<string, string> = { practice_quiz: 'Practice quiz', survey: 'Survey', graded_survey: 'Graded survey' };

function Quizzes({ courseId, list, practice }: { courseId: number; list: Assignment[]; practice: Quiz[] }) {
  // With a token, a classic quiz is taken here (pages/QuizTakePage/); a New Quiz, and anything without a token, in Canvas.
  const token = useAuth().source === 'token';
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {/* Not assignments (no grade): practice quizzes and ungraded surveys, from the quiz list. */}
      {practice.map((q) => (
        <li key={`quiz:${q.id}`}>
          <ToolCard
            url={q.html_url ?? `/courses/${courseId}/quizzes/${q.id}`}
            to={token ? `/courses/${courseId}/quizzes/${q.id}/take` : undefined}
            name={q.title}
            icon="quiz"
            detail={t(PRACTICE_LABEL[q.quiz_type ?? ''] ?? 'Practice quiz')}
          />
        </li>
      ))}
      {list.map((a) => {
        const st = assignmentStatus(a);
        return (
          <li key={a.id}>
            <ToolCard
              url={a.html_url}
              to={(token && quizTakePath(courseId, a)) || undefined}
              name={a.name}
              icon="quiz"
              detail={formatDue(a.due_at)}
              aside={<span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${st.className}`}>{st.label}</span>}
            />
          </li>
        );
      })}
    </ul>
  );
}

function Tools({ list }: { list: CourseTab[] }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {list.map((tab) => (
        <li key={tab.id}>
          <ToolCard url={tab.html_url} name={tab.label} icon={isAttendanceTool(tab.label) ? 'attendance' : 'externalTool'} />
        </li>
      ))}
    </ul>
  );
}

const pill = 'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium';

function Outcomes({ courseId, list }: { courseId: number; list: OutcomeResult[] }) {
  // The outcome whose past results are open (one at a time).
  const [open, setOpen] = useKept<number | null>('outcome', null);
  if (!list.length) return <EmptyState>{t('This course has no outcomes.')}</EmptyState>;
  return (
    <ul className={rowsClass(2)}>
      {list.map((o) => (
        <li key={o.id} className="py-2">
          <div className="flex items-center gap-3">
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{o.title}</span>
              {o.rating && <span className="block text-xs text-muted">{o.rating}</span>}
              {o.score !== null && (
                <button type="button" aria-expanded={open === o.id} onClick={() => setOpen(open === o.id ? null : o.id)} className={`text-xs ${linkClass}`}>
                  {open === o.id ? t('Hide past results') : t('Past results')}
                </button>
              )}
            </span>
            {o.score !== null && (
              <span className="text-xs tabular-nums text-muted">
                {o.points_possible !== undefined ? t('{score} of {points}', { score: formatPoints(o.score), points: formatPoints(o.points_possible) }) : formatPoints(o.score)}
              </span>
            )}
            <span className={`${pill} ${o.mastered ? TONE_CLASSES.done : 'bg-fill text-muted'}`}>
              {o.score === null ? t('Not assessed yet') : o.mastered ? t('Mastered') : o.mastered === false ? t('Not mastered yet') : t('Assessed')}
            </span>
          </div>
          {open === o.id && (
            <div className="mt-2 border-l-2 border-separator pl-3">
              <OutcomeHistory courseId={courseId} outcomeId={o.id} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const CONFERENCE_STATE = { live: 'In progress', ended: 'Ended', notStarted: 'Not started' } as const;

function Conferences({ courseId, list }: { courseId: number; list: Conference[] }) {
  if (!list.length) return <EmptyState>{t('This course has no conferences.')}</EmptyState>;
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {list.map((c) => {
        const state = conferenceState(c);
        // Canvas's own Join button; a finished one opens the course's conferences (its recordings are there).
        const url = state === 'live' ? `/courses/${courseId}/conferences/${c.id}/join` : `/courses/${courseId}/conferences`;
        return (
          <li key={c.id}>
            <ToolCard
              url={url}
              name={c.title}
              icon="discussion"
              detail={state === 'live' ? t('Join') : undefined}
              aside={<span className={`${pill} ${state === 'live' ? TONE_CLASSES.done : 'bg-fill text-muted'}`}>{t(CONFERENCE_STATE[state])}</span>}
            />
          </li>
        );
      })}
    </ul>
  );
}

function Collaborations({ courseId, list }: { courseId: number; list: Collaboration[] }) {
  if (!list.length) return <EmptyState>{t('This course has no collaborations.')}</EmptyState>;
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {list.map((c) => (
        <li key={c.id}>
          {/* Canvas's own address for it sends the student on to the shared document. */}
          <ToolCard url={`/courses/${courseId}/collaborations/${c.id}`} name={c.title || t('Collaboration')} icon="fileText" detail={c.user_name ?? undefined} />
        </li>
      ))}
    </ul>
  );
}

/** A section drawn from Canvas data: its result, a spinner, or the error. `null` data (Canvas refused) is handled by the caller. */
function Section<T>({ title, query, children }: { title: string; query: { data?: T | null; error?: Error; refetch: () => void }; children: (data: T) => ReactNode }) {
  return (
    <Card title={title}>
      {query.error ? <ErrorMessage error={query.error} onRetry={query.refetch} /> : query.data == null ? <Spinner /> : children(query.data)}
    </Card>
  );
}

export function CourseToolsPage() {
  const courseId = Number(useParams().courseId);
  const { user } = useAuth();
  const tabs = useCourseTabs(courseId);
  const assignments = useAssignments(courseId);
  const quizzes = (assignments.data ?? []).filter(isQuiz);
  const quizList = useCourseQuizzes(courseId);
  const practice = (quizList.data ?? []).filter((q) => q.assignment_id == null);
  const menu = tabs.data ?? [];
  const tools = externalTools(menu);
  const tab = (id: string) => menu.find((m) => m.id === id);

  // Outcomes, conferences and collaborations are read only when the menu has them. When Canvas refuses one (null), its
  // menu entry joins "More from Canvas" instead.
  const outcomesTab = tab('outcomes');
  const conferencesTab = tab('conferences');
  const collaborationsTab = tab('collaborations');
  const outcomes = useOutcomeResults(courseId, user?.id, !!outcomesTab);
  const conferences = useConferences(courseId, !!conferencesTab);
  const collaborations = useCollaborations(courseId, !!collaborationsTab);
  const refusedTabs = [
    outcomes.data === null && !outcomes.error && outcomesTab,
    conferences.data === null && !conferences.error && conferencesTab,
    collaborations.data === null && !collaborations.error && collaborationsTab,
  ].filter((x): x is CourseTab => !!x);
  const more = [...unmappedTabs(menu), ...refusedTabs].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  return (
    <div className={stackClass}>
      {loadFailure(assignments.error) && <Card title={t('Quizzes')}><ErrorMessage error={assignments.error!} onRetry={assignments.refetch} /></Card>}
      {(quizzes.length > 0 || practice.length > 0 || !assignments.data) && !assignments.error && (
        <Card title={t('Quizzes')}>{assignments.data ? <Quizzes courseId={courseId} list={quizzes} practice={practice} /> : <Spinner />}</Card>
      )}
      {outcomesTab && outcomes.data !== null && (
        <Section title={outcomesTab.label || t('Outcomes')} query={outcomes}>
          {(list) => <Outcomes courseId={courseId} list={list} />}
        </Section>
      )}
      {conferencesTab && conferences.data !== null && (
        <Section title={conferencesTab.label || t('Conferences')} query={conferences}>
          {(list) => <Conferences courseId={courseId} list={list} />}
        </Section>
      )}
      {collaborationsTab && collaborations.data !== null && (
        <Section title={collaborationsTab.label || t('Collaborations')} query={collaborations}>
          {(list) => <Collaborations courseId={courseId} list={list} />}
        </Section>
      )}
      <Card title={t('Tools')}>
        {/* About the tools: not on a phone when there are none. */}
        <p className={`-mt-1 mb-3 text-sm text-muted ${tabs.data && !tools.length ? 'max-md:hidden' : ''}`}>{t('Canvas does not let other sites show these inside them, so each opens in a new tab, without Canvas’s menus.')}</p>
        {tabs.error ? (
          <ErrorMessage error={tabs.error} onRetry={tabs.refetch} />
        ) : !tabs.data ? (
          <Spinner />
        ) : tools.length ? (
          <Tools list={tools} />
        ) : (
          <EmptyState>{t('This course has no tools in its Canvas menu.')}</EmptyState>
        )}
      </Card>
      {more.length > 0 && (
        <Card title={t('More from Canvas')}>
          <p className="-mt-1 mb-3 text-sm text-muted">{t('Courseline does not show these parts of the course, so each opens in Canvas, in a new tab.')}</p>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {more.map((m) => (
              <li key={m.id}>
                <ToolCard url={m.html_url} name={m.label} icon="newWindow" detail={t('Open in Canvas')} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
