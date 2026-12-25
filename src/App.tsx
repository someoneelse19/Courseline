import { lazy, useEffect, useRef, type ComponentType } from 'react';
import { t } from './i18n';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CourseLayout } from './components/CourseLayout';
import { Layout } from './components/Layout';
import { EmptyCard, linkClass, PageTitle, Spinner } from './components/ui';
import { ExtensionPinnedSync } from './components/ExtensionPinnedSync';
import { NewCourses } from './components/NewCourses';
import { API_ONLY } from './edition';
import { useAuth } from './context/AuthContext';
import { CourseFilterProvider } from './context/CourseFilterContext';
import { CourseStyleProvider } from './context/CourseStyleContext';
import { DataProvider, useQueryStore } from './context/DataContext';
import { FileViewerProvider } from './context/FileViewerContext';
import { LeaveProvider } from './context/LeaveContext';
import { TrailProvider } from './context/TrailContext';
import { CoursesPage } from './pages/CoursesPage';
import { DashboardPage } from './pages/DashboardPage';
import { draftOwner } from './lib/editorHtml';
import { LoginPage } from './pages/LoginPage';
import { UnreachablePage } from './pages/UnreachablePage';
import { PrivacyPage } from './pages/PrivacyPage';

// The screens you land on are bundled with the app; the rest load the first time they are opened.
// Navigation runs in a transition, so the current screen stays up while the next one loads.
function lazyPage<K extends string, M extends Record<K, ComponentType>>(load: () => Promise<M>, name: K) {
  return lazy(() => load().then((m) => ({ default: m[name] })));
}
const AssignmentDetailPage = lazyPage(() => import('./pages/AssignmentDetailPage'), 'AssignmentDetailPage');
const PeerReviewPage = lazyPage(() => import('./pages/PeerReviewPage'), 'PeerReviewPage');
const QuizRedirect = lazyPage(() => import('./pages/QuizRedirect'), 'QuizRedirect');
const QuizTakePage = lazyPage(() => import('./pages/QuizTakePage'), 'QuizTakePage');
const ModuleItemRedirect = lazyPage(() => import('./pages/ModuleItemRedirect'), 'ModuleItemRedirect');
const AssignmentsPage = lazyPage(() => import('./pages/AssignmentsPage'), 'AssignmentsPage');
const CalendarPage = lazyPage(() => import('./pages/CalendarPage'), 'CalendarPage');
const MessagesPage = lazyPage(() => import('./pages/MessagesPage'), 'MessagesPage');
const CommunitiesPage = lazyPage(() => import('./pages/CommunitiesPage'), 'CommunitiesPage');
const CommunityPage = lazyPage(() => import('./pages/CommunityPage'), 'CommunityPage');
const CourseAnnouncementsPage =lazyPage(() => import('./pages/CourseAnnouncementsPage'), 'CourseAnnouncementsPage');
const CourseDiscussionsPage = lazyPage(() => import('./pages/CourseAnnouncementsPage'), 'CourseDiscussionsPage');
const AnnouncementPage = lazyPage(() => import('./pages/TopicPage'), 'AnnouncementPage');
const DiscussionPage = lazyPage(() => import('./pages/TopicPage'), 'DiscussionPage');
const GroupDiscussionPage = lazyPage(() => import('./pages/TopicPage'), 'GroupDiscussionPage');
const CourseToolsPage = lazyPage(() => import('./pages/CourseToolsPage'), 'CourseToolsPage');
const CourseSyllabusPage = lazyPage(() => import('./pages/CourseSyllabusPage'), 'CourseSyllabusPage'); // course tabs
const CourseDetailPage = lazyPage(() => import('./pages/CourseDetailPage'), 'CourseDetailPage');
const CourseFilesPage = lazyPage(() => import('./pages/CourseFilesPage'), 'CourseFilesPage');
const CourseGradesPage = lazyPage(() => import('./pages/CourseGradesPage'), 'CourseGradesPage');
const CoursePagesPage = lazyPage(() => import('./pages/CoursePagesPage'), 'CoursePagesPage');
const CoursePeoplePage = lazyPage(() => import('./pages/CoursePeoplePage'), 'CoursePeoplePage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');
// modules-links: a Canvas discussion_topics link, which may be a discussion or an announcement.
const TopicRedirect = lazyPage(() => import('./pages/TopicRedirect'), 'TopicRedirect');
// courses-groups
const GroupsPage = lazyPage(() => import('./pages/GroupsPage'), 'GroupsPage');
const GroupPage = lazyPage(() => import('./pages/GroupsPage'), 'GroupPage');
const MyFilesPage = lazyPage(() => import('./pages/MyFilesPage'), 'MyFilesPage');

/** New data arrived (the extension captured something): reload what is on screen in place, without remounting. */
function RefreshOnNewData({ version }: { version: string }) {
  const store = useQueryStore();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    store.refreshAll();
  }, [store, version]);
  return null;
}

