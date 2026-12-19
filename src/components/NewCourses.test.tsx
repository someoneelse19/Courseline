import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CourseFilterProvider, useCourseFilter } from '../context/CourseFilterContext';
import { NewCourses } from './NewCourses';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const canvas = vi.hoisted(() => ({ source: 'token', courses: [] as Array<{ id: number; name: string; start_at?: string }> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ source: canvas.source }) }));
vi.mock('../hooks/useCanvasData', () => ({ useCourses: () => ({ data: canvas.courses }) }));

const klass = (id: number) => ({ id, name: `Class ${id}`, start_at: '2026-09-01T00:00:00Z' });
const community = (id: number) => ({ id, name: `Library (COM_${id})` });

let filter: ReturnType<typeof useCourseFilter>;
function Probe() {
  filter = useCourseFilter();
  return null;
}
let root: Root;
/** Opens the app anew with these courses in Canvas. */
async function visit(...courses: typeof canvas.courses) {
  act(() => root?.unmount());
  canvas.courses = courses;
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(<CourseFilterProvider><NewCourses /><Probe /></CourseFilterProvider>));
}
const picked = () => filter.selected && [...filter.selected].sort();

beforeEach(() => {
  localStorage.clear();
  canvas.source = 'token';
});
afterEach(() => act(() => root.unmount()));

describe('NewCourses', () => {
  it('ticks a class that turns up after a selection, not a community, and not one the student left out', async () => {
    localStorage.setItem('courseline.selected-courses', '[1]');
    await visit(klass(1), klass(2)); // a selection from before this existed: 2 was left out on purpose
    expect(picked()).toEqual([1]);
    await visit(klass(1), klass(2), klass(3), community(4));
    expect(picked()).toEqual([1, 3]);
    await act(async () => filter.setSelected([1])); // unticked again: it stays so
    await visit(klass(1), klass(2), klass(3), community(4));
    expect(picked()).toEqual([1]);
  });

  it('starts over after “Show everything”', async () => {
    localStorage.setItem('courseline.selected-courses', '[1]');
    await visit(klass(1));
    await act(async () => filter.setSelected(null));
    await visit(klass(1), klass(2));
    expect(picked()).toBeNull();
    await act(async () => filter.setSelected([1]));
    expect(picked()).toEqual([1]);
  });

  it('leaves the selection alone in extension mode, where it decides what is captured', async () => {
    canvas.source = 'extension';
    localStorage.setItem('courseline.selected-courses', '[1]');
    await visit(klass(1));
    await visit(klass(1), klass(2));
    expect(picked()).toEqual([1]);
  });
});
