import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Submission } from '../api/types';
import { SubmissionCard, SubmissionView } from './AssignmentFeedback';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openFile = vi.fn();
vi.mock('../context/FileViewerContext', () => ({ useFileViewer: () => ({ openFile }) }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ baseUrl: 'https://school.test' }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  openFile.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const sub = (o: Partial<Submission>): Submission =>
  ({ id: 1, assignment_id: 5, user_id: 9, workflow_state: 'submitted', submitted_at: '2026-11-01T10:00:00Z', attempt: 1, ...o }) as Submission;
const render = (s: Submission) => act(async () => root.render(<MemoryRouter><SubmissionView sub={s} points={10} /></MemoryRouter>));
const dialog = () => document.querySelector('[role=dialog]');

describe('SubmissionView', () => {
  it('rounds a New Quiz score and offers its answers in a new tab instead of the raw address', async () => {
    await render(sub({ score: 7.1999999999999975, grade: '7.1999999999999975', workflow_state: 'graded', submission_type: 'basic_lti_launch', url: 'https://school.test/courses/1/external_tools/retrieve?assignment_id=5' }));
    expect(host.textContent).toContain('7.2');
    expect(host.textContent).not.toContain('7.19999');
    expect(host.textContent).not.toContain('external_tools/retrieve');
    expect(host.textContent).toContain('Your answers');
  });

  it('shows files as cards (kind icon, name, size) that open in the viewer', async () => {
    await render(sub({ attachments: [{ id: 3, display_name: 'essay.pdf', url: 'https://files.test/essay.pdf?verifier=x', size: 2048 }] }));
    const card = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('essay.pdf'))!;
    expect(card.querySelector('svg')).not.toBeNull(); // the kind icon
    expect(card.textContent).toContain('2 KB');
    await act(async () => void card.click());
    expect(openFile).toHaveBeenCalledWith('https://files.test/essay.pdf?verifier=x', 'essay.pdf', undefined);
  });

  it('opens a long text submission whole in an overlay instead of another page', async () => {
    const long = `<p>${'word '.repeat(100)}THE END</p>`;
    await render(sub({ body: long }));
    expect(host.textContent).not.toContain('THE END'); // cut short in the card
    expect(host.querySelector('a[href$="/submission"]')).toBeNull();
    await act(async () => void [...host.querySelectorAll('button')].find((b) => b.textContent === '...view full submission')!.click());
    expect(dialog()?.textContent).toContain('THE END');
    await act(async () => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(dialog()).toBeNull();
  });

  it('links each previewable file to its feedback annotations in Canvas, and shows a late penalty', async () => {
    await render(sub({ late: true, points_deducted: 1.5, attachments: [{ id: 3, display_name: 'essay.pdf', url: 'https://files.test/e.pdf', preview_url: '/api/v1/canvadoc_session?blob=x' }] }));
    const link = [...host.querySelectorAll('a')].find((a) => a.textContent?.includes('feedback annotations'))!;
    expect(link.getAttribute('href')).toBe('https://school.test/api/v1/canvadoc_session?blob=x');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(host.textContent).toContain('Late penalty: −1.5 pts');
  });
});

describe('SubmissionCard attempt switcher', () => {
  const assignment = { id: 5, name: 'Essay', points_possible: 10, score_statistics: { min: 1, max: 10, mean: 6, median: 6 } } as unknown as Assignment;
  const latest = sub({ attempt: 2, score: 9, workflow_state: 'graded', body: '<p>second draft</p>' });
  const history = [
    { attempt: 1, score: 5, submitted_at: '2026-10-01T10:00:00Z', body: '<p>first draft</p>', workflow_state: 'graded' },
    { attempt: 2, score: 9, submitted_at: '2026-11-01T10:00:00Z', body: '<p>second draft</p>', workflow_state: 'graded' },
  ];
  const renderCard = (h: typeof history) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <SubmissionCard assignment={assignment} submission={{ data: latest, loading: false, error: undefined, refetch: () => {} }} sub={latest} history={h}>
            <p>quiz results</p>
          </SubmissionCard>
        </MemoryRouter>,
      ),
    );

  it('shows the latest attempt first and an earlier one when picked, without the latest-only extras', async () => {
    await renderCard(history);
    const select = host.querySelector('select')!;
    expect([...select.options].map((o) => o.textContent)).toEqual([expect.stringContaining('Attempt 2 (latest)'), expect.stringContaining('Attempt 1')]);
    expect(host.textContent).toContain('second draft');
    expect(host.textContent).toContain('quiz results');
    await act(async () => {
      select.value = '1';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('first draft');
    expect(host.textContent).toContain('An earlier attempt');
    expect(host.textContent).not.toContain('second draft');
    expect(host.textContent).not.toContain('quiz results');
    expect(host.textContent).toContain('attempt 1');
  });

  it('has no switcher with a single attempt', async () => {
    await renderCard(history.slice(1));
    expect(host.querySelector('select')).toBeNull();
  });
});
