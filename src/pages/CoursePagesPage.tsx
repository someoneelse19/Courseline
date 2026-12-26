import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import type { CourseFile, Module, Page } from '../api/types';
import { HtmlContent } from '../components/HtmlContent';
import { AddButton } from '../components/AddButton';
import { NewPageForm } from '../components/NewPage';
import { PageTools } from '../components/PageTools';
import { CutNote } from '../components/CutNote';
import { LinkedAssignments } from '../components/LinkedAssignments';
import { CanvasApiError } from '../api/client';
import { SectionOrder } from '../components/SectionOrder';
import { BackRow, buttonClass, Card, EmptyState, ErrorMessage, iconButtonClass, linkClass, MoveButtons, Spinner, Count, EmptyCard, itemTitleClass } from '../components/ui';
import { Disclosure, UiIcon } from '../components/icons';
import { useApi, useAuth } from '../context/AuthContext';
import { useQueryStore } from '../context/DataContext';
import { useCourseFiles, useMasteryPaths, useModules, usePages } from '../hooks/useCanvasData';
import { usePhone } from '../hooks/usePhone';
import { canEditPage } from '../lib/pageEditing';
import { mayHavePaths } from '../lib/masteryPaths';
import { moveItem, useDragReorder, type ReorderHandlers, type RowState } from '../hooks/useDragReorder';
import { UnitItems } from './CourseFilesPage';
import { ModuleBadge, ModuleNote } from '../components/ModuleProgress';
import { t, tc } from '../i18n';
import { OpenInCanvas } from '../components/OpenInCanvas';

// The "Pages" tab: a course's content however the teacher built it. Units (modules) and
// wiki pages are shown side by side as collapsible, reorderable sections, so a course
// built from pages and one built from modules look the same here.
// Order + collapsed state are per-course UI preferences, kept in localStorage.
// A link from one page to another expands the linked page and scrolls to it; ?page=<slug> does the same on arrival
// (a page link clicked anywhere else in Courseline lands here that way).

type Section = { key: string; title: string; html_url?: string } & ({ kind: 'page'; page: Page } | { kind: 'module'; module: Module });

interface Prefs {
  order: string[]; // section keys, in the user's order
  collapsed: string[];
}

const storageKey = (courseId: number) => `courseline.pages.${courseId}`;

function loadPrefs(courseId: number): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(courseId)) ?? '{}');
    return {
      order: Array.isArray(raw.order) ? raw.order : [],
      collapsed: Array.isArray(raw.collapsed) ? raw.collapsed : [],
    };
  } catch {
    return { order: [], collapsed: [] };
  }
}

