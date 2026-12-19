// Loaded before the app by visual/vite.config.ts: signs in to a fake Canvas (src/test/fakeCanvas.ts, the smoke test's,
// plus what the screens look empty without: an assignment due this week, a lecture, a conversation, a quiz with an attempt open) and fixes the date,
// so the screens are the same every day. Nothing is sent anywhere: every Canvas request is answered here, and one the
// fake Canvas has no answer for gets a 404, as a school's Canvas does for something it has off.
import { canvasPath, essay, fakeCanvasAnswer, lab, quiz } from '../src/test/fakeCanvas';

/** "Today" on every screen: a Monday in the fake course's term. */
const TODAY = Date.parse('2026-10-05T09:00:00Z');
const started = performance.now();
const RealDate = Date;
const now = () => TODAY + (performance.now() - started);
class FixedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length) super(...(args as [string]));
    else super(now());
  }
  static now() {
    return now();
  }
}
globalThis.Date = FixedDate as DateConstructor;

localStorage.setItem('courseline.credentials', JSON.stringify({ baseUrl: 'https://school.test', token: 'visual-check' }));
// Past the first run, unless the address asks for it (/?welcome).
if (!new URLSearchParams(location.search).has('welcome')) localStorage.setItem('courseline.welcome', 'done');

const conversation = {
  id: 501,
  subject: 'Lab report question',
  workflow_state: 'unread',
  last_message: 'Can I hand it in on Friday?',
  last_message_at: '2026-10-04T16:20:00Z',
  message_count: 2,
  participants: [
    { id: 42, name: 'Sam Student' },
    { id: 7, name: 'Prof Rivera' },
  ],
  context_name: 'Biology',
};
/** Due on the Wednesday of "today"'s week, not handed in yet: on the dashboard and in the calendar. */
const problemSet = { ...essay, id: 8, name: 'Problem set 3', due_at: '2026-10-07T21:59:00Z', points_possible: 15, submission_types: ['online_text_entry'], html_url: 'https://school.test/courses/1/assignments/8' };
const lecture = { id: 301, title: 'Lecture: Cells', start_at: '2026-10-06T08:00:00Z', end_at: '2026-10-06T09:30:00Z', context_code: 'course_1', workflow_state: 'active', location_name: 'Room 2.14', html_url: 'https://school.test/calendar?event_id=301' };
/** A classic practice quiz with an attempt open (taken at /courses/1/quizzes/70/take), a question of each main kind. */
const takenQuiz = {
  id: 70,
  title: 'Cells: check yourself',
  quiz_type: 'practice_quiz',
  description: '<p>Six short questions on this week\'s reading.</p>',
  time_limit: 30,
  allowed_attempts: 3,
  question_count: 6,
  points_possible: 6,
  question_types: ['multiple_choice_question', 'multiple_answers_question', 'fill_in_multiple_blanks_question', 'matching_question', 'numerical_question', 'essay_question'],
};
const openAttempt = { id: 900, attempt: 1, workflow_state: 'untaken', validation_token: 'fake', started_at: '2026-10-05T08:55:00Z', end_at: '2026-10-05T09:25:00Z' };
const attemptQuestions = [
  { id: 1, position: 1, question_type: 'multiple_choice_question', points_possible: 1, question_text: '<p>Which organelle makes most of the cell\'s ATP?</p>', answers: [{ id: 11, text: 'Nucleus' }, { id: 12, text: 'Mitochondrion' }, { id: 13, text: 'Ribosome' }], answer: 12 },
  { id: 2, position: 2, question_type: 'multiple_answers_question', points_possible: 1, question_text: '<p>Which are found in plant cells but not animal cells?</p>', answers: [{ id: 21, text: 'Cell wall' }, { id: 22, text: 'Chloroplasts' }, { id: 23, text: 'Mitochondria' }], answer: [21], flagged: true },
  { id: 3, position: 3, question_type: 'fill_in_multiple_blanks_question', points_possible: 1, question_text: '<p>DNA is copied during [phase], and the cell divides during [division].</p>' },
  { id: 4, position: 4, question_type: 'matching_question', points_possible: 1, question_text: '<p>Match each part to what it does.</p>', answers: [{ id: 41, left: 'Ribosome' }, { id: 42, left: 'Golgi apparatus' }], matches: [{ match_id: 401, text: 'Makes proteins' }, { match_id: 402, text: 'Packs and ships proteins' }] },
  { id: 5, position: 5, question_type: 'numerical_question', points_possible: 1, question_text: '<p>How many chromosomes does a human body cell have?</p>' },
  { id: 6, position: 6, question_type: 'essay_question', points_possible: 1, question_text: '<p>In two or three sentences, why do cells divide?</p>' },
];
const extra: Record<string, unknown> = {
  '/api/v1/courses/1/quizzes/70': takenQuiz,
  '/api/v1/courses/1/quizzes/70/submissions': { quiz_submissions: [openAttempt] },
  '/api/v1/courses/1/quizzes/70/submissions/900/time': { time_left: 1500 },
  '/api/v1/quiz_submissions/900/questions': { quiz_submission_questions: attemptQuestions },
  '/api/v1/courses/1/assignments': [lab, quiz, essay, problemSet],
  '/api/v1/courses/1/assignments/8': problemSet,
  '/api/v1/courses/1/assignment_groups': [{ id: 1, name: 'Labs', position: 1, group_weight: 0, assignments: [lab, quiz, essay, problemSet] }],
  '/api/v1/conversations': [conversation],
  '/api/v1/conversations/unread_count': { unread_count: '1' },
  '/api/v1/conversations/501': {
    ...conversation,
    messages: [
      { id: 2, author_id: 7, created_at: '2026-10-04T16:20:00Z', body: 'Can I hand it in on Friday?', participating_user_ids: [42, 7] },
      { id: 1, author_id: 42, created_at: '2026-10-04T15:02:00Z', body: 'Hello! The lab report needs one more day.', participating_user_ids: [42, 7] },
    ],
  },
};

function answer(url: URL): unknown {
  const path = canvasPath(url);
  if (path === '/api/v1/calendar_events') return url.searchParams.get('undated') === 'true' ? [] : [lecture];
  return path in extra ? extra[path] : fakeCanvasAnswer(url);
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href);
  if (!/\/api\/(v1\/|graphql)/.test(url.pathname)) return realFetch(input, init);
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  // The writes of the open quiz attempt (an answer, a flag) are taken; any other write is refused.
  const body = method === 'GET' ? answer(url) : canvasPath(url).startsWith('/api/v1/quiz_submissions/900/') ? {} : undefined;
  return body === undefined
    ? new Response(JSON.stringify({ errors: [{ message: 'Not in the fake Canvas' }] }), { status: 404, headers: { 'Content-Type': 'application/json' } })
    : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
