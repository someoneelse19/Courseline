// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Conversation } from '../../api/types';
import { AddPeopleForm, ForwardForm } from './ForwardAndAdd';
import { NewMessage } from './NewMessage';
import { answer, question } from '../../test/question';
import { dropdown } from '../../test/select';

// Forward, Add people and writing to a whole group, on mocked hooks (the Messages screen test covers the list).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { createConversation: vi.fn(), addRecipients: vi.fn(), getConversation: vi.fn() };
let source: 'token' | 'extension' = 'token';
let classmates = [{ id: 5, name: 'Ana Pérez', role: 'student' }, { id: 6, name: 'Luis Gil', role: 'student' }];
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source, user: { id: '42', name: 'Sam Student' } }) }));
const store = { refreshStartingWith: vi.fn(), load: vi.fn() };
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => store }));
const loaded = <T,>(data: T) => ({ data, error: undefined, loading: false, refetch: vi.fn() });
vi.mock('../../hooks/useCanvasData', () => ({
  useSignature: () => null,
  useVisibleCourses: () => loaded([{ id: 7, name: 'Physics' }]),
  useConversations: () => loaded([]),
  useCourseStaff: (id: number | null) => loaded(id ? [{ id: 3, name: 'Prof Ruiz', role: 'teacher' }] : []),
  useClassmates: (id: number | null, q: { userIds?: number[] }) => loaded(id && !q.userIds ? classmates : []),
  useCourseRecipients: () => loaded([]),
  useMyGroups: () => loaded([{ id: 34, name: 'Lab team', course_id: 7 }, { id: 35, name: 'Chess club' }]),
}));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  api.createConversation.mockReset().mockResolvedValue([{ id: 77 }]);
  api.addRecipients.mockReset().mockResolvedValue({});
  store.refreshStartingWith.mockReset();
  store.load.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const render = (at: string, element: React.ReactNode) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="*" element={<>{element}<Where /></>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label);
const click = (label: string) => act(async () => button(label)!.click());
const type = (label: string, value: string) =>
  act(async () => {
    const box = host.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
const attachFile = () =>
  act(async () => {
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'notes.pdf')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
const submit = () => act(async () => host.querySelector('form')!.requestSubmit());

const thread: Conversation = {
  id: 1,
  subject: 'Lab',
  workflow_state: 'read',
  last_message: 'See you',
  last_message_at: '2026-12-13T09:00:00Z',
  message_count: 2,
  context_code: 'course_7',
  private: false,
  participants: [{ id: 42, name: 'Sam Student' }, { id: 5, name: 'Ana Pérez' }],
  messages: [
    { id: 901, author_id: 5, body: 'See you', created_at: '2026-12-13T09:00:00Z' },
    { id: 900, author_id: 42, body: 'Lab at 9?', created_at: '2026-12-13T08:00:00Z' },
  ],
};

describe('Forward', () => {
  it("sends the whole thread along to the people chosen, from the conversation's course, then opens it", async () => {
    await render('/messages/1', <ForwardForm conversation={thread} onClose={vi.fn()} />);
    expect(dropdown('Course')!.textContent).toBe('Physics');
    expect(host.textContent).toContain('The 2 messages of this conversation go along with yours.');
    await click('Luis Gil');
    await type('Add a message', 'FYI');
    await submit();
    expect(api.createConversation).toHaveBeenCalledWith({ recipients: [6], subject: 'Fwd: Lab', body: 'FYI', contextCode: 'course_7', files: [], forwardedMessageIds: ['901', '900'] });
    expect(store.refreshStartingWith).toHaveBeenCalledWith('conversations:');
    expect(host.querySelector('[data-testid="where"]')!.textContent).toBe('/messages/77');
  });
});

describe('Cancel', () => {
  it('asks before the message typed to forward with is thrown away', async () => {
    const onClose = vi.fn();
    await render('/messages/1', <ForwardForm conversation={thread} onClose={onClose} />);
    await type('Add a message', 'FYI');
    await click('Cancel');
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    expect(onClose).not.toHaveBeenCalled();
    await click('Cancel');
    await answer('Discard');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks when only a file is attached', async () => {
    const onClose = vi.fn();
    await render('/messages/1', <ForwardForm conversation={thread} onClose={onClose} />);
    await attachFile();
    await click('Cancel');
    expect(await answer('Keep working')).toBe('Discard what you typed?');
    expect(host.textContent).toContain('notes.pdf');
    await click('Remove notes.pdf');
    await click('Cancel');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes at once with only people chosen', async () => {
    const onClose = vi.fn();
    await render('/messages/1', <AddPeopleForm conversation={thread} onClose={onClose} />);
    await click('Luis Gil');
    await click('Cancel');
    expect(question()).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });
});

describe('A course with no classmates to write to', () => {
  const everyone = classmates;
  afterEach(() => {
    source = 'token';
    classmates = everyone;
  });

  it('names Sync now only in the extension, which has it', async () => {
    classmates = [];
    await render('/messages/1', <ForwardForm conversation={thread} onClose={vi.fn()} />);
    expect(host.textContent).toContain('No one found for this course.');
    expect(host.textContent).not.toContain('Sync now');
    source = 'extension';
    await render('/messages/1', <ForwardForm conversation={thread} onClose={vi.fn()} />);
    expect(host.textContent).toContain('Open its People page in Canvas, or press Sync now.');
  });
});

describe('Add people', () => {
  it('offers only people not in the conversation, and adds the ones chosen', async () => {
    const onClose = vi.fn();
    await render('/messages/1', <AddPeopleForm conversation={thread} onClose={onClose} />);
    expect(button('Ana Pérez')).toBeUndefined();
    expect(button('Add people')!.disabled).toBe(true);
    await click('Luis Gil');
    await click('Add 1 person');
    expect(api.addRecipients).toHaveBeenCalledWith(1, [6]);
    expect(store.load).toHaveBeenCalledWith('conversation:1', expect.any(Function), true);
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the form and says why when Canvas refuses', async () => {
    api.addRecipients.mockRejectedValue(new Error('This conversation is private'));
    const onClose = vi.fn();
    await render('/messages/1', <AddPeopleForm conversation={thread} onClose={onClose} />);
    await click('Luis Gil');
    await click('Add 1 person');
    expect(host.textContent).toContain('This conversation is private');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('New message to a whole group', () => {
  it('starts with the group from its page and writes to it as a whole', async () => {
    await render('/messages/new', <NewMessage search="?group=34&context_id=course_7" />);
    const chosen = host.querySelector('[aria-label="Recipients"]')!;
    expect(chosen.textContent).toContain('Everyone in Lab team');
    expect(button('Everyone in Chess club')).toBeUndefined(); // not a group of this course
    await type('Message', 'Meeting moved to 10');
    await submit();
    expect(api.createConversation).toHaveBeenCalledWith({ recipients: [], groups: [34], subject: '', body: 'Meeting moved to 10', contextCode: 'course_7', files: [] });
  });

  it("writes to a group outside any course in the group's own name", async () => {
    await render('/messages/new', <NewMessage search="?group=35" />);
    expect(host.querySelector('[aria-label="Recipients"]')!.textContent).toContain('Everyone in Chess club');
    await type('Message', 'Tournament on Friday');
    await submit();
    expect(api.createConversation).toHaveBeenCalledWith(expect.objectContaining({ recipients: [], groups: [35], contextCode: 'group_35' }));
  });
});