/** /conversations?context_id=course_1&user_id=5 (Canvas's compose link) -> /messages/new with the same query. */
function ComposeRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/messages${new URLSearchParams(search).has('user_id') ? '/new' : ''}${search}`} replace />;
}

export default function App() {
  const { status, dataVersion, source, baseUrl, user } = useAuth();
  const { pathname } = useLocation();

  if (/^\/privacy\/?$/.test(pathname)) return <PrivacyPage />; // readable before signing in

  if (status === 'unauthenticated') return <LoginPage />;
  if (status === 'unreachable') return <UnreachablePage />;
  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <Spinner label={t('Signing in…')} />
      </div>
    );
  }

  return (
    // DataProvider lives inside the auth gate so logout wipes the cache, and is rebuilt when the way data arrives
    // changes (extension <-> token, or another Canvas). New captured data does NOT rebuild it: RefreshOnNewData
    // reloads what is on screen in place, so forms and scroll positions survive.
    <DataProvider key={`${source}:${baseUrl}`} owner={source === 'token' && user ? draftOwner(baseUrl, user.id) : null}>
      <RefreshOnNewData version={dataVersion} />
      <CourseFilterProvider>
      <CourseStyleProvider>
      <TrailProvider>
      <LeaveProvider>
      <FileViewerProvider>
      {!API_ONLY && <ExtensionPinnedSync />}
      <NewCourses />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/:courseId" element={<CourseLayout />}>
            {/* Pages is the default tab; /pages is the old URL for it. */}
            <Route index element={<CoursePagesPage />} />
            <Route path="pages" element={<Navigate to=".." relative="path" replace />} />
            <Route path="assignments" element={<CourseDetailPage />} />
            <Route path="announcements" element={<CourseAnnouncementsPage />} />
            <Route path="discussions" element={<CourseDiscussionsPage />} />
            <Route path="announcements/:topicId" element={<AnnouncementPage />} />
            <Route path="discussions/:topicId" element={<DiscussionPage />} />
            {/* modules-links: Canvas's own address for a discussion or an announcement, from links in Canvas HTML. */}
            <Route path="discussion_topics/:topicId" element={<TopicRedirect />} />
            <Route path="people" element={<CoursePeoplePage />} />
            <Route path="files" element={<CourseFilesPage />} />
            {/* The AI export tab was removed (Nov 19, 2026); old links land on the course. */}
            <Route path="export" element={<Navigate to=".." relative="path" replace />} />
            <Route path="grades" element={<CourseGradesPage />} />
            <Route path="tools" element={<CourseToolsPage />} />
            <Route path="syllabus" element={<CourseSyllabusPage />} />
            <Route path="assignments/:assignmentId" element={<AssignmentDetailPage />} />
            {/* One classmate's work to review (pages/PeerReviewPage.tsx; :reviewee is user-<id> or anonymous-<id>). */}
            <Route path="assignments/:assignmentId/peer-reviews/:reviewee" element={<PeerReviewPage />} />
            {/* A quiz linked from a page opens the assignment it is graded as (pages/QuizRedirect.tsx). */}
            <Route path="quizzes/:quizId" element={<QuizRedirect />} />
            {/* Taking a classic quiz in Courseline (pages/QuizTakePage/, token mode). */}
            <Route path="quizzes/:quizId/take" element={<QuizTakePage />} />
            {/* A link to one unit item opens that item (pages/ModuleItemRedirect.tsx). */}
            <Route path="modules/items/:itemId" element={<ModuleItemRedirect />} />
            {/* The full submission opens in an overlay on the assignment now (Nov 19, 2026); old links land there. */}
            <Route path="assignments/:assignmentId/submission" element={<Navigate to=".." relative="path" replace />} />
          </Route>
          <Route path="assignments" element={<AssignmentsPage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="messages" element={<MessagesPage />} />
          <Route path="messages/new" element={<MessagesPage />} />
          <Route path="messages/:conversationId" element={<MessagesPage />} />
          <Route path="communities" element={<CommunitiesPage />} />
          <Route path="communities/:courseId" element={<CommunityPage />} />
          <Route path="communities/:courseId/announcements/:topicId" element={<AnnouncementPage />} />
          <Route path="communities/:courseId/discussions/:topicId" element={<DiscussionPage />} />
          {/* courses-groups: student groups (a group's posts open on the same post pages as a course's). */}
          <Route path="groups" element={<GroupsPage />} />
          <Route path="groups/:groupId" element={<GroupPage />} />
          <Route path="groups/:groupId/announcements/:topicId" element={<GroupDiscussionPage />} />
          <Route path="groups/:groupId/discussions/:topicId" element={<GroupDiscussionPage />} />
          {/* courses-groups: the student's own files, a folder at a time (?folder=<id>). */}
          <Route path="files" element={<MyFilesPage />} />
          {/* Canvas's own Inbox address (its "message the teacher" links): the same screen, compose filled in. */}
          <Route path="conversations" element={<ComposeRedirect />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route
            path="*"
            element={
              <>
                <PageTitle>{t('Page not found')}</PageTitle>
                <EmptyCard>
                  {t('There is nothing at this address.')} <Link to="/" className={linkClass}>{t('Go home')}</Link>
                </EmptyCard>
              </>
            }
          />
        </Route>
      </Routes>
      </FileViewerProvider>
      </LeaveProvider>
      </TrailProvider>
      </CourseStyleProvider>
      </CourseFilterProvider>
    </DataProvider>
  );
}
