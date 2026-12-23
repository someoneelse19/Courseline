// The viewer's toolbar controls: the page box and the zoom stepper.
import { useRef, useState, useSyncExternalStore } from 'react';
import { t } from '../../i18n';
import { UiIcon } from '../icons';
import type { LiveZoom } from './usePinchZoom';
import { clampZoom, MAX_ZOOM, MIN_ZOOM, stepZoom } from './zoom';

// The page box and the zoom control are gray fills like the toolbar's buttons (h-7.5: the same height), not outlined
// fields, so the toolbar is one kind of control throughout.
const fieldBox = 'inline-flex h-7.5 items-center rounded-md bg-fill px-2 text-sm focus-within:ring-2 focus-within:ring-accent-500';
/** One end of the zoom control: a square button inside its gray fill. */
const zoomStep =
  'inline-grid h-7.5 w-7.5 place-items-center rounded-md text-muted transition-colors hover:bg-fill-strong hover:text-label disabled:pointer-events-none disabled:opacity-30';

/** A small whole-number box: type a value, Enter (or leaving the box) applies it, Escape cancels. */
function NumberField({ value, onCommit, ariaLabel, title, className = 'w-10 text-right' }: { value: number; onCommit: (n: number) => void; ariaLabel: string; title?: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      setDraft(null);
      return;
    }
    if (draft === null) return;
    const n = Number.parseInt(draft, 10);
    if (Number.isFinite(n)) onCommit(n);
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      title={title}
      value={draft ?? String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur(); // the blur applies it
        else if (e.key === 'Escape') {
          e.stopPropagation(); // cancels the edit; a second Esc closes the viewer
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
      onBlur={commit}
      className={`${className} bg-transparent tabular-nums outline-hidden`}
    />
  );
}

/** `live`: the zoom under two fingers, shown while they move. */
export function ZoomControls({ zoom: drawn, live, setZoom }: { zoom: number; live: LiveZoom; setZoom: (z: number) => void }) {
  const zoom = useSyncExternalStore(live.subscribe, live.get) ?? drawn;
  return (
    // One control, like a Mac's zoom stepper: − and + at the ends of a gray fill, the percent (typed into) between them.
    <div className="inline-flex h-7.5 items-center rounded-md bg-fill text-sm" role="group" aria-label={t('Zoom')}>
      <button type="button" aria-label={t('Zoom out')} title={t('Zoom out (-)')} disabled={zoom <= MIN_ZOOM + 1e-6} onClick={() => setZoom(stepZoom(zoom, -1))} className={zoomStep}>
        <UiIcon name="minus" />
      </button>
      <label className="inline-flex h-full items-center rounded-sm px-1 focus-within:ring-2 focus-within:ring-accent-500">
        <NumberField ariaLabel={t('Zoom percent')} title={t('Type a zoom from 25 to 500, then press Enter (0 resets to 100%)')} value={Math.round(zoom * 100)} onCommit={(n) => setZoom(clampZoom(n / 100))} className="w-[3ch] text-right" />
        <span className="text-muted">%</span>
      </label>
      <button type="button" aria-label={t('Zoom in')} title={t('Zoom in (+)')} disabled={zoom >= MAX_ZOOM - 1e-6} onClick={() => setZoom(stepZoom(zoom, 1))} className={zoomStep}>
        <UiIcon name="plus" />
      </button>
    </div>
  );
}

export function PageControls({ label, current, total, goTo }: { label: string; current: number; total: number; goTo: (n: number) => void }) {
  const name = t(label);
  return (
    <div className="flex items-center gap-1.5 text-sm" role="group" aria-label={t('{label} navigation', { label: name })}>
      <span className="text-muted">{name}</span>
      <div className={fieldBox}>
        <NumberField ariaLabel={t('{label} number', { label: name })} title={t('Type a {label} number and press Enter to jump to it', { label: name.toLowerCase() })} value={current} onCommit={(n) => goTo(Math.min(total, Math.max(1, n)))} className="w-8 text-center" />
      </div>
      <span className="text-muted">{t('of {total}', { total })}</span>
    </div>
  );
}
