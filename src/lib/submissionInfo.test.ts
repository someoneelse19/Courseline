import { describe, expect, it } from 'vitest';
import { attemptsInfo, canvasHref, gradedDiscussionPath, peerReviewPath, peerReviewStatus } from './submissionInfo';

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
});
