import { describe, expect, it } from 'vitest';
import { isSettingKey } from './settingsTransfer';
import { entryShown, parseSidebarChoices, SIDEBAR_DEFAULTS, SIDEBAR_KEY } from './sidebarEntries';

describe('parseSidebarChoices', () => {
  it('hides My files and shows the rest until the student says otherwise', () => {
    const everything = { assignments: true, calendar: true, communities: true, groups: true, myFiles: false };
    expect(parseSidebarChoices(null)).toEqual(everything);
    expect(SIDEBAR_DEFAULTS).toEqual(everything);
  });

  it('keeps each saved yes or no, and ignores anything else', () => {
    expect(parseSidebarChoices('{"myFiles":true}')).toEqual({ ...SIDEBAR_DEFAULTS, myFiles: true });
    expect(parseSidebarChoices('{"groups":false,"myFiles":"yes"}')).toEqual({ ...SIDEBAR_DEFAULTS, groups: false });
    expect(parseSidebarChoices('{"calendar":false,"communities":false,"assignments":false}')).toEqual({
      ...SIDEBAR_DEFAULTS,
      assignments: false,
      calendar: false,
      communities: false,
    });
    expect(parseSidebarChoices('not json')).toEqual(SIDEBAR_DEFAULTS);
    expect(parseSidebarChoices('[true]')).toEqual(SIDEBAR_DEFAULTS);
  });

  it('shows an entry only when it is on and, for My files and Groups, a token is in use', () => {
    const hidden = { ...SIDEBAR_DEFAULTS, calendar: false, groups: true, myFiles: true };
    expect(entryShown('calendar', hidden, true)).toBe(false);
    expect(entryShown('assignments', hidden, false)).toBe(true);
    expect(entryShown('myFiles', hidden, true)).toBe(true);
    expect(entryShown('myFiles', hidden, false)).toBe(false);
    expect(entryShown('groups', SIDEBAR_DEFAULTS, false)).toBe(false);
    expect(entryShown('groups', { ...SIDEBAR_DEFAULTS, groups: false }, true)).toBe(false);
  });

  it('is exported with the other settings', () => {
    expect(isSettingKey(SIDEBAR_KEY)).toBe(true);
  });
});
