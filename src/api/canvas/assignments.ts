// Assignments, submissions, quizzes, grading periods and schemes, read state and peer reviews.

import { CanvasApiError, type CanvasClient } from '../client';
import type { Assignment, AssignmentGroup, Quiz, QuizQuestion, QuizSubmission, Submission, UpcomingEvent, Enrollment, GradingPeriod, PeerReviewTask, RubricSelfAssessment, GradingStandard, SubmittedFile, CanvasId, CustomGradeStatus, Reviewee, RubricScores, RubricAssessmentRecord } from '../types';
import { orHidden, orNull } from './shared';

/** One submission's read state in Canvas (see getSubmissionReadStates). */
export interface SubmissionReadState {
  assignmentId: number;
  /** Something on it is unread in Canvas: the grade, a comment or the rubric. */
  unread: boolean;
  /** Comments not yet seen (Canvas counts 0 once the submission is read). */
  unreadComments: number;
}

/** A grade of the student's, by assignment (see getGradedScores). */
export interface GradedScore {
  assignment_id: number;
  score?: number | null;
  grade?: string | null;
}
const GRADED_MAX = 500;

const CUSTOM_GRADE_STATUSES = `query CourselineCustomGradeStatuses($courseId: ID!) {
  course(id: $courseId) { customGradeStatusesConnection { nodes { _id name color } } }
}`;

