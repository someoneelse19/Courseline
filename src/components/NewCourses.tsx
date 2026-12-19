import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCourseFilter } from '../context/CourseFilterContext';
import { useCourses } from '../hooks/useCanvasData';
import { useCourseKinds } from '../lib/communities';

/** The courses Canvas listed while a selection was in place: one not in here is new. */
const KNOWN_KEY = 'courseline.known-courses';

function loadKnown(): Set<number> | null {
  try {
    const ids = JSON.parse(localStorage.getItem(KNOWN_KEY) ?? 'null') as unknown;
    return Array.isArray(ids) ? new Set(ids.filter((x): x is number => Number.isInteger(x))) : null;
  } catch {
    return null;
  }
}

function saveKnown(ids: Iterable<number> | null): void {
  try {
    if (ids === null) localStorage.removeItem(KNOWN_KEY);
    else localStorage.setItem(KNOWN_KEY, JSON.stringify([...ids]));
  } catch {
    /* storage unavailable: new classes wait in Settings, unticked */
  }
}

/**
 * Ticks a class the student was enrolled in after choosing their courses (a new semester's), which would otherwise stay
 * hidden. Renders nothing. A new community (library, student life…) is left out: it shows under Communities. A course
 * the student unticked is known, so it stays unticked. Token mode only: with the extension, the selection also decides
 * which courses it captures.
 */
export function NewCourses() {
  const { source } = useAuth();
  const { data } = useCourses();
  const { selected, setSelected } = useCourseFilter();
  const { isClass } = useCourseKinds();

  useEffect(() => {
    if (source !== 'token' || !data) return;
    // No selection: everything shows. The next one starts from the courses there are then.
    if (selected === null) return saveKnown(null);
    const known = loadKnown();
    // The first time with this selection, what is there now is the starting point: nothing the student left out returns.
    const fresh = known ? data.filter((c) => !known.has(c.id)) : data;
    if (!fresh.length) return;
    saveKnown([...(known ?? []), ...fresh.map((c) => c.id)]);
    const classes = known ? fresh.filter((c) => !selected.has(c.id) && isClass(c)) : [];
    if (classes.length) setSelected([...selected, ...classes.map((c) => c.id)]);
  }, [source, data, selected, setSelected, isClass]);

  return null;
}
