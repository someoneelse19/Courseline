import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, Course, PlannerItem } from '../api/types';
import { answer } from '../test/question';
import { stubPhone } from '../test/phoneScreen';
import { dropdown } from '../test/select';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const api = { updatePlannerNote: vi.fn(async () => ({})), deletePlannerNote: vi.fn(), setPlannerDone: vi.fn(), createPlannerNote: vi.fn(async (): Promise<{ id?: number }> => ({ id: 55 })) };
let missing: Assignment[] | undefined = [];
let missingError: Error | undefined;
let planner: PlannerItem[] | undefined = [];
const refetch = vi.fn();
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: 'token', baseUrl: 'https://school.test' }), useApi: () => api }));
vi.mock('../hooks/useCanvasData', () => ({
  useMissingSubmissions: () => ({ data: missing, error: missingError, refetch }),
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
const note = (id = 55, title = 'Buy lab goggles'): PlannerItem => ({
  plannable_id: id,
  plannable_type: 'planner_note',
  plannable_date: tomorrowNoon(),
  plannable: { id, title, todo_date: tomorrowNoon() },
  course_id: 1,
});

let host: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  missing = [];
  missingError = undefined;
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
    // The date first and whole; the course after it is the part that is cut.
    const [when, where] = [...section.querySelectorAll('li')[0].querySelectorAll('p:last-child > span')];
    expect(when.textContent).toMatch(/^Was due .+ · $/);
    expect(when.classList.contains('shrink-0')).toBe(true);
    expect([where.textContent, where.classList.contains('truncate')]).toEqual(['Biology', true]);
  });

  it('says nothing when nothing is missing', () => {
    show();
    expect(host.querySelector('section[aria-label="Missing"]')).toBeNull();
  });
});

