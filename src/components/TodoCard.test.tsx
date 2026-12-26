import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Course, PlannerItem } from '../api/types';
import { answer } from '../test/question';
import { stubPhone } from '../test/phoneScreen';
import { dropdown } from '../test/select';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { updatePlannerNote: vi.fn(async () => ({})), deletePlannerNote: vi.fn(), setPlannerDone: vi.fn(), createPlannerNote: vi.fn(async () => ({})) };
let missing: Assignment[] = [];
let planner: PlannerItem[] = [];
const refetch = vi.fn();
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test' }), useApi: () => api }));
vi.mock('../hooks/useCanvasData', () => ({
  useMissingSubmissions: () => ({ data: missing }),
  usePlannerItems: () => ({ data: planner, refetch }),
}));
const { TodoCard } = await import('./TodoCard');

const courses = [{ id: 1, name: 'Biology' }, { id: 2, name: 'Chemistry' }] as Course[];
const due = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const assignment = (id: number, name: string, courseId: number, daysAgo: number) => ({ id, name, course_id: courseId, due_at: due(daysAgo) }) as Assignment;
const tomorrowNoon = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12).toISOString();
};
const note = (): PlannerItem => ({
  plannable_id: 55,
  plannable_type: 'planner_note',
  plannable_date: tomorrowNoon(),
  plannable: { id: 55, title: 'Buy lab goggles', todo_date: tomorrowNoon() },
  course_id: 1,
});

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  missing = [];
  planner = [];
  vi.clearAllMocks();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
const show = () => act(() => root.render(<MemoryRouter><TodoCard courses={courses} /></MemoryRouter>));
const type = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('To do: missing work', () => {
  it('lists past-due work not handed in, oldest first, in the courses shown, with a link to each', () => {
    missing = [assignment(8, 'Essay', 2, 1), assignment(7, 'Lab report', 1, 3), assignment(9, 'Hidden course work', 99, 5)];
    show();
    const section = host.querySelector('section[aria-label="Missing"]')!;
    expect(section.querySelector('h3')!.textContent).toBe('Missing · 2');
    expect([...section.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Lab report', '/courses/1/assignments/7'],
      ['Essay', '/courses/2/assignments/8'],
    ]);
    expect(section.textContent).toContain('Biology · Was due');
  });

  it('says nothing when nothing is missing', () => {
    show();
    expect(host.querySelector('section[aria-label="Missing"]')).toBeNull();
  });
});

describe('To do: notes', () => {
  it('changes a note’s title and day in Canvas', async () => {
    planner = [note()];
    show();
    await act(async () => (host.querySelector('button[aria-label="Edit note Buy lab goggles"]') as HTMLButtonElement).click());
    const title = host.querySelector('input[aria-label="Note"]') as HTMLInputElement;
    expect(title.value).toBe('Buy lab goggles');
    expect(dropdown('Course')!.textContent).toBe('Biology');
    act(() => type(title, 'Buy goggles and gloves'));
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(api.updatePlannerNote).toHaveBeenCalledWith(55, expect.objectContaining({ title: 'Buy goggles and gloves', course_id: 1 }));
    expect(refetch).toHaveBeenCalled();
    expect(host.querySelector('input[aria-label="Note"]')).toBeNull(); // the form closed
  });

  it('keeps the form, with the error, when Canvas refuses the change', async () => {
    planner = [note()];
    api.updatePlannerNote.mockRejectedValueOnce(new Error('Refused'));
    show();
    await act(async () => (host.querySelector('button[aria-label="Edit note Buy lab goggles"]') as HTMLButtonElement).click());
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Save')!.click());
    expect(host.querySelector('input[aria-label="Note"]')).not.toBeNull();
    expect(host.textContent).toContain('Refused');
  });
});

describe('To do: the focus when a note is added', () => {
  const field = () => host.querySelector<HTMLInputElement>('input[aria-label="Note"]');
  const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name || b.title === name)!;
  const press = (name: string) => act(async () => button(name).click());
  const write = (text: string) => act(async () => type(field()!, text));

  // The + of a phone is in the title's row; there the other button is hidden.
  describe.each([['a computer', () => {}, 'div.max-md\\:hidden > button'], ['a phone', () => void stubPhone(), 'h2 + button']])('on %s', (_, screen, opener) => {
    beforeEach(() => {
      screen();
      show();
      act(() => host.querySelector<HTMLButtonElement>(opener)!.click());
      expect(document.activeElement).toBe(field());
    });
    const back = () => expect([field(), document.activeElement]).toEqual([null, host.querySelector(opener)]);

    it('goes from the first field back to the button after Cancel', async () => {
      await press('Cancel');
      back();
    });

    it('after Cancel and its question', async () => {
      await write('Buy goggles');
      await press('Cancel');
      await answer('Discard');
      back();
    });

    it('and after saving', async () => {
      await write('Buy goggles');
      await press('Add note');
      expect(api.createPlannerNote).toHaveBeenCalledOnce();
      back();
    });

    it('stays where the student went while the note was being saved', async () => {
      let done = () => {};
      api.createPlannerNote.mockImplementationOnce(() => new Promise((r) => (done = () => r({}))));
      const elsewhere = document.body.appendChild(document.createElement('input'));
      await write('Buy goggles');
      await press('Add note');
      elsewhere.focus();
      await act(async () => done());
      expect([field(), document.activeElement]).toEqual([null, elsewhere]);
      elsewhere.remove();
    });
  });

  it('is not taken when the dashboard opens', () => {
    show();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('To do: adding a note on a phone', () => {
  it('starts from the + in the title row, and turning the phone keeps the form and its text', async () => {
    const phone = stubPhone();
    show();
    const plus = host.querySelector<HTMLButtonElement>('h2 + button')!;
    expect(plus.title).toBe('Add a note');
    act(() => plus.click());
    expect(host.querySelector('h2 + button')).toBeNull();
    const title = () => host.querySelector<HTMLInputElement>('input[aria-label="Note"]')!;
    act(() => type(title(), 'Buy goggles'));
    const field = title();
    await phone.turn(true);
    expect(title()).toBe(field);
    expect(field.value).toBe('Buy goggles');
  });
});
