import { describe, expect, it } from 'vitest';
import { gradedDiscussionPath } from './submissionInfo';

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
