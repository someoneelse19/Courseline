import { describe, expect, it } from 'vitest';
import type { ModuleItem } from '../api/types';
import { PAGES_TAB_STATE } from '../lib/html';
import { moduleItemTarget } from './ModuleItemRedirect';

const item = (o: Partial<ModuleItem>): ModuleItem => ({ id: 7, module_id: 1, position: 1, title: 'Item', type: 'Assignment', ...o }) as ModuleItem;
const BASE = 'https://school.test';

describe('moduleItemTarget: where a link to one unit item opens', () => {
  it('opens an assignment, quiz or discussion on its own page', () => {
    expect(moduleItemTarget(3, item({ type: 'Assignment', content_id: 40 }), BASE)).toEqual({ to: '/courses/3/assignments/40' });
    expect(moduleItemTarget(3, item({ type: 'Quiz', content_id: 9 }), BASE)).toEqual({ to: '/courses/3/quizzes/9' });
    expect(moduleItemTarget(3, item({ type: 'Discussion', content_id: 12 }), BASE)).toEqual({ to: '/courses/3/discussion_topics/12' });
  });
  it('opens a page in the Pages tab, and a file in the viewer', () => {
    expect(moduleItemTarget(3, item({ type: 'Page', page_url: 'week 1' }), BASE)).toEqual({ to: '/courses/3?page=week%201', state: PAGES_TAB_STATE });
    expect(moduleItemTarget(3, item({ type: 'File', content_id: 5, title: 'notes.pdf' }), BASE)).toEqual({ file: 'https://school.test/courses/3/files/5', name: 'notes.pdf' });
  });
  it('makes a link or a tool a card to click, and anything else (or nothing found) the Pages tab', () => {
    expect(moduleItemTarget(3, item({ type: 'ExternalUrl', external_url: 'https://example.test', title: 'Reading' }), BASE)).toEqual({ external: 'https://example.test', name: 'Reading', tool: false });
    expect(moduleItemTarget(3, item({ type: 'SubHeader' }), BASE)).toEqual({ to: '/courses/3', state: PAGES_TAB_STATE });
    expect(moduleItemTarget(3, undefined, BASE)).toEqual({ to: '/courses/3', state: PAGES_TAB_STATE });
  });
});
