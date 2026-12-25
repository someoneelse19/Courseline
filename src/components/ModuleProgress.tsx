import { useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import type { Module, ModuleItem } from '../api/types';
import { useApi, useAuth } from '../context/AuthContext';
import { useFileViewer } from '../context/FileViewerContext';
import { useModuleItemSequence, useRefreshModules } from '../hooks/useCanvasData';
import { useCanvasTab } from '../hooks/useCanvasTab';
import { formatDue, formatPoints, isPast } from '../lib/format';
import { htmlText } from '../lib/html';
import { t } from '../i18n';
import { UiIcon } from './icons';
import { chipClass, TabBlocked, tapAreaClass } from './ui';

// Canvas module progress, as the student sees it in Canvas's Modules page: what completes each item (with a check once
// it is done, and "Mark as done" where that is the requirement), whether a module is locked and why, and whether it is
// complete. Also the Previous / Next links an item's page shows when it sits in a module (module_item_sequence).

const doneClass = 'text-green-700 dark:text-green-400';

/** The label of what completes an item, or null when it has no requirement. */
export function requirementLabel(req: ModuleItem['completion_requirement']): string | null {
  switch (req?.type) {
    case undefined:
      return null;
    case 'must_view':
      return t('View');
    case 'must_submit':
      return t('Submit');
    case 'must_contribute':
      return t('Contribute');
    case 'min_score':
      return req.min_score != null ? t('Score at least {n}', { n: formatPoints(req.min_score) }) : t('Score');
    case 'min_percentage':
      return req.min_percentage != null ? t('Score at least {n}%', { n: formatPoints(req.min_percentage) }) : t('Score');
    case 'must_mark_done':
      return t('Mark as done');
    default:
      return null;
  }
}

/** How many of a module's items with a requirement are done, out of how many there are. */
export function moduleProgress(module: Module): { done: number; total: number } {
  const reqs = (module.items ?? []).map((i) => i.completion_requirement).filter((r) => r !== undefined);
  return { done: reqs.filter((r) => r.completed).length, total: reqs.length };
}

/**
 * Beside a module's name: Completed, or how many of its requirements are done; only for a module the teacher gave
 * requirements to (Canvas calls a module without any "completed" from the start, which says nothing). Locked shows
 * either way.
 */
export function ModuleBadge({ module }: { module: Module }) {
  const { done, total } = moduleProgress(module);
  if (total > 0 && module.state !== 'locked' && (module.state === 'completed' || done === total))
    return (
      <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${doneClass}`}>
        <UiIcon name="check" className="h-3.5 w-3.5" />
        {t('Completed')}
      </span>
    );
  if (module.state === 'locked')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-normal text-amber-700 dark:text-amber-400">
        <UiIcon name="lock" className="h-3.5 w-3.5" />
        {t('locked')}
      </span>
    );
  if (total === 0) return null;
  return <span className="shrink-0 text-xs text-muted">{t('{done} of {total} done', { done, total })}</span>;
}

/** Above a module's items: why it is locked (a date, modules to finish first) and whether items go in order. */
export function ModuleNote({ module, modules, className = '' }: { module: Module; modules: Module[]; className?: string }) {
  const lines: string[] = [];
  if (module.state === 'locked') {
    if (module.unlock_at && !isPast(module.unlock_at)) lines.push(t('Locked until {date}', { date: formatDue(module.unlock_at) }));
    const names = (module.prerequisite_module_ids ?? []).map((id) => modules.find((m) => m.id === id)?.name).filter((n): n is string => !!n);
    if (names.length) lines.push(t('Complete first: {names}', { names: names.join(', ') }));
    if (!lines.length) lines.push(t('This unit is locked.'));
  } else if (module.unlock_at && !isPast(module.unlock_at)) {
    lines.push(t('Locked until {date}', { date: formatDue(module.unlock_at) }));
  }
  if (module.require_sequential_progress && module.state !== 'completed') lines.push(t('Complete the items in order.'));
  if (!lines.length) return null;
  const locked = module.state === 'locked';
  return (
    <div
      className={`mb-2 flex items-start gap-2 rounded-md px-3 py-2 text-xs ${className} ${locked ? 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200' : 'bg-fill text-muted'}`}
    >
      {locked && <UiIcon name="lock" className="mt-px h-3.5 w-3.5 shrink-0" />}
      <span className="min-w-0">
        {lines.map((l) => (
          <span key={l} className="block">
            {l}
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * Marks a "must view" item viewed in Canvas when it is opened from Courseline (Canvas counts it itself only when its own
 * module link is followed), then reloads the modules so the check shows. Token only; a failure is ignored.
 */
export function useMarkViewed(courseId: number, item: ModuleItem | undefined) {
  const api = useApi();
  const { source } = useAuth();
  const refresh = useRefreshModules(courseId);
  return () => {
    const req = item?.completion_requirement;
    if (!item || source !== 'token' || req?.type !== 'must_view' || req.completed || item.content_details?.locked_for_user) return;
    api.markModuleItemRead(courseId, item.module_id, item.id).then(refresh, () => {});
  };
}

/** At the end of a module row: what completes the item, with a check once done; "Mark as done" is a toggle. */
export function ItemRequirement({ item, courseId }: { item: ModuleItem; courseId: number }) {
  const req = item.completion_requirement;
  const label = requirementLabel(req);
  if (!req || !label) return null;
  if (req.type === 'must_mark_done') return <MarkDone item={item} courseId={courseId} />;
  return (
    <span className={`${chipClass} shrink-0 gap-1 ${req.completed ? doneClass : ''}`} title={req.completed ? t('Requirement met') : t('To do')}>
      {req.completed && <UiIcon name="check" className="h-3 w-3" />}
      {label}
      <span className="sr-only">{req.completed ? ` (${t('Requirement met')})` : ` (${t('To do')})`}</span>
    </span>
  );
}

function MarkDone({ item, courseId }: { item: ModuleItem; courseId: number }) {
  const api = useApi();
  const { source } = useAuth();
  const refresh = useRefreshModules(courseId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const done = !!item.completion_requirement?.completed;
  const locked = !!item.content_details?.locked_for_user;
  if (source !== 'token' || locked)
    return (
      <span className={`${chipClass} shrink-0 gap-1 ${done ? doneClass : ''}`}>
        {done && <UiIcon name="check" className="h-3 w-3" />}
        {done ? t('Marked done') : t('Mark as done')}
      </span>
    );
  const toggle = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await api.setModuleItemDone(courseId, item.module_id, item.id, !done);
      refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="relative inline-flex shrink-0 items-center gap-1.5">
      {failed && <span className="text-[11px] text-red-600 dark:text-red-400">{t('Canvas did not save that.')}</span>}
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={done}
        title={done ? t('Mark as not done') : undefined}
        className={`${tapAreaClass} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
          done ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-fill text-label hover:bg-fill-strong'
        }`}
      >
        <UiIcon name="check" className="h-3 w-3" />
        {done ? t('Marked done') : t('Mark as done')}
      </button>
    </span>
  );
}

/** A module item's page in Courseline, when it has one. `?module_item_id` keeps Previous / Next on the module it came from. */
export function moduleItemRoute(item: ModuleItem, courseId: number): string | null {
  const q = `?module_item_id=${item.id}`;
  if (item.type === 'Assignment' && item.content_id) return `/courses/${courseId}/assignments/${item.content_id}${q}`;
  if (item.type === 'Discussion' && item.content_id) return `/courses/${courseId}/discussions/${item.content_id}${q}`;
  if (item.type === 'Quiz' && item.content_id) return `/courses/${courseId}/quizzes/${item.content_id}`;
  if (item.type === 'Page' && item.page_url) return `/courses/${courseId}?page=${encodeURIComponent(item.page_url)}`;
  return null;
}

/**
 * Previous / Next under an assignment or a discussion that sits in a module. Reached from a module row, the row's own
 * item (`?module_item_id`) decides which module; otherwise the first module Canvas finds it in. Nothing when it is in
 * no module, or without a token.
 */
export function ModuleItemNav({ courseId, assetType, assetId }: { courseId: number; assetType: 'Assignment' | 'Discussion' | 'Page' | 'Quiz'; assetId: number | string }) {
  const { pathname } = useLocation();
  const fromRow = useSearchParams()[0].get('module_item_id');
  // Announcements and community posts are never module items.
  const skip = pathname.startsWith('/communities/') || pathname.includes('/announcements/');
  const seq = useModuleItemSequence(courseId, fromRow ? 'ModuleItem' : assetType, skip ? null : (fromRow ?? assetId));
  const entry = seq.data?.items?.[0];
  if (skip || !entry || (!entry.prev && !entry.next)) return null;
  return (
    <nav aria-label={t('Unit navigation')} className="mt-6 flex flex-wrap items-stretch justify-between gap-2 border-t border-separator pt-4 text-sm">
      {entry.prev ? <NavItem item={entry.prev} courseId={courseId} dir="prev" /> : <span />}
      {entry.next ? <NavItem item={entry.next} courseId={courseId} dir="next" /> : <span />}
    </nav>
  );
}

function NavItem({ item, courseId, dir }: { item: ModuleItem; courseId: number; dir: 'prev' | 'next' }) {
  const { baseUrl } = useAuth();
  const { openFile } = useFileViewer();
  const tab = useCanvasTab();
  const markViewed = useMarkViewed(courseId, item);
  const route = moduleItemRoute(item, courseId);
  const cls = `flex min-w-0 max-w-[48%] items-center gap-1.5 rounded-md px-2 py-1 hover:bg-fill ${dir === 'next' ? 'ml-auto text-right' : ''}`;
  const inner = (newTab: boolean) => (
    <>
      {dir === 'prev' && <UiIcon name="chevronLeft" className="h-4 w-4 shrink-0 text-muted" />}
      <span className="min-w-0">
        <span className="block text-[11px] text-muted">{dir === 'prev' ? t('Previous') : t('Next')}</span>
        <span className="block truncate font-medium">
          {item.title}
          {newTab && <UiIcon name="newWindow" className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-faint" />}
        </span>
      </span>
      {dir === 'next' && <UiIcon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />}
    </>
  );
  if (route)
    return (
      <Link to={route} onClick={markViewed} className={cls}>
        {inner(false)}
      </Link>
    );
  if (item.type === 'File' && item.content_id && baseUrl)
    return (
      <button
        type="button"
        onClick={() => {
          openFile(`${baseUrl}/courses/${courseId}/files/${item.content_id}?module_item_id=${item.id}`, item.title);
          markViewed();
        }}
        className={cls}
      >
        {inner(false)}
      </button>
    );
  if (item.type === 'ExternalUrl' && item.external_url)
    return (
      <a href={item.external_url} target="_blank" rel="noreferrer" onClick={markViewed} className={cls}>
        {inner(true)}
      </a>
    );
  if (!item.html_url) return null;
  // Quizzes without a page here, external tools and anything else: Canvas, in a new tab (lib/canvasTab.ts).
  return (
    <span className={`${cls} p-0 hover:bg-transparent`}>
      <button type="button" onClick={() => tab.open(item.html_url!, { clear: true })} title={t('Opens in a new tab')} className={cls}>
        {inner(true)}
      </button>
      {tab.blocked && <TabBlocked />}
    </span>
  );
}

/** A locked item's reason, as plain text (Canvas sends it as HTML). */
export function lockText(item: ModuleItem): string | undefined {
  const html = item.content_details?.lock_explanation;
  return html ? htmlText(html).trim() || undefined : undefined;
}
