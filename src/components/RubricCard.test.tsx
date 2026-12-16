// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, RubricAssessmentRecord, RubricSelfAssessment, Submission } from '../api/types';
import { RubricCard } from './RubricCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const data: { self?: RubricSelfAssessment | null; records?: RubricAssessmentRecord[] } = {};
const asked: { self?: boolean; records?: number | null } = {};
const query = <T,>(d: T | undefined) => ({ data: d, error: undefined, refetch: vi.fn(), loading: false });
vi.mock('../hooks/useCanvasData', () => ({
  useRubricSelfAssessment: (_a: number, enabled: boolean) => {
    asked.self = enabled;
    return query(enabled ? data.self : null);
  },
  useRubricAssessments: (id: number | null) => {
    asked.records = id;
    return query(id != null ? data.records : []);
  },
}));
const api = { assessWithRubric: vi.fn() };
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 9 } }), useApi: () => api }));
const refreshMatching = vi.fn();
vi.mock('../context/DataContext', () => ({ useQueryStore: () => ({ refreshMatching }) }));

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  data.self = { enabled: true, canUpdate: true, associationId: 31 };
  data.records = [];
  api.assessWithRubric.mockReset().mockResolvedValue({ id: 50 });
  refreshMatching.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const a = {
  id: 2,
  course_id: 1,
  name: 'Essay',
  rubric: [{ id: '_a', description: 'Argument', points: 4, ratings: [{ id: 'a4', description: 'Strong', points: 4 }, { id: 'a0', description: 'Weak', points: 0 }] }],
} as Assignment;
const sub = (o: Partial<Submission> = {}) => ({ id: 70, workflow_state: 'submitted', ...o }) as Submission;
const render = (s: Submission | undefined, readOnly = false) => act(async () => root.render(<RubricCard courseId={1} assignment={a} sub={s} readOnly={readOnly} />));
const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
const marked = () => [...host.querySelectorAll('span')].find((s) => s.className.includes('ring-1'))?.textContent;

describe('RubricCard', () => {
  it("shows the teacher's assessment, and a self-assessment form while Canvas takes one", async () => {
    await render(sub({ rubric_assessment: { _a: { points: 0, rating_id: 'a0' } } }));
    expect(asked.records).toBe(70);
    expect(marked()).toBe('Weak · 0');
    expect(host.querySelector('select')).toBeNull(); // one rubric only: no picker
    await act(async () => void button('Assess yourself')!.click());
    expect(host.textContent).toContain('Canvas takes one self-assessment');
    await act(async () => void button('Strong · 4')!.click());
    await act(async () => void button('Submit self-assessment')!.click());
    expect(api.assessWithRubric).toHaveBeenCalledWith(1, 31, { userId: 9 }, 'self_assessment', { _a: { rating_id: 'a4', points: 4 } });
    const refreshed = refreshMatching.mock.calls[0][0] as (key: string) => boolean;
    expect(['rubricSelf:2', 'rubricAssessments:70', 'rubricSelf:3'].map(refreshed)).toEqual([true, true, false]);
    expect(button('Submit self-assessment')).toBeUndefined(); // back to the rubric
  });

  it("picks between the teacher's, the student's own and a classmate's", async () => {
    data.self = { enabled: true, canUpdate: false, associationId: 31 };
    data.records = [
      { id: 40, type: 'self_assessment', assessorId: 9, scores: { _a: { points: 4, description: 'Strong' } } },
      { id: 41, type: 'peer_review', assessorId: null, scores: { _a: { points: 0, description: 'Weak', comments: 'Add sources' } } },
    ];
    await render(sub({ rubric_assessment: { _a: { points: 0, rating_id: 'a0' } } }));
    expect(button('Assess yourself')).toBeUndefined(); // already done: Canvas takes one
    const select = host.querySelector('select')!;
    expect([...select.options].map((o) => o.textContent)).toEqual(['Teacher', 'You', 'Classmate 1']);
    expect(host.textContent).toContain("Your teacher's assessment");
    await act(async () => {
      select.value = 'self';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Your self-assessment');
    expect(marked()).toBe('Strong · 4');
    await act(async () => {
      select.value = 'peer-41';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.textContent).toContain('Add sources');
  });

  it('says whose it is when the only rubric filled in is the self-assessment', async () => {
    data.self = { enabled: true, canUpdate: false, associationId: 31 };
    data.records = [{ id: 40, type: 'self_assessment', assessorId: 9, scores: { _a: { points: 4, description: 'Strong' } } }];
    await render(sub());
    expect(host.textContent).toContain('Your self-assessment');
    expect(marked()).toBe('Strong · 4');
  });

  it('asks Canvas nothing more in extension mode, showing the teacher’s alone', async () => {
    await render(sub({ rubric_assessment: { _a: { points: 4, rating_id: 'a4' } } }), true);
    expect(asked.self).toBe(false);
    expect(asked.records).toBeNull();
    expect(button('Assess yourself')).toBeUndefined();
    expect(marked()).toBe('Strong · 4');
  });

  it('offers no form when the teacher has not turned self-assessment on', async () => {
    data.self = { enabled: false, canUpdate: false, associationId: 31 };
    await render(sub());
    expect(button('Assess yourself')).toBeUndefined();
    expect(host.textContent).toContain('Argument');
  });
});
