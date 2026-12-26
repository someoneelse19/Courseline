import { useRef, useState } from 'react';
import { actionsClass, buttonClass } from '../../components/ui';
import { useApi, useAuth } from '../../context/AuthContext';
import { useCourseFilter } from '../../context/CourseFilterContext';
import { useCourseStyles } from '../../context/CourseStyleContext';
import { useQueryStore } from '../../context/DataContext';
import { t } from '../../i18n';
import { canvasNickname, fromCanvas, setSyncWithCanvas, syncWithCanvas } from '../../lib/courseSync';
import { Switch } from '../../components/Switch';

// Settings → Courses: keeping the courses' nicknames, colors and order in step with Canvas (lib/courseSync.ts).

/** How long a color must stay put before it goes to Canvas (the custom picker changes it while it is dragged). */
const COLOR_SETTLE_MS = 600;

/**
 * The switch's state, and what sends a change to Canvas when it is on (token mode): a nickname at once (then the
 * course list reloads, since Canvas names a nicknamed course by its nickname), a color once it settles, the order at
 * once. A refusal is kept in `error` for the card to show.
 */
export function useCanvasSync() {
  const api = useApi();
  const store = useQueryStore();
  const { source } = useAuth();
  const [on, setOnState] = useState(syncWithCanvas);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const active = on && source === 'token';
  const send = (request: () => Promise<unknown>, then?: () => void) => {
    if (!active) return;
    setError(null);
    request().then(then, (e: Error) => setError(e.message));
  };
  return {
    available: source === 'token',
    on: active,
    error,
    setOn: (value: boolean) => {
      setSyncWithCanvas(value);
      setOnState(value);
      setError(null);
    },
    nickname: (courseId: number, value: string) => send(() => api.setCanvasNickname(courseId, canvasNickname(value)), () => store.refreshMatching((key) => key === 'courses' || key === `course:${courseId}`)),
    color: (courseId: number, hex: string) => {
      if (!active) return;
      clearTimeout(timers.current.get(courseId));
      timers.current.set(courseId, setTimeout(() => send(() => api.setCanvasCourseColor(courseId, hex)), COLOR_SETTLE_MS));
    },
    order: (courseIds: number[]) => send(() => api.setCanvasCourseOrder(courseIds)),
  };
}

/** The switch, **Bring in Canvas's** (after a confirm: it replaces what is set here) and what Canvas refused. */
export function CanvasSyncControls({ sync, courseIds }: { sync: ReturnType<typeof useCanvasSync>; courseIds: number[] }) {
  const api = useApi();
  const { applyStyles } = useCourseStyles();
  const { order, setOrder } = useCourseFilter();
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: string }>({});
  if (!sync.available) return null;
  const bringIn = async () => {
    setState({ busy: true });
    try {
      const canvas = await api.getCanvasCourseStyles();
      const brought = fromCanvas(canvas, courseIds);
      applyStyles(brought.styles);
      if (brought.order) setOrder([...brought.order, ...(order ?? []).filter((id) => !brought.order!.includes(id))]);
      setState({ done: true });
      setConfirming(false);
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  };
  const problem = sync.error ?? state.error;
  return (
    <div className="mb-4 rounded-lg border border-edge p-3">
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <span className="min-w-0 flex-1">
          <span className="font-medium">{t('Keep in step with Canvas')}</span>
          <span className="block text-xs text-muted">{t('Nicknames (under 60 characters), colors and the order change in Canvas too.')}</span>
        </span>
        <Switch checked={sync.on} onChange={sync.setOn} />
      </label>
      <div className={`mt-2 text-xs ${confirming ? actionsClass : 'flex flex-wrap items-center gap-2'}`}>
        {confirming ? (
          <>
            <span className="mr-auto">{t('This replaces the nicknames, colors and order set here.')}</span>
            <button type="button" onClick={() => setConfirming(false)} disabled={state.busy} className={buttonClass('secondary', 'xs')}>
              {t('Cancel')}
            </button>
            <button type="button" onClick={() => void bringIn()} disabled={state.busy} className={buttonClass('primary', 'xs')}>
              {state.busy ? t('Bringing them in…') : t('Bring them in')}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={`${buttonClass('secondary', 'xs')} max-md:shrink max-md:whitespace-normal max-md:text-left`}>
            {t('Bring in Canvas’s nicknames, colors and order')}
          </button>
        )}
        {state.done && !confirming && <span role="status" className="text-muted">{t('Brought in from Canvas.')}</span>}
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">
          {t('Canvas did not take it: {error}', { error: problem })}
        </p>
      )}
    </div>
  );
}
