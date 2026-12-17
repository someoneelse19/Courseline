import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationSettings } from './NotificationSettings';

// Settings → Canvas account → Notifications: one row per category, one column per channel (email and push).

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { setNotificationCategory: vi.fn() };
const store = { refreshStartingWith: vi.fn() };
vi.mock('../../context/AuthContext', () => ({ useApi: () => api, useAuth: () => ({ baseUrl: 'https://school.test', source: 'token' }) }));
vi.mock('../../context/DataContext', () => ({ useQueryStore: () => store }));
const loaded = <T,>(data: T) => ({ data, error: undefined, loading: false, refetch: vi.fn() });
const channels = [
  { id: 1, type: 'email', address: 'ana@school.test', workflow_state: 'active' },
  { id: 2, type: 'push', address: 'device-token', workflow_state: 'active' },
];
// The same objects on every render, as the query store gives them (a new one each time would re-run the table's effects).
const prefs = {
  1: [
    { notification: 'assignment_due_date_changed', category: 'Due Date', frequency: 'daily' },
    { notification: 'assignment_graded', category: 'Grading', frequency: 'immediately' },
  ],
  2: [{ notification: 'assignment_graded', category: 'Grading', frequency: 'never' }],
};
vi.mock('../../hooks/useCanvasData', () => ({
  useNotificationChannels: () => loaded(channels),
  useChannelNotificationPreferences: () => loaded(prefs),
}));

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
  vi.clearAllMocks();
});

const render = async (el: React.ReactElement) => {
  await act(async () => root.render(el));
};
const picker = (label: string) => host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;

describe('notification table', () => {
  it('has a row per category with its explanation, and a column per channel', async () => {
    await render(<NotificationSettings />);
    const headers = [...host.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(headers).toEqual(['Category', 'ana@school.test', 'Push notifications']);
    const rowHeads = [...host.querySelectorAll('tbody th')].map((th) => th.textContent);
    expect(rowHeads[0]).toContain("When an assignment's due date changes.");
    expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('shows each channel\'s frequency, and a dash where the channel is not offered a category', async () => {
    await render(<NotificationSettings />);
    expect(picker('How often to send Due date to ana@school.test').value).toBe('daily');
    expect(picker('How often to send Grading to Push notifications').value).toBe('never');
    expect(picker('How often to send Due date to Push notifications')).toBeNull();
    expect(host.textContent).toContain('—');
  });

  it('sends a changed frequency for that channel and category, then reads the list again', async () => {
    api.setNotificationCategory.mockResolvedValue(undefined);
    await render(<NotificationSettings />);
    await act(async () => {
      picker('How often to send Grading to Push notifications').value = 'weekly';
      picker('How often to send Grading to Push notifications').dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(api.setNotificationCategory).toHaveBeenCalledWith(2, 'grading', 'weekly');
    expect(store.refreshStartingWith).toHaveBeenCalledWith('notificationPrefs');
  });
});
