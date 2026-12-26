import { CanvasApiError } from '../api/client';

// Telling "Canvas has nothing here" from "Canvas did not answer": a screen may say "nothing" only for the first.

/** The error, when it means that loading failed. Undefined when Canvas does not show this to the student, or hides it: that part is not there. */
export function loadFailure(error: Error | null | undefined): Error | undefined {
  if (!error || (error instanceof CanvasApiError && ['hidden', 'forbidden', 'unauthorized', 'not_found'].includes(error.kind))) return undefined;
  return error;
}

/** Whether two requests failed for the same reason: Canvas down or no connection, say, whatever each one's words. */
export function sameReason(a: Error, b: Error): boolean {
  return a instanceof CanvasApiError && b instanceof CanvasApiError ? a.kind === b.kind : a.message === b.message;
}
