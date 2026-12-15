import { describe, expect, it } from 'vitest';
import { attemptsInfo, attemptSubmission, canvasHref, gradedDiscussionPath, parseRevieweeKey, peerReviewPagePath, peerReviewPath, peerReviewStatus, revieweeKey, revieweeOf, similarityReports, similarityStatus, submittedAttempts, taskFor } from './submissionInfo';

describe('gradedDiscussionPath', () => {
  it('links a graded discussion to its topic in Courseline', () => {
    expect(gradedDiscussionPath(1, { submission_types: ['discussion_topic'], discussion_topic: { id: 44 } })).toBe('/courses/1/discussions/44');
  });
  it('leaves other assignments, and a discussion type without its topic, alone', () => {
    expect(gradedDiscussionPath(1, { submission_types: ['online_upload'], discussion_topic: { id: 44 } })).toBeUndefined();
    expect(gradedDiscussionPath(1, { submission_types: ['discussion_topic'] })).toBeUndefined();
    expect(gradedDiscussionPath(1, { submission_types: ['discussion_topic'], discussion_topic: null })).toBeUndefined();
  });
});

describe('canvasHref', () => {
  it('roots a relative Canvas address on the Canvas host and keeps absolute ones', () => {
    expect(canvasHref('https://school.test', '/courses/1/x')).toBe('https://school.test/courses/1/x');
    expect(canvasHref('https://school.test', 'https://tii.test/r?1')).toBe('https://tii.test/r?1');
    expect(canvasHref('https://school.test', null)).toBeUndefined();
  });
});

describe('peer reviews', () => {
  it('names the reviewee by user id, else anonymous id, as one URL segment and back', () => {
    expect(revieweeOf({ userId: 7, anonymousId: 'x' })).toEqual({ userId: 7 });
    expect(revieweeOf({ anonymousId: 'aB3x' })).toEqual({ anonymousId: 'aB3x' });
    expect(revieweeOf({})).toBeNull();
    expect(revieweeKey({ userId: 7 })).toBe('user-7');
    expect(revieweeKey({ anonymousId: 'aB3x' })).toBe('anonymous-aB3x');
    expect(parseRevieweeKey('user-7')).toEqual({ userId: 7 });
    expect(parseRevieweeKey('anonymous-aB3x')).toEqual({ anonymousId: 'aB3x' });
    expect(parseRevieweeKey('user-x')).toBeNull();
    expect(parseRevieweeKey(undefined)).toBeNull();
  });

  it("opens a review on Courseline's own page, and finds its task again", () => {
    expect(peerReviewPagePath(1, 2, { userId: 7 })).toBe('/courses/1/assignments/2/peer-reviews/user-7');
    expect(peerReviewPagePath(1, 2, { anonymousId: 'a/b' })).toBe('/courses/1/assignments/2/peer-reviews/anonymous-a%2Fb');
    expect(peerReviewPagePath(1, 2, {})).toBeUndefined();
    const tasks = [{ id: '1', userId: 7 }, { id: '2', anonymousId: 'xY' }];
    expect(taskFor(tasks, { userId: 7 })?.id).toBe('1');
    expect(taskFor(tasks, { anonymousId: 'xY' })?.id).toBe('2');
    expect(taskFor(tasks, { userId: 8 })).toBeUndefined();
  });

  it('links a named review to the classmate and an anonymous one to the anonymous id', () => {
    expect(peerReviewPath(1, 2, { userId: 7 })).toBe('/courses/1/assignments/2/submissions/7');
    expect(peerReviewPath(1, 2, { anonymousId: 'aB3x' })).toBe('/courses/1/assignments/2/anonymous_submissions/aB3x');
    expect(peerReviewPath(1, 2, {})).toBeUndefined();
  });
  it('says done, to do, or waiting for the classmate', () => {
    expect(peerReviewStatus({ workflowState: 'completed', available: true })).toBe('done');
    expect(peerReviewStatus({ workflowState: 'assigned', available: true })).toBe('todo');
    expect(peerReviewStatus({ workflowState: 'assigned' })).toBe('todo');
    expect(peerReviewStatus({ workflowState: 'assigned', available: false })).toBe('waiting');
  });
});

