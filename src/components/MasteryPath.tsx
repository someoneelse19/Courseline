import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { MasteryPaths, ModuleItem } from '../api/types';
import { useApi } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { changedByPath, pathOptions, pathState, type PathOption } from '../lib/masteryPaths';
import { actionsClass, buttonClass, ErrorMessage, linkClass } from './ui';
import { t } from '../i18n';

// Under a unit item with mastery paths (Canvas's conditional release): what the student's score on it unlocks, and
// the choice between sets while Canvas offers several (selectMasteryPath). A row of UnitItems' list.

export function MasteryPathRow({ courseId, item, paths }: { courseId: number; item: ModuleItem; paths: MasteryPaths }) {
  const api = useApi();
  const store = useQueryStore();
  const [confirming, setConfirming] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const state = pathState(paths);
  if (state === 'none') return null;
  const options = pathOptions(paths);
  const chosen = options.find((o) => o.id === Number(paths.selected_set_id)) ?? (state === 'assigned' ? options[0] : undefined);

  const choose = async (setId: number) => {
    setSending(true);
    setError(null);
    try {
      await api.selectMasteryPath(courseId, Number(item.module_id), Number(item.id), setId);
      setConfirming(null);
      store.refreshMatching((key) => changedByPath(key, courseId));
    } catch (err) {
      setError(err as Error);
    } finally {
      setSending(false);
    }
  };

  return (
    <li className="py-2.5 text-sm" style={{ paddingLeft: (item.indent ?? 0) * 16 + 28 }}>
      <div className="rounded-lg border border-separator p-3">
        <p className="font-medium">{t('Mastery path')}</p>
        {state === 'locked' ? (
          <p className="mt-0.5 text-muted">{t('What you do next depends on your score here: it opens once this is graded.')}</p>
        ) : chosen ? (
          <>
            <p className="mt-0.5 text-muted">{state === 'chosen' ? t('You chose these assignments:') : t('Your score unlocked these assignments:')}</p>
            <Assignments courseId={courseId} option={chosen} />
          </>
        ) : (
          <>
            <p className="mt-0.5 text-muted">{t('Choose one set of assignments to do next.')}</p>
            <ol className="mt-2 space-y-3">
              {options.map((o, i) => (
                <li key={o.id} className="rounded-md bg-fill p-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t('Option {n}', { n: i + 1 })}</p>
                  <Assignments courseId={courseId} option={o} />
                  {confirming === o.id ? (
                    <div className={`mt-2 ${actionsClass}`}>
                      <span className="mr-auto text-xs text-muted">{t('Canvas may not let you change this later.')}</span>
                      <button type="button" disabled={sending} onClick={() => setConfirming(null)} className={buttonClass('secondary', 'sm')}>
                        {t('Cancel')}
                      </button>
                      <button type="button" disabled={sending} onClick={() => void choose(o.id)} className={buttonClass('primary', 'sm')}>
                        {sending ? t('Choosing…') : t('Choose')}
                      </button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirming(o.id)} className={`mt-2 ${buttonClass('secondary', 'sm')}`}>
                      {t('Choose this path')}
                    </button>
                  )}
                </li>
              ))}
            </ol>
            {error && (
              <div className="mt-2">
                <ErrorMessage action error={error} />
              </div>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** A set's assignments, each opening its page here (named "Assignment" when Canvas sent no name). */
function Assignments({ courseId, option }: { courseId: number; option: PathOption }) {
  return (
    <ul className="mt-1 space-y-0.5">
      {option.assignments.map((x) => (
        <li key={x.id} className="flex justify-between gap-3">
          <Link to={`/courses/${courseId}/assignments/${x.id}`} className={`min-w-0 truncate ${linkClass}`}>
            {x.name || t('Assignment')}
          </Link>
          {x.points != null && <span className="shrink-0 text-xs text-muted">{t('{n} pts', { n: x.points })}</span>}
        </li>
      ))}
    </ul>
  );
}
