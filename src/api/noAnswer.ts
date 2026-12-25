// A request that got no answer: the browser does not say why. Where the hosted proxy is in between, Courseline finds out
// whether the connection works by asking the site it was opened from, which is another server.

import { t } from '../i18n';
import { CanvasApiError } from './client';

/** How long the site may take to answer (ms). */
const LIMIT = 4_000;

let asking: Promise<boolean> | null = null;
async function ask(): Promise<boolean> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LIMIT);
  try {
    return (await fetch(new URL(`${import.meta.env.BASE_URL}favicon.svg`, location.origin), { method: 'HEAD', cache: 'no-store', credentials: 'omit', signal: ctl.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
/** Whether this device's connection works. One question for all the requests that fail at a time. */
const connected = async () => navigator.onLine !== false && (asking ??= ask().finally(() => (asking = null)));

/** Could not reach Canvas, for a reason nobody has looked for. `late`: it was only too slow. */
export const noAnswer = (late = false) => new CanvasApiError(t('Could not reach Canvas. Check the Canvas address and your connection, then try again.'), 0, 'network', late ? 'late' : 'failed');

/** The same error, or one that says it is not the student's connection. Only for what went through the hosted proxy. */
export async function explained<E>(err: E): Promise<E | CanvasApiError> {
  if (!(err instanceof CanvasApiError) || (err.reach !== 'late' && err.reach !== 'failed') || !(await connected())) return err;
  const text = err.reach === 'late' ? t('No answer came in time. Your connection works: the delay is at Canvas or at Courseline’s server. Try again shortly.') : t('Courseline’s server cannot be reached right now. Your connection works. Try again shortly.');
  return new CanvasApiError(text, 0, 'network', 'connected');
}
