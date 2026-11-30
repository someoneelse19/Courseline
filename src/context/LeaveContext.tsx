import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buttonClass } from '../components/ui';
import { useAuth } from './AuthContext';
import { t } from '../i18n';

// Asking before leaving Courseline. Any link to another site (Canvas included) asks first, in a small dialog, unless it
// is plain that it leaves: a link labelled with ExternalLabel ("Open in Canvas ↗"), a ToolCard ("Opens in a new tab"),
// a download button. "Don't ask again for <site>" remembers the site (courseline.trusted-sites); Settings lists them.
//
// Links are caught in one place: a click listener on the document (capture phase), so instructor HTML, message links
// and document previews are all covered without each knowing about it. Opening a site from code goes through
// `useLeave()` instead. A link opts out with `data-leave-ok` on it or an ancestor, or a `data-leave-label` inside it.

const STORAGE_KEY = 'courseline.trusted-sites';

function loadTrusted(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((h): h is string => typeof h === 'string' && h.length > 0) : [];
  } catch {
    return [];
  }
}

function saveTrusted(list: string[]) {
  try {
    if (list.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // private mode / storage full: remembered for this session only
  }
}

/** The site (host) a web address outside Courseline goes to, or null for one inside it or not on the web (mailto:…). */
export function outsideHost(url: string, origin = window.location.origin): string | null {
  try {
    const u = new URL(url, origin);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.origin === origin ? null : u.host.toLowerCase();
  } catch {
    return null;
  }
}

/** Whether a click on this link should ask first (before the site is checked against the trusted list). */
export function linkNeedsAsking(a: HTMLAnchorElement): boolean {
  if (a.hasAttribute('download')) return false; // a download button: it says so
  if (a.closest('[data-leave-ok]') || a.querySelector('[data-leave-label]')) return false; // labelled as leaving
  if (a.closest('[contenteditable="true"]')) return false; // a link being written in the editor does not open
  return true;
}

interface LeaveValue {
  /** Runs `open` (which opens `url`) at once when it stays in Courseline or the site is trusted, else after the student agrees. */
  leave: (url: string, open: () => void, opts?: { newTab?: boolean }) => void;
  trusted: string[];
  forget: (host: string) => void;
}

const LeaveContext = createContext<LeaveValue | null>(null);

interface Pending {
  url: string;
  host: string;
  newTab: boolean;
  open: () => void;
}

export function LeaveProvider({ children }: { children: ReactNode }) {
  const { baseUrl } = useAuth();
  const [trusted, setTrusted] = useState(loadTrusted);
  const [pending, setPending] = useState<Pending | null>(null);
  const trustedRef = useRef(trusted);
  trustedRef.current = trusted;

  const leave = useCallback<LeaveValue['leave']>((url, open, opts) => {
    const host = outsideHost(url);
    if (!host || trustedRef.current.includes(host)) return open();
    setPending({ url: new URL(url, window.location.origin).href, host, newTab: opts?.newTab ?? true, open });
  }, []);

  const forget = useCallback((host: string) => {
    setTrusted((list) => {
      const next = list.filter((h) => h !== host);
      saveTrusted(next);
      return next;
    });
  }, []);

  // Every link on the page: a plain or modified click, and a middle click (auxclick), which would open a tab.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || (e.type === 'auxclick' && e.button !== 1)) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement) || !linkNeedsAsking(a)) return;
      const host = outsideHost(a.href);
      if (!host || trustedRef.current.includes(host)) return;
      e.preventDefault();
      const newTab = a.target === '_blank' || e.type === 'auxclick' || e.metaKey || e.ctrlKey || e.shiftKey;
      const url = a.href;
      setPending({
        url,
        host,
        newTab,
        open: () => (newTab ? window.open(url, '_blank', 'noopener,noreferrer') : window.location.assign(url)),
      });
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
    };
  }, []);

  const proceed = (remember: boolean) => {
    if (!pending) return;
    if (remember && !trusted.includes(pending.host)) {
      const next = [...trusted, pending.host];
      saveTrusted(next);
      setTrusted(next);
      trustedRef.current = next;
    }
    setPending(null);
    pending.open(); // still inside the click on Continue, so the browser lets a new tab open
  };

  let canvasHost: string | null = null;
  try {
    canvasHost = baseUrl ? new URL(baseUrl).host.toLowerCase() : null;
  } catch {
    canvasHost = null;
  }

  const value = useMemo(() => ({ leave, trusted, forget }), [leave, trusted, forget]);
  return (
    <LeaveContext.Provider value={value}>
      {children}
      {pending && <LeaveDialog pending={pending} canvas={pending.host === canvasHost} onCancel={() => setPending(null)} onProceed={proceed} />}
    </LeaveContext.Provider>
  );
}

function LeaveDialog({ pending, canvas, onCancel, onProceed }: { pending: Pending; canvas: boolean; onCancel: () => void; onProceed: (remember: boolean) => void }) {
  const [remember, setRemember] = useState(false);
  // Escape closes this dialog only, not an overlay under it (the file viewer): handled on the window, first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  const where = canvas ? t('Canvas') : pending.host;
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="leave-title"
      aria-describedby="leave-text"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="w-full max-w-md rounded-xl border border-edge bg-surface p-5 shadow-xl">
        <h2 id="leave-title" className="text-base font-semibold">
          {t('Leave Courseline?')}
        </h2>
        <p id="leave-text" className="mt-2 text-sm text-muted">
          {pending.newTab ? t('This link opens {site} in a new tab, outside Courseline.', { site: where }) : t('This link takes you to {site}, outside Courseline.', { site: where })}
        </p>
        <p className="mt-3 line-clamp-3 break-all rounded-lg bg-fill px-3 py-2 text-xs text-muted" title={pending.url}>
          {pending.url}
        </p>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-accent-600" />
          {t('Don’t ask again for {site}', { site: pending.host })}
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={buttonClass('secondary')}>
            {t('Stay')}
          </button>
          <button type="button" autoFocus onClick={() => onProceed(remember)} className={buttonClass('primary')}>
            {t('Continue')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Outside a LeaveProvider (a component rendered on its own, in a test): open without asking. */
const NO_PROVIDER: LeaveValue = { leave: (_url, open) => open(), trusted: [], forget: () => {} };

/** `leave(url, open)`: open a site outside Courseline, asking first (see LeaveProvider). */
export function useLeave(): LeaveValue {
  return useContext(LeaveContext) ?? NO_PROVIDER;
}
