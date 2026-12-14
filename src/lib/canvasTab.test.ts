import { afterEach, describe, expect, it, vi } from 'vitest';
import { borderlessUrl, conferenceState, COURSELINE_TAB, courselineTab, externalTools, hasTab, isAttendanceTool, isQuiz, isToolAssignment, menuNeedsTools, openCanvasTab, unmappedTabs } from './canvasTab';

afterEach(() => vi.restoreAllMocks());

describe('canvasTab', () => {
  it('asks Canvas for the page without its menus', () => {
    expect(borderlessUrl('/courses/1/external_tools/27376', 'https://school.test')).toBe('https://school.test/courses/1/external_tools/27376?display=borderless');
    expect(borderlessUrl('https://school.test/courses/1/assignments/5?a=1')).toBe('https://school.test/courses/1/assignments/5?a=1&display=borderless');
  });

  it('opens a new tab (never a window), and says when the browser blocked it', () => {
    const tab = { opener: window } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(tab);
    expect(openCanvasTab('/courses/1/external_tools/2', 'https://school.test')).toBe(true);
    expect(open.mock.calls[0]).toEqual(['https://school.test/courses/1/external_tools/2?display=borderless', '_blank']);
    expect(tab.opener).toBeNull();
    open.mockReturnValue(null);
    expect(openCanvasTab('/x', 'https://school.test')).toBe(false);
  });

  it('tells quizzes and tool assignments apart from the rest', () => {
    expect(isQuiz({ is_quiz_lti_assignment: true, submission_types: ['external_tool'] })).toBe(true);
    expect(isQuiz({ submission_types: ['online_quiz'] })).toBe(true);
    expect(isQuiz({ submission_types: ['external_tool'] })).toBe(false);
    expect(isToolAssignment({ submission_types: ['external_tool'] })).toBe(true);
    expect(isToolAssignment({ submission_types: ['online_upload'] })).toBe(false);
  });

  it('finds the external tools in a course menu, and the attendance one by name', () => {
    const tabs = [
      { id: 'home', label: 'Home', type: 'internal', html_url: '/courses/1' },
      { id: 'context_external_tool_27376', label: 'Asistencia', type: 'external', html_url: '/courses/1/external_tools/27376' },
    ];
    expect(externalTools(tabs).map((tab) => tab.label)).toEqual(['Asistencia']);
    expect(isAttendanceTool('Asistencia')).toBe(true);
    expect(isAttendanceTool('Attendance')).toBe(true);
    expect(isAttendanceTool('Course Analytics')).toBe(false);
  });
});

describe('the Canvas menu in Courseline', () => {
  const tab = (id: string, type = 'internal') => ({ id, label: id, type, html_url: `/courses/1/${id}` });

  it('maps every built-in entry Courseline shows to its tab', () => {
    expect(['home', 'modules', 'pages'].map((id) => courselineTab(tab(id)))).toEqual(['', '', '']);
    for (const id of ['announcements', 'assignments', 'discussions', 'grades', 'people', 'files', 'syllabus']) expect(courselineTab(tab(id))).toBe(id);
    for (const id of ['quizzes', 'outcomes', 'conferences', 'collaborations']) expect(courselineTab(tab(id))).toBe('tools');
    expect(courselineTab(tab('context_external_tool_5', 'external'))).toBe('tools');
    // Every mapped path is a real course route (CourseTabs links to them).
    expect(new Set(Object.values(COURSELINE_TAB))).toEqual(new Set(['', 'announcements', 'assignments', 'discussions', 'grades', 'people', 'files', 'syllabus', 'tools']));
  });

  it('lists the built-in entries it has no screen for, and never the external tools', () => {
    const menu = [tab('home'), tab('rubrics'), tab('analytics'), tab('context_external_tool_5', 'external'), tab('syllabus'), tab('badges_new')];
    expect(courselineTab(tab('rubrics'))).toBeNull();
    expect(courselineTab(tab('toString'))).toBeNull(); // not fooled by the object's own properties
    expect(unmappedTabs(menu).map((t) => t.id)).toEqual(['rubrics', 'analytics', 'badges_new']);
  });

  it('says when the Tools tab has something from the menu', () => {
    expect(menuNeedsTools([tab('home'), tab('syllabus')])).toBe(false);
    expect(menuNeedsTools([tab('home'), tab('rubrics')])).toBe(true);
    expect(menuNeedsTools([tab('conferences')])).toBe(true);
    expect(menuNeedsTools([tab('context_external_tool_5', 'external')])).toBe(true);
    expect(hasTab([tab('outcomes')], 'outcomes')).toBe(true);
    expect(hasTab(undefined, 'outcomes')).toBe(false);
  });
});

describe('conferenceState', () => {
  it('tells live, ended and not started apart', () => {
    expect(conferenceState({})).toBe('notStarted');
    expect(conferenceState({ started_at: '2026-12-01T10:00:00Z' })).toBe('live');
    expect(conferenceState({ started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T11:00:00Z' })).toBe('ended');
    expect(conferenceState({ long_running: true, ended_at: '2026-12-01T11:00:00Z' })).toBe('live');
  });
});
