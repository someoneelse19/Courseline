import { describe, expect, it } from 'vitest';
import type { NotificationPreference } from '../api/types';
import { categoryKey, categoryLabel, groupNotificationCategories } from './notifications';

const pref = (notification: string, category: string, frequency: NotificationPreference['frequency']): NotificationPreference => ({ notification, category, frequency });

describe('categoryKey', () => {
  it('parameterizes Canvas category names', () => {
    expect(categoryKey('Due Date')).toBe('due_date');
    expect(categoryKey('due_date')).toBe('due_date');
    expect(categoryKey(' Announcement Created By You ')).toBe('announcement_created_by_you');
  });
});

describe('categoryLabel', () => {
  it('names known categories and makes unknown ones readable', () => {
    expect(categoryLabel('due_date')).toBe('Due date');
    expect(categoryLabel('peer_review')).toBe('Peer review');
  });
});

describe('groupNotificationCategories', () => {
  const prefs = [
    pref('assignment_graded', 'Grading', 'immediately'),
    pref('peer_review_invitation', 'peer_review', 'daily'),
    pref('assignment_due_date_changed', 'Due Date', 'daily'),
    pref('assignment_due_date_override_changed', 'Due Date', 'weekly'),
    pref('confirm_registration', 'Registration', 'immediately'),
    pref('summaries', 'Summaries', 'daily'),
    pref('new_announcement', 'Announcement', 'never'),
  ];

  it('gives one row per category, mixed when its notifications disagree, hiding Canvas-only ones', () => {
    expect(groupNotificationCategories(prefs)).toEqual([
      { key: 'due_date', frequency: 'mixed', count: 2 },
      { key: 'announcement', frequency: 'never', count: 1 },
      { key: 'grading', frequency: 'immediately', count: 1 },
      { key: 'peer_review', frequency: 'daily', count: 1 },
    ]);
  });

});