const SUBMISSION_READ_STATES = `query CourselineSubmissionReadStates($courseId: ID!, $after: String) {
  course(id: $courseId) {
    submissionsConnection(first: 100, after: $after, filter: { states: [unsubmitted, submitted, pending_review, graded] }) {
      nodes { readState unreadCommentCount hasUnreadRubricAssessment assignment { _id } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

// gaps/assignments: GraphQL for the assignment page.
const PEER_REVIEW_TASKS = `query CourselinePeerReviews($id: ID!) {
  assignment(id: $id) {
    assessmentRequestsForCurrentUser { _id workflowState available anonymousId anonymizedUser { _id name } }
  }
}`;
const RUBRIC_SELF_ASSESSMENT = `query CourselineRubricSelfAssessment($id: ID!) {
  assignment(id: $id) { rubricSelfAssessmentEnabled canUpdateRubricSelfAssessment rubricAssociation { _id } }
}`;
// The rubrics filled in for one submission that the student may see: the teacher's, their own, classmates'.
const RUBRIC_ASSESSMENTS = `query CourselineRubricAssessments($id: ID!) {
  legacyNode(_id: $id, type: Submission) {
    ... on Submission {
      rubricAssessmentsConnection {
        nodes { _id assessmentType assessor { _id } assessmentRatings { points comments description criterion { _id } } }
      }
    }
  }
}`;

/** Where one student's submission is: by user id, or by its anonymous id when peer reviews are anonymous. */
function submissionPath(courseId: number, assignmentId: number, who: Reviewee): string {
  const base = `/courses/${courseId}/assignments/${assignmentId}`;
  return 'userId' in who ? `${base}/submissions/${who.userId}` : `${base}/anonymous_submissions/${encodeURIComponent(who.anonymousId)}`;
}

/** A filled-in rubric as Canvas takes it: `criterion_<id>: { points, rating_id, comments }`, empty fields left out. */
function rubricParams(scores: RubricScores): Record<string, Record<string, string | number>> {
  const out: Record<string, Record<string, string | number>> = {};
  for (const [id, s] of Object.entries(scores)) {
    const row: Record<string, string | number> = {};
    if (s.points != null && Number.isFinite(s.points)) row.points = s.points;
    if (s.rating_id) row.rating_id = s.rating_id;
    if (s.comments?.trim()) row.comments = s.comments.trim();
    if (Object.keys(row).length) out[`criterion_${id}`] = row;
  }
  return out;
}

export function assignmentsApi(client: CanvasClient) {
  return {
    /**
     * Assignments for one course, including the user's own submission (score, status).
     * Fanning this out across every course is how you hit rate limits — only
     * fetch per course when the user opens it.
     * TODO: `bucket` param (upcoming/overdue/undated) can filter server-side.
     */
    getAssignments: (courseId: number) =>
      client.getAll<Assignment>(`/courses/${courseId}/assignments`, {
        include: ['submission'],
        order_by: 'due_at',
      }),

    /**
     * The gradebook structure: assignment groups (with weights and drop rules), each with its
     * assignments and your submission to them. One call instead of a fan-out per group.
     * score_statistics (class min/median/max) is requested too, but some Canvas installs reject it,
     * so on a plain 400 we retry without it.
     */
    getAssignmentGroups: async (courseId: number, gradingPeriodId?: number): Promise<AssignmentGroup[]> => {
      const path = `/courses/${courseId}/assignment_groups`;
      // grading_period_id (grades area): only that period's assignments, as Canvas's Grades page shows them.
      const base = { scope_assignments_to_student: true, ...(gradingPeriodId != null ? { grading_period_id: gradingPeriodId } : {}) };
      try {
        return await client.getAll<AssignmentGroup>(path, { ...base, include: ['assignments', 'submission', 'score_statistics'] });
      } catch (err) {
        if (!(err instanceof CanvasApiError) || err.kind !== 'unknown') throw err;
        return client.getAll<AssignmentGroup>(path, { ...base, include: ['assignments', 'submission'] });
      }
    },

    /** One assignment with full details (description HTML, rubric, lock info). */
    /** One assignment with your submission and the class statistics (high/low/median), retried without them on a 400. */
    getAssignment: async (courseId: number, assignmentId: number) => {
      const path = `/courses/${courseId}/assignments/${assignmentId}`;
      try {
        return await client.get<Assignment>(path, { include: ['submission', 'score_statistics'] });
      } catch (err) {
        if (!(err instanceof CanvasApiError) || err.kind !== 'unknown') throw err;
        return client.get<Assignment>(path, { include: ['submission'] });
      }
    },

    /**
     * The current user's submission, with teacher comments and rubric scores.
     * `self` is an alias for the current user. QUIRK: comments/rubric_assessment are
     * only returned when explicitly included here — the `include[]=submission` on the
     * assignment endpoint doesn't carry them.
     */
    getMySubmission: (courseId: number, assignmentId: number, opts: { history?: boolean } = {}) =>
      client.get<Submission>(`/courses/${courseId}/assignments/${assignmentId}/submissions/self`, {
        include: ['submission_comments', 'rubric_assessment', ...(opts.history ? ['submission_history'] : [])],
      }),

    // --- Quizzes (classic only; New Quizzes are an external tool with no student API) ---------------------------

    getQuizzes: (courseId: number) => client.getAll<Quiz>(`/courses/${courseId}/quizzes`),

    /** Past-due work the student has not handed in, across every course (`filter[]=submittable`: what can still be). */
    getMissingSubmissions: () => client.getAll<Assignment>('/users/self/missing_submissions', { filter: ['submittable'] }),

    /**
     * The student's graded work across their current courses, newest grade first, as scores by assignment: the planner
     * says that something is graded, not the grade. The newest GRADED_MAX; null when Canvas refuses.
     */
    getGradedScores: (): Promise<GradedScore[] | null> =>
      orHidden(async () => {
        const { items } = await client.getUpTo<GradedScore>('/users/self/graded_submissions', { only_current_enrollments: true, only_published_assignments: true }, GRADED_MAX);
        return items.map(({ assignment_id, score, grade }) => ({ assignment_id, score, grade }));
      }),

    /**
     * The course's classic quizzes for the Tools tab, practice quizzes and ungraded surveys included (they are not
     * assignments, so the assignment list never has them). Null when Canvas refuses: a hidden Quizzes tab.
     */
    getCourseQuizzes: (courseId: number): Promise<Quiz[] | null> => orHidden(() => client.getAll<Quiz>(`/courses/${courseId}/quizzes`)),

    /** The student's own submission to a quiz (Canvas answers with just theirs). */
    getMyQuizSubmissions: async (courseId: number, quizId: number): Promise<QuizSubmission[]> =>
      (await client.get<{ quiz_submissions?: QuizSubmission[] }>(`/courses/${courseId}/quizzes/${quizId}/submissions`)).quiz_submissions ?? [],

    /**
     * The questions as they were in one attempt, with the answers' weights (which ones are right) when Canvas
     * lets the student see them. Many schools refuse this to students; getQuizSubmissionQuestions is the fallback.
     */
    getQuizQuestionsForAttempt: (courseId: number, quizId: number, quizSubmissionId: number, attempt: number) =>
      client.getAll<QuizQuestion>(`/courses/${courseId}/quizzes/${quizId}/questions`, { quiz_submission_id: quizSubmissionId, quiz_submission_attempt: attempt }),

    /** The questions of the student's quiz submission, each with the answer they gave (no weights). */
    getQuizSubmissionQuestions: async (quizSubmissionId: number): Promise<QuizQuestion[]> => {
      const res = await client.get<{ quiz_submission_questions?: (QuizQuestion & { quiz_question?: QuizQuestion })[] }>(`/quiz_submissions/${quizSubmissionId}/questions`, {
        include: ['quiz_question'],
      });
      // Depending on the Canvas version the question comes merged in or nested under quiz_question.
      return (res.quiz_submission_questions ?? []).map(({ quiz_question, ...q }) => ({ ...quiz_question, ...q, id: q.id ?? quiz_question?.id }) as QuizQuestion);
    },

    // --- Read state (what Canvas shows as unread) ------------------------------------------------------------------

    /**
     * Canvas's read state of every submission of the student's in a course: unread when a grade, comment or rubric
     * score came in that the student has not looked at. GraphQL, because REST gives a submission's read_status only by
     * marking it read. A student is answered with their own submissions only. Paged by 100.
     */
    getSubmissionReadStates: async (courseId: number): Promise<SubmissionReadState[]> => {
      type Page = {
        course: {
          submissionsConnection: {
            nodes: { readState?: string | null; unreadCommentCount?: number | null; hasUnreadRubricAssessment?: boolean | null; assignment?: { _id: string } | null }[];
            pageInfo: { hasNextPage: boolean; endCursor: string | null };
          } | null;
        } | null;
      };
      const out: SubmissionReadState[] = [];
      let after: string | null = null;
      for (let page = 0; page < 50; page++) {
        const data: Page = await client.graphql<Page>(SUBMISSION_READ_STATES, { courseId: String(courseId), after });
        const conn = data.course?.submissionsConnection;
        if (!conn) break;
        for (const n of conn.nodes) {
          const id = Number(n.assignment?._id);
          if (!Number.isInteger(id)) continue;
          const unreadComments = n.unreadCommentCount ?? 0;
          out.push({ assignmentId: id, unread: n.readState === 'unread' || unreadComments > 0 || !!n.hasUnreadRubricAssessment, unreadComments });
        }
        if (!conn.pageInfo.hasNextPage || !conn.pageInfo.endCursor) break;
        after = conn.pageInfo.endCursor;
      }
      return out;
    },

    /**
     * Marks the student's submission read in Canvas (grade, comments and rubric: the dot in Canvas goes too), then its
     * comments as viewed, which Canvas counts apart and an older Canvas may not know (that second step may fail quietly).
     * QUIRK: needs the real user id, like the comment PUT.
     */
    markSubmissionRead: async (courseId: number, assignmentId: number, userId: number) => {
      const path = `/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}/read`;
      await client.send<void>('PUT', path);
      await client.send<void>('PUT', `${path}/comment`).catch(() => {});
    },

    /**
     * Post a comment on your own submission (what the Reply box does). Students are
     * allowed to comment on their own submissions, even before submitting anything.
     * QUIRK: the user id must be the real id; `self` isn't accepted on this PUT.
     */

    postSubmissionComment: (courseId: number, assignmentId: number, userId: number, text: string, fileIds: number[] = [], opts: { group?: boolean } = {}) =>
      client.send<Submission>('PUT', `/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}`, {
        // group_comment: on a group assignment, the comment goes to every member's submission.
        comment: { text_comment: text, ...(fileIds.length ? { file_ids: fileIds } : {}), ...(opts.group ? { group_comment: true } : {}) },
      }),

    /** The student's group for a group assignment: everyone in it, the student too. */
    getAssignmentTeammates: (courseId: number, assignmentId: number, userId: number) =>
      client.getAll<{ id: CanvasId; name: string; avatar_url?: string | null; pronouns?: string | null }>(`/courses/${courseId}/assignments/${assignmentId}/users/${userId}/group_members`),

    /** Upload one file for a submission (all three steps); returns the new file's id. Pass the ids to submitAssignment. */
    uploadSubmissionFile: (courseId: number, assignmentId: number, file: File) =>
      client.uploadFile(`/courses/${courseId}/assignments/${assignmentId}/submissions/self/files`, file),

    /**
     * Upload an image or document to put in a text entry, into your files' "Uploaded Media" folder, as Canvas's editor
     * does. Returns the file (its `uuid` is the verifier the embedded address needs).
     */
    uploadEditorFile: (file: File) => client.uploadFile('/users/self/files', file, { parent_folder_path: 'Uploaded Media' }),

    /** Submit an assignment via text entry, file upload or a website address (`online_url`). */
    submitAssignment: (
      courseId: number,
      assignmentId: number,
      submission: { submission_type: string; body?: string; file_ids?: number[]; url?: string }
    ) =>
      client.send<Submission>('POST', `/courses/${courseId}/assignments/${assignmentId}/submissions`, {
        submission,
      }),

    /**
     * Upcoming assignments + calendar events across all courses in one call.
     * Cheaper than per-course assignment fetches for the dashboard.
     * QUIRK: returns events too (type 'event'); we keep only type 'assignment'.
     * QUIRK: this endpoint isn't paginated the same way and may include
     * already-submitted work; check assignment.submission if you add that include.
     */
    getUpcoming: async (): Promise<UpcomingEvent[]> => {
      const events = await client.get<UpcomingEvent[]>('/users/self/upcoming_events');
      return events.filter((e) => e.type === 'assignment' && e.assignment);
    },

    // --- Grades area: grading periods ---

    /** The course's grading periods, by start date. Not paginated in practice (one page of 100); [] when none. */
    getGradingPeriods: async (courseId: number): Promise<GradingPeriod[]> => {
      const res = await client.get<{ grading_periods?: GradingPeriod[] }>(`/courses/${courseId}/grading_periods`, { per_page: 100 });
      return [...(res.grading_periods ?? [])].sort((a, b) => (a.start_date ?? '').localeCompare(b.start_date ?? ''));
    },

    /** Your grade in one grading period (Canvas's own figures), from your student enrollment; null when there is none. */
    getPeriodGrades: async (courseId: number, gradingPeriodId: number): Promise<NonNullable<Enrollment['grades']> | null> => {
      const list = await client.getAll<Enrollment>(`/courses/${courseId}/enrollments`, { user_id: 'self', type: ['StudentEnrollment'], grading_period_id: gradingPeriodId });
      return list.find((e) => e.grades)?.grades ?? null;
    },

    // --- Grades area: letter grading schemes ---

    /**
     * The course's letter grading scheme (its `grading_standard_id`), the letters sorted from the highest bound down.
     * Read from the course's own standard; when Canvas refuses that (some schools let students list standards only),
     * found in the list of standards visible in the course. null when Canvas refuses both or the scheme is empty.
     */
    getGradingStandard: async (courseId: number, standardId: number): Promise<GradingStandard | null> => {
      const usable = (s: GradingStandard | null | undefined) =>
        s && Array.isArray(s.grading_scheme) && s.grading_scheme.length ? { ...s, grading_scheme: [...s.grading_scheme].sort((a, b) => b.value - a.value) } : null;
      const one = await orNull(client.get<GradingStandard>(`/courses/${courseId}/grading_standards/${standardId}`));
      if (one) return usable(one);
      const list = await orNull(client.getAll<GradingStandard>(`/courses/${courseId}/grading_standards`));
      return usable(list?.find((s) => s.id === standardId));
    },

    // --- Assignment page and submissions (gaps/assignments) -------------------------------------------------------

    /**
     * Every file the student handed in to a course's assignments, every attempt, newest first (once each). Canvas
     * keeps them in the student's own "Submissions" folder, which names a course only by its name, so they are read
     * from the submissions: one list for the course, with each submission's history.
     */
    getSubmittedFiles: async (courseId: number): Promise<SubmittedFile[]> => {
      const subs = await client.getAll<Submission & { assignment_id: number }>(`/courses/${courseId}/students/submissions`, {
        student_ids: ['self'],
        include: ['submission_history'],
      });
      const seen = new Set<string>();
      const out: SubmittedFile[] = [];
      for (const s of subs) {
        const attempts = s.submission_history?.length ? s.submission_history : [s];
        for (const a of attempts) {
          for (const file of a.attachments ?? []) {
            if (seen.has(String(file.id))) continue;
            seen.add(String(file.id));
            out.push({ file, assignmentId: Number(s.assignment_id), attempt: a.attempt ?? null, submittedAt: a.submitted_at ?? null });
          }
        }
      }
      return out.sort((x, y) => String(y.submittedAt ?? '').localeCompare(String(x.submittedAt ?? '')));
    },

    /**
     * The classmates' work the student was asked to review on one assignment. GraphQL, because the REST peer_reviews
     * list answers a student only with the reviews of their own work. `anonymizedUser` is null when reviews are anonymous.
     */
    getPeerReviewTasks: async (assignmentId: number): Promise<PeerReviewTask[]> => {
      type Answer = {
        assignment: {
          assessmentRequestsForCurrentUser:
            | { _id: string; workflowState: string; available?: boolean | null; anonymousId?: string | null; anonymizedUser?: { _id: string; name?: string | null } | null }[]
            | null;
        } | null;
      };
      const data = await client.graphql<Answer>(PEER_REVIEW_TASKS, { id: String(assignmentId) });
      return (data.assignment?.assessmentRequestsForCurrentUser ?? []).map((r) => ({
        id: r._id,
        workflowState: r.workflowState,
        ...(r.available != null ? { available: r.available } : {}),
        ...(r.anonymizedUser ? { userId: Number(r.anonymizedUser._id), userName: r.anonymizedUser.name ?? undefined } : {}),
        ...(r.anonymousId ? { anonymousId: r.anonymousId } : {}),
      }));
    },

    /**
     * The school's own submission statuses for a course (GraphQL only; REST gives a submission just the status id).
     * [] when Canvas refuses or does not have them.
     */
    getCustomGradeStatuses: async (courseId: number): Promise<CustomGradeStatus[]> => {
      try {
        type Answer = { course: { customGradeStatusesConnection?: { nodes: { _id: string; name: string; color?: string | null }[] } | null } | null };
        const data = await client.graphql<Answer>(CUSTOM_GRADE_STATUSES, { courseId: String(courseId) });
        return (data.course?.customGradeStatusesConnection?.nodes ?? []).map((n) => ({ id: Number(n._id), name: n.name, color: n.color ?? null }));
      } catch {
        return [];
      }
    },

    /**
     * Whether the student may fill in the rubric for themselves (once: canUpdate turns false after), and the rubric's
     * association, which assessWithRubric needs. GraphQL only.
     */
    getRubricSelfAssessment: async (assignmentId: number): Promise<RubricSelfAssessment> => {
      type Answer = { assignment: { rubricSelfAssessmentEnabled?: boolean | null; canUpdateRubricSelfAssessment?: boolean | null; rubricAssociation?: { _id: string } | null } | null };
      const data = await client.graphql<Answer>(RUBRIC_SELF_ASSESSMENT, { id: String(assignmentId) });
      const association = Number(data.assignment?.rubricAssociation?._id);
      return {
        enabled: !!data.assignment?.rubricSelfAssessmentEnabled,
        canUpdate: !!data.assignment?.canUpdateRubricSelfAssessment,
        associationId: Number.isFinite(association) && association > 0 ? association : null,
      };
    },

    /**
     * The rubrics filled in for a submission that the student may see (GraphQL, by the submission's id): the teacher's
     * once posted, the student's self-assessment, classmates' peer reviews, or, on a classmate's work, the student's own
     * review. [] when Canvas refuses: what is shown then is only REST's rubric_assessment (the teacher's).
     */
    getRubricAssessments: async (submissionId: number): Promise<RubricAssessmentRecord[]> => {
      type Rating = { points?: number | null; comments?: string | null; description?: string | null; criterion?: { _id: string } | null };
      type Node = { _id: string; assessmentType: string; assessor?: { _id: string } | null; assessmentRatings?: Rating[] | null };
      try {
        const data = await client.graphql<{ legacyNode: { rubricAssessmentsConnection?: { nodes: Node[] } | null } | null }>(RUBRIC_ASSESSMENTS, { id: String(submissionId) });
        return (data.legacyNode?.rubricAssessmentsConnection?.nodes ?? []).map((n) => {
          const scores: RubricScores = {};
          for (const r of n.assessmentRatings ?? []) {
            if (r.criterion?._id) scores[r.criterion._id] = { points: r.points ?? null, comments: r.comments ?? null, description: r.description ?? null };
          }
          return { id: Number(n._id), type: n.assessmentType, assessorId: n.assessor ? Number(n.assessor._id) : null, scores };
        });
      } catch {
        return [];
      }
    },

    /**
     * Fill in the rubric for a submission: a classmate's (peer_review: completes the review) or the student's own
     * (self_assessment, accepted once). `assessmentId` updates one the student made before.
     */
    assessWithRubric: (courseId: number, associationId: number, who: Reviewee, type: 'peer_review' | 'self_assessment', scores: RubricScores, assessmentId?: number) =>
      client.send<{ id: CanvasId }>(
        assessmentId != null ? 'PUT' : 'POST',
        `/courses/${courseId}/rubric_associations/${associationId}/rubric_assessments${assessmentId != null ? `/${assessmentId}` : ''}`,
        {
          rubric_assessment: {
            ...('userId' in who ? { user_id: who.userId } : { anonymous_id: who.anonymousId }),
            assessment_type: type,
            ...rubricParams(scores),
          },
        },
      ),

    /**
     * A classmate's work the student reviews, with the comments the student may see on it (Canvas shows a reviewer
     * their own and, unless the reviews are anonymous, others'). Canvas leaves out the grade.
     */
    getClassmateSubmission: (courseId: number, assignmentId: number, who: Reviewee) =>
      client.get<Submission>(submissionPath(courseId, assignmentId, who), { include: ['submission_comments'] }),

    /** A comment on a classmate's work under review. Without a rubric, the first comment completes the review. */
    postPeerReviewComment: (courseId: number, assignmentId: number, who: Reviewee, text: string) =>
      client.send<Submission>('PUT', submissionPath(courseId, assignmentId, who), { comment: { text_comment: text } }),

    /**
     * Upload one file to attach to a comment on the student's submission (all three steps); pass the ids to
     * postSubmissionComment. QUIRK: like the comment itself, this takes the real user id.
     */
    uploadSubmissionCommentFile: (courseId: number, assignmentId: number, userId: number, file: File) =>
      client.uploadFile(`/courses/${courseId}/assignments/${assignmentId}/submissions/${userId}/comments/files`, file),

    // --- end of gaps/assignments -----------------------------------------------------------------------------------
  };
}
