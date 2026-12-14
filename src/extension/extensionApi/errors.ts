// What a call that captured data cannot answer rejects with.
import { CanvasApiError } from '../../api/client';
import { t } from '../../i18n';

export const notSynced = (what: string) => new CanvasApiError(`${what} has not been synced yet. Open it in Canvas, or press Sync now.`, 404, 'not_found');
// Not in the course's Canvas menu for students, so no Canvas page ever loads it for the extension to see. From the
// menu alone that cannot be told apart from "the course does not use it" (Canvas also leaves out empty tabs), so the
// message says both. Only a token (the API answers regardless of the menu) can show it. Kind 'hidden': screens show it
// as a note, not as an error.
export const hiddenByCanvas = (what: string) =>
  new CanvasApiError(
    t('{what} is not in this course’s Canvas menu, so the extension cannot see it. Your school may hide it, or the course may not use it. Sign in with a Canvas token to see it.', { what }),
    403,
    'hidden',
  );
export const needsToken = (): Promise<never> =>
  Promise.reject(new CanvasApiError('This needs a Canvas access token. Sign in with a token to use it.', 403, 'forbidden'));