export function CoursePagesPage() {
  const courseId = Number(useParams().courseId);
  const pages = usePages(courseId);
  const modules = useModules(courseId);
  const files = useCourseFiles(courseId);
  const { baseUrl, source } = useAuth();
  const token = source === 'token';
  const [prefs, setPrefs] = useState(() => loadPrefs(courseId));

  // Units first (course structure), then pages; the user's saved order wins over both.
  const sections = useMemo<Section[]>(() => {
    // Every unit, empty ones too: a locked unit can come with no items, and its lock note says when it opens.
    const units: Section[] = (modules.data ?? []).map((m) => ({ key: `module:${m.id}`, title: m.name, kind: 'module', module: m }));
    const pgs: Section[] = (pages.data ?? []).map((p) => ({
      key: p.url ?? String(p.page_id),
      title: p.title ?? p.url ?? t('Untitled page'),
      html_url: p.html_url,
      kind: 'page',
      page: p,
    }));
    const rank = new Map(prefs.order.map((k, i) => [k, i]));
    return [...units, ...pgs]
      .map((s, i) => ({ s, i }))
      .sort((a, b) => (rank.get(a.s.key) ?? Infinity) - (rank.get(b.s.key) ?? Infinity) || a.i - b.i)
      .map((x) => x.s);
  }, [modules.data, pages.data, prefs.order]);

  const fileById = useMemo(() => new Map((files.data ?? []).map((f) => [f.id, f])), [files.data]);

  const save = useCallback(
    (next: Prefs) => {
      setPrefs(next);
      try {
        localStorage.setItem(storageKey(courseId), JSON.stringify(next));
      } catch {
        // private mode / storage full: the change still applies for this session
      }
    },
    [courseId],
  );

  // Up/down buttons, drag and Alt+arrow keys all end here: the new order of the sections is saved.
  const move = (from: number, to: number) => save({ ...prefs, order: moveItem(sections.map((s) => s.key), from, to) });
  const drag = useDragReorder(sections.length, move);

  // Following a link to a page: expand it (it stays expanded, as if the student had opened it), then scroll to it and
  // mark it for a moment once it has drawn.
  const cards = useRef(new Map<string, HTMLDivElement>());
  const [focus, setFocus] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const keyOfPage = useCallback(
    (slug: string) => {
      const want = slug.toLowerCase();
      return sections.find((s) => s.kind === 'page' && (s.page.url?.toLowerCase() === want || String(s.page.page_id) === slug))?.key ?? null;
    },
    [sections],
  );
  // On a phone a link to a page opens it as a screen of its own (?open=), so Back returns to the link. It stays one when
  // the phone is turned: a page may be being edited in it.
  const phone = usePhone();
  const [ordering, setOrdering] = useState(false); // on a phone: only the names, to drag into another order
  const [writing, setWriting] = useState(false); // a new page; its form stays when the phone is turned
  // The button that starts it is under the cards, and Done takes its place: the list is shown from its top, and the
  // focus goes from one to the other.
  const top = useRef<HTMLDivElement>(null);
  const doneBar = useRef<HTMLDivElement>(null);
  const orderButton = useRef<HTMLButtonElement>(null);
  const order = (on: boolean) => {
    flushSync(() => setOrdering(on));
    if (on) top.current?.closest('main')?.scrollTo?.(0, 0);
    orderButton.current?.focus({ preventScroll: true });
  };
  const [params, setParams] = useSearchParams();
  const openKey = params.get('open');
  const showPage = useCallback(
    (key: string, replace = false) => {
      setMissing(null);
      if (phone) return setParams({ open: key }, { replace });
      if (prefs.collapsed.includes(key)) save({ ...prefs, collapsed: prefs.collapsed.filter((k) => k !== key) });
      setFocus(key);
    },
    [prefs, save, phone, setParams],
  );
  // A link may still use a page's old address (the teacher renamed it; Canvas follows the old one): Canvas says which
  // page it is now, and that is the one shown. Not one listed here: a note says so, with a link to it in Canvas.
  const api = useApi();
  const store = useQueryStore();
  const openSlug = useCallback(
    async (slug: string, replace = false) => {
      const key = keyOfPage(slug);
      if (key) return showPage(key, replace);
      try {
        const page = await store.ensure(`page:${courseId}:${slug}`, () => api.getPage(courseId, encodeURIComponent(slug)));
        const now = (page.url && keyOfPage(page.url)) || (page.page_id != null ? keyOfPage(String(page.page_id)) : null);
        if (now) return showPage(now, replace);
      } catch {
        // gone, or hidden from students: the note below
      }
      setMissing(slug);
      if (phone && replace) setParams({}, { replace });
    },
    [keyOfPage, showPage, store, api, courseId, phone, setParams],
  );
  // A page just written here is shown once the list has it.
  const [created, setCreated] = useState<string | null>(null);
  useEffect(() => {
    const key = created && keyOfPage(created);
    if (!key) return;
    setCreated(null);
    showPage(key);
  }, [created, keyOfPage, showPage]);
  const onPageLink = (linkCourse: number, slug: string) => {
    if (linkCourse !== courseId) return false; // another course: its own Pages tab opens it (?page=)
    void openSlug(slug);
    return true;
  };
  useEffect(() => {
    if (!focus) return;
    cards.current.get(focus)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setFlash(focus);
    setFocus(null);
    const timer = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(timer);
  }, [focus]);

  const wanted = params.get('page');
  const ready = (pages.data !== undefined || pages.error !== undefined) && (modules.data !== undefined || modules.error !== undefined);
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted) handled.current = null; // the param is gone: the same page can be asked for again
    if (!wanted || !ready || handled.current === wanted) return;
    handled.current = wanted;
    void openSlug(wanted, true);
    if (phone) return; // showPage puts the page in the address instead
    setParams((p) => (p.delete('page'), p), { replace: true });
  }, [wanted, ready, openSlug, phone, setParams]);

  // Either source can legitimately be unavailable (hidden Pages tab, no modules); only fail if both are.
  if (pages.error && modules.error) return <ErrorMessage error={pages.error} onRetry={() => (pages.refetch(), modules.refetch())} />;
  if ((!pages.data && !pages.error) || (!modules.data && !modules.error)) return <Spinner />;
  // One of the two failing is shown, so a course with units does not just look as if it had no pages.
  // (A course that hides its Modules tab answers not found / forbidden: that is no error to show.)
  const modulesHidden = modules.error instanceof CanvasApiError && ['not_found', 'forbidden', 'unauthorized'].includes(modules.error.kind);
  const partError = pages.error ?? (modulesHidden ? undefined : modules.error);
  const partRetry = pages.error ? pages.refetch : modules.refetch;
  if (sections.length === 0) return partError ? <ErrorMessage error={partError} onRetry={partRetry} /> : <EmptyCard>{t('No pages or units found for this course.')}</EmptyCard>;

  // Canvas does not say whether students write pages here; that a page is theirs to edit says it.
  const writable = token && (pages.data ?? []).some((p) => canEditPage(p, 'course'));
  const toggle = (key: string) =>
    save({ ...prefs, collapsed: prefs.collapsed.includes(key) ? prefs.collapsed.filter((k) => k !== key) : [...prefs.collapsed, key] });

  const contentOf = (s: Section) =>
    s.kind === 'page' ? (
      <>
        {/* `key`: on a phone Back goes from one page to another here, and what is being edited belongs to one of them. */}
        {token && <PageTools key={s.key} where="course" id={courseId} page={s.page} />}
        {s.page.body ? (
          <>
            <HtmlContent html={s.page.body} onPageLink={onPageLink} />
            <LinkedAssignments html={s.page.body} />
          </>
        ) : (
          <EmptyState>{t('This page is empty.')}</EmptyState>
        )}
      </>
    ) : (
      <>
        <ModuleNote module={s.module} modules={modules.data ?? []} />
        {(s.module.items ?? []).length > 0 ? (
          <UnitWithPaths module={s.module} courseId={courseId} fileById={fileById} />
        ) : (
          <EmptyState>{t('No items in this unit yet.')}</EmptyState>
        )}
      </>
    );

  const open = openKey && sections.find((s) => s.key === openKey);
  if (open)
    return (
      <>
        <BackRow to={`/courses/${courseId}`} label={t('Pages')}>
          <div className="mb-3 flex items-start gap-2 md:mt-1">
            <h2 className={`flex-1 ${itemTitleClass}`}>{open.title}</h2>
            {open.kind === 'module' && <ModuleBadge module={open.module} />}
            {open.html_url && (
              <OpenInCanvas href={open.html_url} button />
            )}
          </div>
        </BackRow>
        <Card>{contentOf(open)}</Card>
      </>
    );

  return (
    <>
      {missing && (
        <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-fill px-3 py-2 text-xs text-muted">
          <span className="min-w-0 flex-1">{t('The linked page is not in this course’s Pages list.')}</span>
          <OpenInCanvas href={`${baseUrl ?? ''}/courses/${courseId}/pages/${encodeURIComponent(missing)}`} inText />
          <button onClick={() => setMissing(null)} className={linkClass}>
            {t('Dismiss')}
          </button>
        </div>
      )}
      {partError && (
        <div className="mb-4">
          <ErrorMessage error={partError} onRetry={partRetry} />
        </div>
      )}
      {!phone && writable && (
        <div className="mb-4 flex justify-end">
          <AddButton label={t('New page')} onClick={() => setWriting(true)} />
        </div>
      )}
      {phone && ordering ? (
        <div ref={top}>
          <SectionOrder sections={sections.map((s) => ({ key: s.key, title: s.title, icon: s.kind === 'module' ? 'folder' : 'fileText' }))} onMove={move} cover={doneBar} />
          {/* Always in sight, however long the list; the page's color hides the names that scroll under it, also in the page's padding below. */}
          <div ref={doneBar} className="sticky bottom-0 z-20 -mx-4 bg-page px-4 pt-3 after:absolute after:-z-10 after:inset-x-0 after:top-full after:h-[calc(1rem+var(--safe-bottom))] after:bg-page">
            <button ref={orderButton} type="button" onClick={() => order(false)} className={`w-full min-h-11 ${buttonClass('primary', 'lg')}`}>
              {tc('Done', 'button')}
            </button>
          </div>
        </div>
      ) : (
      <div ref={drag.listRef} className="space-y-4">
        {sections.map((s, i) => (
          <SectionCard
            key={s.key}
            cardRef={(el) => (el ? cards.current.set(s.key, el) : cards.current.delete(s.key))}
            highlight={flash === s.key}
            phone={phone}
            reorder={!phone && sections.length > 1 ? { handlers: drag.handlers(i), state: drag.rowState(i) } : undefined}
            title={s.title}
            htmlUrl={s.html_url}
            badge={s.kind === 'module' ? itemCount(s.module) : undefined}
            status={s.kind === 'module' ? <ModuleBadge module={s.module} /> : undefined}
            collapsed={prefs.collapsed.includes(s.key)}
            onToggle={() => toggle(s.key)}
            onUp={i > 0 ? () => move(i, i - 1) : undefined}
            onDown={i < sections.length - 1 ? () => move(i, i + 1) : undefined}
          >
            {contentOf(s)}
          </SectionCard>
        ))}
      </div>
      )}
      <CutNote list={pages.data} />
      {/* A phone's cards start right under the tabs: what changes the list comes after it. */}
      {phone && !ordering && (sections.length > 1 || writable) && (
        <div className="-mx-2.5 mt-4 flex flex-wrap justify-center">
          {sections.length > 1 && (
            <button ref={orderButton} type="button" onClick={() => order(true)} className={`min-h-11 ${buttonClass('ghost')}`}>
              <UiIcon name="grip" className="h-4 w-4" />
              {t('Change the order')}
            </button>
          )}
          {writable && (
            <button type="button" onClick={() => setWriting(true)} className={`min-h-11 ${buttonClass('ghost')}`}>
              <UiIcon name="plus" className="h-4 w-4" />
              {t('New page')}
            </button>
          )}
        </div>
      )}
      {writing && <NewPageForm where="course" id={courseId} onCreated={(p) => setCreated(p.url ?? null)} onClose={() => setWriting(false)} />}
    </>
  );
}

