// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Group } from '../api/types';
import { GroupFileUpload, MembershipButton } from './GroupTools';
import { NewDiscussion } from './NewDiscussion';
import { answer } from '../test/question';
import { stubPhone } from '../test/phoneScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { joinGroup: vi.fn(), leaveGroup: vi.fn(), uploadGroupFile: vi.fn(), createDiscussion: vi.fn(), getDiscussions: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ source: 'token', baseUrl: 'https://school.test', user: { id: '42' } }) }));
const store = { refreshMatching: vi.fn(), load: vi.fn() };
vi.mock('../context/DataContext', () => ({ useQueryStore: () => store }));
let mine: Group[] = [];
vi.mock('../hooks/useCanvasData', () => ({ useMyGroups: () => ({ data: mine, error: undefined, loading: false, refetch: vi.fn() }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  mine = [];
  for (const f of Object.values(api)) f.mockReset();
  api.joinGroup.mockResolvedValue({ id: 1, group_id: 2, workflow_state: 'accepted' });
  api.leaveGroup.mockResolvedValue(undefined);
  api.uploadGroupFile.mockResolvedValue({ id: 12 });
  store.refreshMatching.mockReset();
  store.load.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const render = (element: React.ReactNode) =>
  act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/groups/34']}>
        <Routes>
          <Route path="*" element={<>{element}<Where /></>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
const click = (label: string) => act(async () => button(label)!.click());
const refreshed = () => (store.refreshMatching.mock.calls[0][0] as (key: string) => boolean);
const selfSignup = (id: number): Group => ({ id, name: `Team ${id}`, join_level: 'parent_context_auto_join', group_category_id: 9 });

describe('MembershipButton', () => {
  it('joins a self sign-up group and reloads the groups', async () => {
    await render(<MembershipButton group={selfSignup(2)} />);
    await click('Join');
    expect(api.joinGroup).toHaveBeenCalledWith(2);
    expect(['groups', 'group:2', 'group:3'].filter(refreshed())).toEqual(['groups', 'group:2']);
  });

  it('says when joining needs the teacher', async () => {
    api.joinGroup.mockResolvedValue({ id: 1, group_id: 3, workflow_state: 'requested' });
    await render(<MembershipButton group={{ id: 3, name: 'Club', join_level: 'parent_context_request' }} />);
    await click('Ask to join');
    expect(host.textContent).toContain('Asked to join');
  });

  it('leaves only after asking, then lets the page move on', async () => {
    mine = [selfSignup(2)];
    const onLeft = vi.fn();
    await render(<MembershipButton group={selfSignup(2)} onLeft={onLeft} />);
    await click('Leave');
    expect(api.leaveGroup).not.toHaveBeenCalled();
    expect(await answer('Leave')).toBe('Leave Team 2?');
    expect(api.leaveGroup).toHaveBeenCalledWith(2);
    expect(onLeft).toHaveBeenCalled();
  });

  it('offers nothing in a teacher’s group, and says why Canvas refused', async () => {
    mine = [{ id: 5, name: 'Assigned', join_level: 'invitation_only' }];
    await render(<MembershipButton group={mine[0]} />);
    expect(host.querySelector('button')).toBeNull();
    api.joinGroup.mockRejectedValue(new Error('The group is full'));
    mine = [];
    await render(<MembershipButton group={selfSignup(6)} />);
    await click('Join');
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('The group is full');
  });
});

describe('GroupFileUpload', () => {
  it('uploads the files one at a time, names the ones that failed, and reloads the list', async () => {
    api.uploadGroupFile.mockResolvedValueOnce({ id: 1 }).mockRejectedValueOnce(new Error('Too big'));
    await render(<GroupFileUpload groupId={34} />);
    const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
    const files = [new File(['a'], 'plan.pdf'), new File(['b'], 'video.mov')];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    expect(api.uploadGroupFile.mock.calls.map((c) => [c[0], (c[1] as File).name])).toEqual([[34, 'plan.pdf'], [34, 'video.mov']]);
    expect(host.textContent).toContain('video.mov was not uploaded: Too big');
    expect(['groupFiles:34', 'groupFiles:35'].filter(refreshed())).toEqual(['groupFiles:34']);
  });
});

describe('NewDiscussion in a group', () => {
  it('comes after the list on a phone, and its form opens over it', async () => {
    stubPhone();
    await render(<NewDiscussion context={{ groupId: 34 }}><ul /></NewDiscussion>);
    const order = () => [...host.querySelectorAll('ul, form, button')].map((e) => (e.localName === 'button' ? e.textContent : e.localName)).filter((x) => ['ul', 'form', 'New discussion'].includes(x!));
    expect(order()).toEqual(['ul', 'New discussion']);
    await click('New discussion');
    expect(order()).toEqual(['form', 'ul']);
    vi.unstubAllGlobals();
  });

  it("starts the group's discussion and opens it on the group's address", async () => {
    api.createDiscussion.mockResolvedValue({ id: 9, title: 'Plan' });
    await render(<NewDiscussion context={{ groupId: 34 }} />);
    await click('New discussion');
    await act(async () => {
      const title = host.querySelector<HTMLInputElement>('input[aria-label="Title"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Plan');
      title.dispatchEvent(new Event('input', { bubbles: true }));
      const text = host.querySelector<HTMLTextAreaElement>('textarea')!;
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(text, 'Who does what?');
      text.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => host.querySelector('form')!.requestSubmit());
    expect(api.createDiscussion).toHaveBeenCalledWith({ groupId: 34 }, 'Plan', '<p>Who does what?</p>', undefined);
    expect(['groupDiscussions:34', 'discussions:34'].filter(refreshed())).toEqual(['groupDiscussions:34']);
    expect(host.querySelector('[data-testid="where"]')!.textContent).toBe('/groups/34/discussions/9');
  });
});
