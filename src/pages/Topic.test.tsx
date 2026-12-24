import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DiscussionTopic } from '../api/types';
import { ErrorMessage } from '../components/ui';
import { stubPhone } from '../test/phoneScreen';
import { Topic } from './CourseAnnouncementsPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }), useApi: () => ({}) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const render = (el: React.ReactElement) => act(() => root.render(<MemoryRouter>{el}</MemoryRouter>));

it('says on a phone that a post is new and has new replies', () => {
  stubPhone();
  const topic = { id: 1, title: 'Midterm moved', message: '', posted_at: '2026-10-01T10:00:00Z', unread_count: 2, discussion_subentry_count: 2 } as DiscussionTopic;
  render(<Topic where={1} to="/x" topic={topic} fresh />);
  const pills = host.querySelector('a')!.textContent;
  expect(pills).toContain('New');
  expect(pills).toContain('2 new replies');
});

it('announces an error after an action, not one from loading', () => {
  render(<ErrorMessage error={new Error('Broken')} />);
  expect(host.querySelector('[role="alert"]')).toBeNull();
  render(<ErrorMessage action error={new Error('Broken')} />);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Broken');
});