const itemCount = (m: Module) => (m.items ?? []).filter((it) => it.type !== 'SubHeader').length;

/** A unit's items with their mastery paths, asked for only while the unit is open (this mounts then) and has graded items. */
function UnitWithPaths({ module, courseId, fileById }: { module: Module; courseId: number; fileById: Map<number, CourseFile> }) {
  const items = module.items ?? [];
  const paths = useMasteryPaths(courseId, Number(module.id), mayHavePaths(items));
  return <UnitItems items={items} courseId={courseId} fileById={fileById} paths={paths.data} className="-mb-2.5" />;
}

function SectionCard({
  cardRef,
  highlight,
  phone,
  reorder,
  title,
  htmlUrl,
  badge,
  status,
  collapsed,
  onToggle,
  onUp,
  onDown,
  children,
}: {
  cardRef?: (el: HTMLDivElement | null) => void;
  /** Just scrolled to from a link: ringed for a moment. */
  highlight?: boolean;
  /** Its name on up to two lines with the progress under it, an icon to open it in Canvas, and nothing to move it by. */
  phone: boolean;
  /** Drag handle and drop line (absent for a single section). */
  reorder?: { handlers: ReorderHandlers; state: RowState };
  title: string;
  htmlUrl?: string;
  badge?: number;
  /** A unit's progress (ModuleBadge), beside its name. */
  status?: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  onUp?: () => void;
  onDown?: () => void;
  children: ReactNode;
}) {
  return (
    <div
      ref={cardRef}
      data-reorder-row=""
      className={`relative scroll-mt-4 rounded-xl transition-shadow duration-500 ${highlight ? 'ring-2 ring-accent-500' : 'ring-0'} ${reorder?.state.dragging ? 'opacity-50' : ''}`}
    >
    {reorder?.state.dropBefore && <DropLine className="-top-2" />}
    {reorder?.state.dropAfter && <DropLine className="-bottom-2" />}
    <Card>
      <div className="flex items-center gap-2">
        {reorder && (
          <button
            type="button"
            {...reorder.handlers}
            aria-label={t('Drag {name} to reorder', { name: title })}
            title={t('Drag to reorder, or Alt+Arrow keys')}
            className={`${iconButtonClass('sm')} cursor-grab touch-none select-none active:cursor-grabbing`}
          >
            <UiIcon name="grip" className="h-4 w-4" />
          </button>
        )}
        <button onClick={onToggle} aria-expanded={!collapsed} className={`flex min-w-0 flex-1 items-center gap-2 text-left ${phone ? '-my-2 py-2' : ''}`}>
          <Disclosure open={!collapsed} />
          {phone ? (
            <span className="min-w-0 flex-1">
              <h2 className="line-clamp-2 text-base font-semibold">
                {title}
                {badge !== undefined && <Count n={badge} />}
              </h2>
              {status}
            </span>
          ) : (
            <h2 className="flex min-w-0 text-base font-semibold">
              <span className="truncate">{title}</span>
              {badge !== undefined && <Count n={badge} />}
            </h2>
          )}
                    {!phone && status}
        </button>
        {htmlUrl && (
          <OpenInCanvas href={htmlUrl} iconOnPhone />
        )}
        {!phone && <MoveButtons name={title} onUp={onUp} onDown={onDown} size="sm" />}
      </div>
      {!collapsed && <div className="mt-3 border-t border-separator pt-3">{children}</div>}
    </Card>
    </div>
  );
}

/** The line that shows where a dragged section will land. */
function DropLine({ className }: { className: string }) {
  return <div aria-hidden className={`pointer-events-none absolute inset-x-0 z-10 h-0.5 rounded-full bg-accent-500 ${className}`} />;
}
