// Settings → Courses → "Keep in step with Canvas": the nicknames, colors and order set in Courseline also go to
// Canvas (its own nicknames, course colors and dashboard order), and Canvas's can be brought in. Off unless switched on;
// token mode only.
import type { CanvasCourseStyles } from '../api/types';
import type { CourseStyle } from '../context/CourseStyleContext';
import { isHex } from './accent';

/** Canvas takes nicknames of fewer than 60 characters. */
export const CANVAS_NICKNAME_MAX = 59;

const SYNC_KEY = 'courseline.sync-course-styles';

/** Whether Settings → Courses sends its changes to Canvas too. */
export function syncWithCanvas(): boolean {
  try {
    return localStorage.getItem(SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSyncWithCanvas(on: boolean): void {
  try {
    if (on) localStorage.setItem(SYNC_KEY, '1');
    else localStorage.removeItem(SYNC_KEY);
  } catch {
    /* ignore */
  }
}

/** A nickname as Canvas will take it: trimmed, at most CANVAS_NICKNAME_MAX characters ('' removes it). */
export const canvasNickname = (value: string): string => value.trim().slice(0, CANVAS_NICKNAME_MAX).trim();

/**
 * What bringing in Canvas's changes for `courseIds`: the nickname and color Canvas has for each (others untouched), and
 * Canvas's dashboard order, courses it has no place for after the rest in their current order (null when Canvas has no
 * order for any of them).
 */
export function fromCanvas(canvas: CanvasCourseStyles, courseIds: readonly number[]): { styles: Record<number, CourseStyle>; order: number[] | null } {
  const styles: Record<number, CourseStyle> = {};
  for (const id of courseIds) {
    const style: CourseStyle = {};
    const nickname = canvas.nicknames[id]?.trim();
    if (nickname) style.nickname = nickname;
    const color = canvas.colors[id];
    if (isHex(color)) style.color = color.toLowerCase();
    if (style.nickname || style.color) styles[id] = style;
  }
  const placed = courseIds.filter((id) => typeof canvas.positions[id] === 'number');
  const order = placed.length ? [...placed.sort((a, b) => canvas.positions[a] - canvas.positions[b]), ...courseIds.filter((id) => !placed.includes(id))] : null;
  return { styles, order };
}
