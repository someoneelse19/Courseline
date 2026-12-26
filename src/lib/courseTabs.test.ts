// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { forgetTabs, rememberedTabs, rememberTabs } from './courseTabs';

beforeEach(() => localStorage.clear());

it('keeps each course\u2019s tabs, per student', () => {
  rememberTabs('school.test~1', 5, ['discussions', 'tools']);
  rememberTabs('school.test~1', 6, []);
  expect(rememberedTabs('school.test~1', 5)).toEqual(['discussions', 'tools']);
  expect(rememberedTabs('school.test~1', 6)).toEqual([]);
  expect(rememberedTabs('school.test~2', 5)).toEqual([]);
});

it('forgets one student\u2019s, or everybody\u2019s when it is not known who', () => {
  localStorage.setItem('theme', 'dark');
  for (const owner of ['school.test~1', 'school.test~12']) rememberTabs(owner, 5, ['tools']);
  forgetTabs('school.test~1');
  expect(rememberedTabs('school.test~1', 5)).toEqual([]);
  expect(rememberedTabs('school.test~12', 5)).toEqual(['tools']);
  forgetTabs(null);
  expect(Object.keys(localStorage)).toEqual(['theme']);
});

it('reads something broken as nothing', () => {
  localStorage.setItem('courseline.courseTabs.a~1', '{"5":["pages",3,"syllabus"],"6":"tools"');
  expect(rememberedTabs('a~1', 5)).toEqual([]);
  localStorage.setItem('courseline.courseTabs.a~1', '{"5":["pages",3,"syllabus"],"6":"tools"}');
  expect(rememberedTabs('a~1', 5)).toEqual(['syllabus']);
  expect(rememberedTabs('a~1', 6)).toEqual([]);
});