describe('To do: the week', () => {
  const work = (id: number, name: string, done = false): PlannerItem => ({ plannable_id: id, plannable_type: 'assignment', plannable_date: tomorrowNoon(), plannable: { id, title: name }, course_id: 1, context_name: 'Biology', planner_override: done ? { id, marked_complete: true } : null }) as unknown as PlannerItem;
  const rows = () => [...host.querySelectorAll('li p:first-child')].map((p) => p.textContent);
  const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name);
  const box = (name: string) => host.querySelector<HTMLInputElement>(`input[aria-label="Mark ${name} as done"], input[aria-label="Mark ${name} as not done"]`)!;

  it('shows five not done; the rest, and then the done ones, under Show all', () => {
    planner = [work(1, 'Done', true), ...[2, 3, 4, 5, 6, 7].map((n) => work(n, `W${n}`))];
    show();
    expect(rows()).toEqual(['W2', 'W3', 'W4', 'W5', 'W6']);
    act(() => button('Show all (7)')!.click());
    expect(rows()).toEqual(['W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'Done']);
    act(() => button('Show less')!.click());
    expect(rows()).toHaveLength(5);
  });

  it('what is ticked here stays in place, crossed out, also once Canvas has it, until the page is opened again', async () => {
    planner = [work(1, 'One'), work(2, 'Two')];
    show();
    await act(async () => box('One').click());
    planner = [work(1, 'One', true), work(2, 'Two')];
    show();
    expect(rows()).toEqual(['One', 'Two']);
    expect(box('One').checked).toBe(true);
    await act(async () => box('One').click()); // a wrong tap undone
    expect(box('One').checked).toBe(false);
    act(() => root.unmount());
    root = createRoot(host);
    show();
    expect(rows()).toEqual(['Two']);
    expect(button('Show all (2)')).toBeTruthy();
  });

  it('a note added or moved past the first five opens the whole list; with room for it, the list stays', async () => {
    const write = async () => {
      const field = host.querySelector<HTMLInputElement>('input[aria-label="Note"]')!;
      await act(async () => type(field, 'Bring goggles'));
    };
    const week = [1, 2, 3, 4, 5].map((n) => work(n, `W${n}`));
    const add = async () => {
      await act(async () => button('Add a note')!.click());
      await write();
      await act(async () => button('Add note')!.click());
    };
    planner = [...week.slice(1), work(9, 'Done', true)];
    show();
    await add();
    planner = [...week.slice(1), note(55, 'Bring goggles'), work(9, 'Done', true)];
    show();
    expect(rows()).toEqual(['W2', 'W3', 'W4', 'W5', 'Bring goggles']);

    planner = [...week.slice(0, 4), note(55, 'Bring goggles'), work(5, 'W5')];
    show();
    expect(rows()).not.toContain('W5');
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Edit note Bring goggles"]')!.click());
    await act(async () => button('Save')!.click());
    planner = [...week, note(55, 'Bring goggles')];
    show();
    expect(rows()).toContain('Bring goggles');

    act(() => button('Show less')!.click());
    expect(rows()).toHaveLength(5);
    api.createPlannerNote.mockResolvedValueOnce({ id: 56 });
    await add();
    planner = [...week, note(55, 'Bring goggles'), note(56, 'Second')];
    show();
    expect(rows()).toContain('Second');
  });

  it('a note added while the week is still loading opens the whole list too', async () => {
    planner = undefined;
    show();
    await act(async () => button('Add a note')!.click());
    await act(async () => type(host.querySelector<HTMLInputElement>('input[aria-label="Note"]')!, 'Bring goggles'));
    await act(async () => button('Add note')!.click());
    planner = [...[1, 2, 3, 4, 5, 6].map((n) => work(n, `W${n}`)), note(55, 'Bring goggles')];
    show();
    expect(rows()).toContain('Bring goggles');
    act(() => button('Show less')!.click());
    show();
    expect(rows()).toHaveLength(5); // once
  });

  describe('a note added while the list is from the last visit', () => {
    const week = (n: number) => Array.from({ length: n }, (_, i) => work(i + 1, `W${i + 1}`));
    const add = async (day?: string) => {
      await act(async () => button('Add a note')!.click());
      await act(async () => type(host.querySelector<HTMLInputElement>('input[aria-label="Note"]')!, 'Bring goggles'));
      if (day) await act(async () => type(host.querySelector<HTMLInputElement>('input[type="date"]')!, day));
      await act(async () => button('Add note')!.click());
    };
    const answers = (...items: PlannerItem[]) => {
      planner = items;
      show();
    };

    it('opens the whole list when the note comes, past the first five', async () => {
      answers(...week(3));
      await add();
      answers(...week(7)); // asked for before the note
      expect(rows()).toHaveLength(5);
      answers(...week(7), note(55, 'Bring goggles'));
      expect(rows()).toContain('Bring goggles');
    });

    it('leaves the list as it is when the note is among the first five', async () => {
      answers(...week(3));
      await add();
      answers(note(55, 'Bring goggles'), ...week(7));
      expect(rows()).toHaveLength(5);
    });

    it('does not open it later for a note that was refused, or for a day outside the week', async () => {
      answers(...week(3));
      api.createPlannerNote.mockRejectedValueOnce(new Error('Refused'));
      await add();
      await act(async () => button('Cancel')!.click());
      await answer('Discard');
      answers(...week(7), note(55, 'Another'));
      expect(rows()).toHaveLength(5);

      await add('2999-01-01');
      answers(...week(7), note(55, 'Bring goggles')); // as if its day had come
      expect(rows()).toHaveLength(5);
    });
  });

  it('with all of it done, says that nothing is left', () => {
    planner = [work(1, 'One', true)];
    show();
    expect(host.textContent).toContain('Nothing left to do this week.');
    act(() => button('Show all (1)')!.click());
    expect(rows()).toEqual(['One']);
  });
});

describe('To do: while it loads', () => {
  const list = () => host.querySelectorAll('li').length;

  it('shows the missing work and the week together', () => {
    missing = undefined;
    planner = [note()];
    show();
    expect(list()).toBe(0);
    expect(host.querySelector('[role=status]')).not.toBeNull();
    missing = [assignment(7, 'Lab report', 1, 3)];
    show();
    expect(list()).toBe(2);
    expect(host.querySelector('[role=status]')).toBeNull();
  });

  it('does not wait for one that failed, nor long for one that never answers', () => {
    vi.useFakeTimers();
    try {
      missing = undefined;
      planner = [note()];
      show();
      act(() => vi.advanceTimersByTime(1000));
      expect(list()).toBe(0);
      act(() => vi.advanceTimersByTime(1000));
      expect(list()).toBe(1);

      act(() => root.unmount());
      root = createRoot(host);
      missingError = new Error('Down');
      show();
      expect(list()).toBe(1);
      expect(host.textContent).toContain('Something went wrong');
    } finally {
      vi.useRealTimers();
    }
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

  describe('and one is changed or deleted', () => {
    const pencil = (name: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="Edit note ${name}"]`);
    const open = async (name: string) => {
      await act(async () => pencil(name)!.click());
      expect(document.activeElement).toBe(field());
    };
    /** Canvas's next answer. */
    const answers = (...items: PlannerItem[]) => {
      planner = items;
      show();
    };
    beforeEach(() => answers(note(1, 'Apron'), note(2, 'Boots'), note(3, 'Coat')));

    it('goes from the note’s field back to its pencil after Cancel, and after saving', async () => {
      await open('Boots');
      await press('Cancel');
      expect([field(), document.activeElement]).toEqual([null, pencil('Boots')]);
      await open('Boots');
      await write('Gloves');
      await press('Cancel');
      await answer('Discard');
      expect(document.activeElement).toBe(pencil('Boots'));
      await open('Boots');
      await write('Gloves');
      await press('Save');
      expect(document.activeElement).toBe(pencil('Boots'));
      answers(note(1, 'Apron'), note(3, 'Coat'), note(2, 'Gloves')); // moved to another day
      expect(document.activeElement).toBe(pencil('Gloves'));
    });

    it('goes to a neighbour when the note leaves the week', async () => {
      await open('Boots');
      await press('Save');
      answers(note(1, 'Apron'), note(3, 'Coat'));
      expect(document.activeElement).toBe(pencil('Coat'));
    });

    it('goes to the note after a deleted one, else the one before, else to Add a note', async () => {
      const remove = async (name: string) => {
        const cross = button(`Delete note ${name}`);
        cross.focus();
        await act(async () => cross.click());
        await answer('Delete');
      };
      await remove('Boots');
      answers(note(1, 'Apron'), note(3, 'Coat'));
      expect(document.activeElement).toBe(pencil('Coat'));
      await remove('Coat');
      answers(note(1, 'Apron'));
      expect(document.activeElement).toBe(pencil('Apron'));
      await remove('Apron');
      answers();
      expect(document.activeElement).toBe(button('Add a note'));
    });

    it('stays where the student went meanwhile', async () => {
      await act(async () => button('Delete note Boots').click());
      await answer('Delete');
      pencil('Apron')!.focus();
      answers(note(1, 'Apron'), note(3, 'Coat'));
      expect(document.activeElement).toBe(pencil('Apron'));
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
