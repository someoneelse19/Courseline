import { describe, expect, it } from 'vitest';
import type { Group } from '../api/types';
import { changedByMembership, membershipChoice } from './groups';

const group = (id: number, extra: Partial<Group> = {}): Group => ({ id, name: `G${id}`, ...extra });

describe('membershipChoice', () => {
  const selfSignup = { join_level: 'parent_context_auto_join', group_category_id: 9 } as const;
  it('lets the student leave a self sign-up group, never a teacher’s', () => {
    expect(membershipChoice(group(1, selfSignup), [group(1, selfSignup)])).toBe('leave');
    expect(membershipChoice(group(1, { join_level: 'invitation_only' }), [group(1)])).toBeNull();
  });

  it('offers to join, to switch within a set, to ask, or says it is full', () => {
    expect(membershipChoice(group(2, selfSignup), [])).toBe('join');
    expect(membershipChoice(group(2, selfSignup), [group(1, selfSignup)])).toBe('switch');
    expect(membershipChoice(group(2, selfSignup), [group(1, { ...selfSignup, group_category_id: 8 })])).toBe('join');
    expect(membershipChoice(group(2, { ...selfSignup, max_membership: 4, members_count: 4 }), [])).toBe('full');
    expect(membershipChoice(group(2, { ...selfSignup, max_membership: 4, members_count: 3 }), [])).toBe('join');
    expect(membershipChoice(group(3, { join_level: 'parent_context_request' }), [])).toBe('request');
    expect(membershipChoice(group(4, { join_level: 'invitation_only' }), [])).toBeNull();
    expect(membershipChoice(group(5), [])).toBeNull();
  });

  it('refreshes the student’s groups, the course lists and that group', () => {
    expect(['groups', 'courseGroups:7', 'group:34', 'groupMembers:34', 'group:35', 'groupFiles:34'].filter((k) => changedByMembership(k, 34))).toEqual(['groups', 'courseGroups:7', 'group:34', 'groupMembers:34']);
  });
});
