import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { isHex } from '../lib/accent';
import { isIconKey, type CourseIconKey } from '../lib/courseIcons';

// The user's own color / icon / nickname for each course, overriding the automatic ones. Kept in
// localStorage; a course with no entry uses the automatic color (lib/courseColor.ts), the book icon and Canvas's name.
// The nickname replaces the course's name everywhere (useCourses / useCourse apply it); it stays in this browser unless
// the student keeps their courses in step with Canvas (Settings → Courses, lib/courseSync.ts).
const STORAGE_KEY = 'courseline.course-styles';

export interface CourseStyle {
  color?: string; // #rrggbb
  icon?: CourseIconKey;
  nickname?: string;
}

/** The longest nickname kept. */
export const NICKNAME_MAX = 80;

/** A nickname as saved: trimmed, at most NICKNAME_MAX characters; blank means none. */
export function cleanNickname(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.trim().slice(0, NICKNAME_MAX);
  return v || undefined;
}
type Styles = Record<number, CourseStyle>;

interface CourseStyleValue {
  styles: Styles;
  /** Merge a change into one course's style. */
  setStyle: (courseId: number, patch: CourseStyle) => void;
  /** Back to the automatic color and icon (the nickname stays). */
  reset: (courseId: number) => void;
  /** Sets (or, when blank, clears) one course's nickname. */
  setNickname: (courseId: number, nickname: string) => void;
  /** Merges a change into several courses' styles at once (Settings → Courses, Canvas's brought in). */
  applyStyles: (patches: Record<number, CourseStyle>) => void;
}

function load(): Styles {
  const out: Styles = {};
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, { color?: unknown; icon?: unknown; nickname?: unknown }>;
    for (const [id, s] of Object.entries(raw)) {
      const style: CourseStyle = {};
      if (isHex(s?.color)) style.color = s.color.toLowerCase();
      if (isIconKey(s?.icon)) style.icon = s.icon;
      const nickname = cleanNickname(s?.nickname);
      if (nickname) style.nickname = nickname;
      if (!isEmpty(style)) out[Number(id)] = style;
    }
  } catch {
    /* corrupt or unavailable storage → automatic styles */
  }
  return out;
}

const isEmpty = (s: CourseStyle) => !s.color && !s.icon && !s.nickname;

/** `styles` with one course's entry replaced; an entry left with nothing in it is removed. */
function withStyle(styles: Styles, id: number, style: CourseStyle): Styles {
  const { [id]: _old, ...rest } = styles;
  const kept = Object.fromEntries(Object.entries(style).filter(([, v]) => v !== undefined)) as CourseStyle;
  return isEmpty(kept) ? rest : { ...rest, [id]: kept };
}

const CourseStyleContext = createContext<CourseStyleValue | null>(null);

export function CourseStyleProvider({ children }: { children: ReactNode }) {
  const [styles, setState] = useState<Styles>(load);

  const commit = useCallback((next: Styles) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const setStyle = useCallback((id: number, patch: CourseStyle) => commit(withStyle(styles, id, { ...styles[id], ...patch })), [styles, commit]);
  const reset = useCallback((id: number) => commit(withStyle(styles, id, { nickname: styles[id]?.nickname })), [styles, commit]);
  const setNickname = useCallback((id: number, nickname: string) => commit(withStyle(styles, id, { ...styles[id], nickname: cleanNickname(nickname) })), [styles, commit]);
  const applyStyles = useCallback(
    (patches: Record<number, CourseStyle>) =>
      commit(
        Object.entries(patches).reduce(
          (next, [id, patch]) => withStyle(next, Number(id), { ...next[Number(id)], ...patch, ...(patch.nickname !== undefined && { nickname: cleanNickname(patch.nickname) }) }),
          styles,
        ),
      ),
    [styles, commit],
  );

  const value = useMemo(() => ({ styles, setStyle, reset, setNickname, applyStyles }), [styles, setStyle, reset, setNickname, applyStyles]);
  return <CourseStyleContext.Provider value={value}>{children}</CourseStyleContext.Provider>;
}

export function useCourseStyles(): CourseStyleValue {
  const ctx = useContext(CourseStyleContext);
  if (!ctx) throw new Error('useCourseStyles must be used inside <CourseStyleProvider>');
  return ctx;
}
