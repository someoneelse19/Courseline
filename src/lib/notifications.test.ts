import { describe, expect, it } from 'vitest';
import type { NotificationPreference } from '../api/types';
import { CATEGORY_EXPLANATIONS, CATEGORY_LABELS, categoryKey, categoryLabel, groupNotificationCategories, notificationRows } from './notifications';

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

describe('notificationRows', () => {
  it('gives one row per category any channel offers, with each channel\'s frequency in its cell', () => {
    const rows = notificationRows({
      1: [pref('assignment_graded', 'Grading', 'immediately'), pref('new_announcement', 'Announcement', 'never')],
      2: [pref('assignment_graded', 'Grading', 'daily'), pref('assignment_due_date_changed', 'Due Date', 'weekly')],
    });
    expect(rows.map((r) => r.key)).toEqual(['due_date', 'announcement', 'grading']);
    expect(rows[0].cells.has(1)).toBe(false); // push device 2 only: the email address is not offered it
    expect(rows[0].cells.get(2)).toEqual({ key: 'due_date', frequency: 'weekly', count: 1 });
    expect(rows[2].cells.get(1)?.frequency).toBe('immediately');
    expect(rows[2].cells.get(2)?.frequency).toBe('daily');
  });

  it('explains the known categories and leaves an unknown one without a line', () => {
    const rows = notificationRows({ 1: [pref('assignment_due_date_changed', 'Due Date', 'daily'), pref('peer_review_invitation', 'peer_review', 'daily')] });
    expect(rows[0].explanation).toBe("When an assignment's due date changes.");
    expect(rows[1].explanation).toBe('');
  });

  it('has an explanation for every known category', () => {
    for (const key of Object.keys(CATEGORY_LABELS)) expect(CATEGORY_EXPLANATIONS[key], key).toBeTruthy();
  });
});
