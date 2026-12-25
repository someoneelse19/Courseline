import type { CanvasApi } from '../api/canvas';
import type { UserProfile } from '../api/types';
import type { Snapshot } from '../extension/bridge';

// What useAuth() gives (AuthContext.tsx).

/** 'unreachable': a token is saved, but Canvas could not be asked about it at the start (pages/UnreachablePage.tsx). */
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'unreachable';

export interface Tried {
  baseUrl: string;
  token: string;
  expires: string;
}

export interface AuthValue {
  status: AuthStatus;
  user: UserProfile | null;
  /** Non-null only when `status` is 'authenticated'. Prefer the useApi() hook. */
  api: CanvasApi | null;
  baseUrl: string | null;
  /** The first characters of the token in use, to tell it from others in Canvas's list. The token itself is not given out. */
  tokenHint: string | null;
  error: string | null;
  /** While 'unreachable': why Canvas could not be asked, whether it is being asked again, and how to do or stop that. */
  startError: Error | null;
  checking: boolean;
  retry: () => void;
  stopRetry: () => void;
  /** 'token': data comes from Canvas's API. 'extension': from what the browser extension captured. */
  source: 'token' | 'extension';
  /** What the extension captured (extension mode only). */
  snapshot: Snapshot | null;
  /** Bumps whenever new captured data arrives, so cached screens can be rebuilt. */
  dataVersion: string;
  /** The extension is installed but the student chose a token last time. */
  extensionAvailable: boolean;
  enableExtension: () => void;
  /** `expires`: the day the token ends (YYYY-MM-DD), kept with it. On the hosted build a sign-in that fails leaves the one before it as it was. */
  login: (baseUrl: string, token: string, expires?: string | null) => void;
  /** After a sign-in that failed: what was typed, for the form. No token when Canvas refused it. In memory, gone once one has worked. */
  tried: Tried | null;
  /** The sign-in form says whether something is typed in it: then it stays, even if another tab signs in. */
  onForm: (inUse: boolean) => void;
  /** Another tab signed in as another student, and this one went on as them. */
  switched: boolean;
  /** After a sign-in that failed: back to the one before it. Null when there was none. */
  resume: (() => void) | null;
  logout: () => void;
}