describe('attemptsInfo', () => {
  it('is null for unlimited attempts', () => {
    expect(attemptsInfo({ allowed_attempts: -1 }, undefined)).toBeNull();
    expect(attemptsInfo({ allowed_attempts: null }, undefined)).toBeNull();
  });
  it('counts what is handed in against what is allowed', () => {
    expect(attemptsInfo({ allowed_attempts: 2 }, { workflow_state: 'unsubmitted', attempt: null })).toEqual({ allowed: 2, used: 0, left: 2 });
    expect(attemptsInfo({ allowed_attempts: 2 }, { workflow_state: 'submitted', attempt: 1 })).toEqual({ allowed: 2, used: 1, left: 1 });
    expect(attemptsInfo({ allowed_attempts: 2 }, { workflow_state: 'graded', attempt: 3 })).toEqual({ allowed: 2, used: 3, left: 0 });
  });
  it('counts no attempt for an automatic zero (graded, but nothing handed in)', () => {
    expect(attemptsInfo({ allowed_attempts: 1 }, { workflow_state: 'graded', attempt: null })).toEqual({ allowed: 1, used: 0, left: 1 });
  });
  it('adds the extra attempts a teacher granted', () => {
    expect(attemptsInfo({ allowed_attempts: 2 }, { workflow_state: 'submitted', attempt: 2, extra_attempts: 1 })).toEqual({ allowed: 3, used: 2, left: 1 });
    expect(attemptsInfo({ allowed_attempts: 2 }, { workflow_state: 'submitted', attempt: 2, extra_attempts: null })).toEqual({ allowed: 2, used: 2, left: 0 });
  });
});

// --- finish/assignments: attempt switcher and similarity scores ---

describe('submittedAttempts', () => {
  it('keeps one entry per handed-in attempt, oldest first, the last entry of a number winning', () => {
    const list = submittedAttempts([
      { attempt: null, workflow_state: 'unsubmitted' },
      { attempt: 2, score: null, body: 'second' },
      { attempt: 1, score: 4 },
      { attempt: 2, score: 9, body: 'second, graded' },
    ]);
    expect(list.map((h) => [h.attempt, h.score])).toEqual([[1, 4], [2, 9]]);
    expect(submittedAttempts(undefined)).toEqual([]);
  });
  it('shows an attempt as a submission (handed in unless it says otherwise)', () => {
    expect(attemptSubmission({ attempt: 1 }).workflow_state).toBe('submitted');
    expect(attemptSubmission({ attempt: 1, workflow_state: 'graded' }).workflow_state).toBe('graded');
  });
});

describe('similarityReports', () => {
  const files = [
    { id: 7, display_name: 'b.pdf', url: 'u' },
    { id: 3, display_name: 'a.docx', url: 'u' },
  ];
  it('reads each file and the text entry from both tools, in the files order, skipping other keys and attempts', () => {
    const list = similarityReports({
      attachments: files,
      turnitin_data: {
        provider: 'turnitin',
        attachment_3: { similarity_score: '12.345', state: 'acceptable', status: 'scored', report_url: '/r/3' },
        attachment_7: { status: 'pending' },
        attachment_99: { similarity_score: 50 },
        submission_5: { similarity_score: 0, state: 'none' },
      },
      vericite_data: { attachment_7: { similarity_score: 61, state: 'problem' } },
    });
    expect(list.map((s) => [s.tool, s.name, s.score])).toEqual([
      ['turnitin', null, 0],
      ['turnitin', 'b.pdf', null],
      ['vericite', 'b.pdf', 61],
      ['turnitin', 'a.docx', 12.3],
    ]);
    expect(list[3].reportUrl).toBe('/r/3');
    expect(similarityReports({})).toEqual([]);
  });
  it('tells scored, pending and failed checks apart', () => {
    expect(similarityStatus({ score: 0 })).toBe('scored');
    expect(similarityStatus({ score: null, status: 'pending' })).toBe('pending');
    expect(similarityStatus({ score: null })).toBe('pending');
    expect(similarityStatus({ score: null, status: 'error' })).toBe('error');
    expect(similarityStatus({ score: null, state: 'failure' })).toBe('error');
  });
});
