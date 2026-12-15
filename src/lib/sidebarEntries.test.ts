import { describe, expect, it } from 'vitest';
import { isSettingKey } from './settingsTransfer';
import { parseSidebarChoices, SIDEBAR_DEFAULTS, SIDEBAR_KEY } from './sidebarEntries';

describe('parseSidebarChoices', () => {
  it('hides My files and shows Groups until the student says otherwise', () => {
    expect(parseSidebarChoices(null)).toEqual({ myFiles: false, groups: true });
    expect(SIDEBAR_DEFAULTS).toEqual({ myFiles: false, groups: true });
  });

  it('keeps each saved yes or no, and ignores anything else', () => {
    expect(parseSidebarChoices('{"myFiles":true}')).toEqual({ myFiles: true, groups: true });
    expect(parseSidebarChoices('{"groups":false,"myFiles":"yes"}')).toEqual({ myFiles: false, groups: false });
    expect(parseSidebarChoices('not json')).toEqual(SIDEBAR_DEFAULTS);
    expect(parseSidebarChoices('[true]')).toEqual(SIDEBAR_DEFAULTS);
  });

  it('is exported with the other settings', () => {
    expect(isSettingKey(SIDEBAR_KEY)).toBe(true);
  });
});
