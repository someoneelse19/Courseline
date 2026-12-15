import { normalizeBaseUrl } from '../api/client';

/**
 * With the dev proxy on, every Canvas request (token included) goes to the proxy's target from `.env`
 * (`VITE_CANVAS_BASE_URL`), whatever address was typed at sign-in. Returns that target's host when it is not the typed
 * Canvas, so the sign-in form can say where the token would really go; null when they match or the proxy is off.
 */
export function proxyTargetMismatch(typed: string, proxyTarget: string | undefined, proxyOn: boolean): string | null {
  if (!proxyOn || !proxyTarget || !typed.trim()) return null;
  try {
    const target = new URL(normalizeBaseUrl(proxyTarget));
    return target.origin === new URL(normalizeBaseUrl(typed)).origin ? null : target.host;
  } catch {
    return null;
  }
}
