// Helpers shared by the topic files: a refused request read as null (or an empty list) instead of an error.

import { CanvasApiError } from '../client';

export const refused = (err: unknown) => err instanceof CanvasApiError && ['forbidden', 'not_found'].includes(err.kind);
/** A feature the school turned off, or this student may not use: null instead of an error. */
export async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (err) {
    if (refused(err)) return null;
    throw err;
  }
}
export const orEmpty = async <T>(p: Promise<T[]>): Promise<T[]> => (await orNull(p)) ?? [];

/** (courses-groups) Null instead of an error when Canvas hides something from the student (a tab turned off, no permission). */
export async function orHidden<T>(load: () => Promise<T>): Promise<T | null> {
  try {
    return await load();
  } catch (err) {
    if (err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind)) return null;
    throw err;
  }
}
