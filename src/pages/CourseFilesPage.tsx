import { Fragment, useMemo, useRef, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CourseFolders } from '../components/CourseFolders';
import { EpubDownload } from '../components/EpubDownload';
import type { CourseFile, MasteryPaths, Module, ModuleItem } from '../api/types';
import { MasteryPathRow } from '../components/MasteryPath';
import { CanvasApiError } from '../api/client';
import { PullDown } from '../components/PullDown';
import { Select } from '../components/Select';
import { cardClass, ErrorMessage, Spinner, FoldTitle, Count, EmptyCard, rowLinkClass } from '../components/ui';
import { useApi, useAuth } from '../context/AuthContext';
import { CutNote } from '../components/CutNote';
import { SubmittedFiles, useShownSubmitted } from '../components/SubmittedFiles';
import { useCourseFiles, useModules, usePage } from '../hooks/useCanvasData';
import { useFileViewer } from '../context/FileViewerContext';
import { formatBytes, formatDay } from '../lib/format';
import { linkedFiles } from '../lib/html';
import { t } from '../i18n';
import { UiIcon, type UiIconName } from '../components/icons';
import { ToolCard } from '../components/ToolCard';
import { fileIcon } from '../components/Attachments';
import { isAttendanceTool } from '../lib/canvasTab';
import { ItemRequirement, lockText, ModuleBadge, ModuleNote, useMarkViewed } from '../components/ModuleProgress';
import { usePhone } from '../hooks/usePhone';
import { useKept } from '../context/TrailContext';
import { SearchField } from '../components/SearchField';

// The "Files" tab (grouped by unit). Header + tabs come from CourseLayout.
// "Units" are Canvas modules. Unit order and item order are the instructor's own
// (module.position / item.position), so we keep them rather than re-sorting.
// Files are matched to module items via item.content_id === file.id; files that
// live in the Files area but aren't in any unit go in a final "Not in a unit" group (a course without units: just its files).

/** By unit, files only (the default) or everything; or the Files area's own folders (`?view=folders`). */
type Mode = 'files' | 'all' | 'folders';
const MODES: Mode[] = ['files', 'all', 'folders'];

const icons: Record<string, UiIconName> = {
  File: 'file',
  Page: 'fileText',
  Assignment: 'assignment',
  Quiz: 'quiz',
  Discussion: 'discussion',
  ExternalUrl: 'link',
  ExternalTool: 'externalTool',
};

export function CourseFilesPage() {
  const courseId = Number(useParams().courseId);
  const modules = useModules(courseId);
  const files = useCourseFiles(courseId);
  // The view and the open folder live in the address, so a folder can be linked to and Back goes up again.
  const [params, setParams] = useSearchParams();
  const mode: Mode = MODES.find((m) => m === params.get('view')) ?? 'files';
  const rawFolder = Number(params.get('folder'));
  const folderId = mode === 'folders' && Number.isInteger(rawFolder) && rawFolder > 0 ? rawFolder : null;
  const phone = usePhone();
  const picker = useRef<HTMLDivElement>(null);
  // Once the view is changed, its dropdown stays (with the focus) while what the new view needs is still loading.
  const changed = useRef(false);
  const setMode = (m: Mode) => {
    changed.current = true;
    if (phone) picker.current?.closest('main')?.scrollTo?.(0, 0); // it is under the files there
    setParams(
      (p) => {
        if (m === 'files') p.delete('view');
        else p.set('view', m);
        p.delete('folder');
        return p;
      },
      { replace: true },
    );
  };
  const [query, setQuery] = useKept('search', '');

  const view = (
    <Select
      label={t('Files to show')}
      value={mode}
      onChange={setMode}
      options={[
        { value: 'files', label: t('Files only') },
        { value: 'all', label: t('Everything in each unit') },
        { value: 'folders', label: t('Folders') },
      ]}
    />
  );
  const controls = (
    <div className="flex flex-wrap items-center gap-2 md:mb-4">
      <PullDown className="min-w-0 flex-1 max-md:mb-4">
        <SearchField label={t('Search files')} value={query} onChange={setQuery} />
      </PullDown>
      {!phone && view}
    </div>
  );
  // On a phone the menu comes after the files, so the first of them starts right under the tabs.
  const viewUnder = phone && (
    <div ref={picker} className="mt-4">
      {view}
    </div>
  );
  // Extension mode: units the extension cannot see, or a Files list not synced yet, still leave the rest to show.
  const unitsHidden = modules.error instanceof CanvasApiError && modules.error.kind === 'hidden';
  const filesNotSynced = files.error instanceof CanvasApiError && files.error.kind === 'not_found';
  let notReady: ReactNode = null;
  if (modules.error && !unitsHidden) notReady = <ErrorMessage error={modules.error} onRetry={modules.refetch} />;
  else if (files.error && !filesNotSynced) notReady = <ErrorMessage error={files.error} onRetry={files.refetch} />;
  else if ((!modules.data && !unitsHidden) || (files.data === undefined && !filesNotSynced)) notReady = <Spinner />;
  // The folder view needs neither the units nor the file list.
  if (notReady && mode !== 'folders' && !(phone && changed.current)) return notReady;

  // One layout for every view: the dropdown under it is the same one after a change, so it keeps the focus.
  return (
    <>
      {controls}
      {mode === 'folders' ? (
        <CourseFolders courseId={courseId} folderId={folderId} query={query} />
      ) : (
        notReady ?? (
          <FilesByUnit
            courseId={courseId}
            mode={mode}
            query={query}
            modules={modules.data ?? []}
            files={filesNotSynced ? [] : files.data}
            unitsError={unitsHidden ? modules.error : undefined}
            notSynced={filesNotSynced}
          />
        )
      )}
      {viewUnder}
      <EpubDownload courseId={courseId} />
    </>
  );
}

/** The files, or everything, unit by unit, then the files in no unit. `files`: null when the course hides its Files area. */
function FilesByUnit({
  courseId,
  mode,
  query,
  modules: moduleList,
  files: fileList,
  unitsError,
  notSynced,
}: {
  courseId: number;
  mode: Mode;
  query: string;
  modules: Module[];
  files: CourseFile[] | null | undefined;
  /** Extension mode: why the units are not here. */
  unitsError?: Error | null;
  notSynced: boolean;
}) {
  const { baseUrl } = useAuth();
  const fileById = new Map((fileList ?? []).map((f) => [f.id, f]));
  const q = query.trim().toLowerCase();
  const wanted = (item: ModuleItem) => {
    if (mode === 'files' && item.type !== 'File' && item.type !== 'Page') return false;
    return !q || item.title.toLowerCase().includes(q);
  };

  const units = moduleList
    .map((m) => ({ module: m, items: (m.items ?? []).filter(wanted) }))
    // In files mode, headers alone don't justify showing a unit.
    .filter((u) => u.items.some((i) => i.type !== 'SubHeader'));

  const usedFileIds = new Set(moduleList.flatMap((m) => (m.items ?? []).filter((i) => i.type === 'File').map((i) => i.content_id)));
  const loose = (fileList ?? []).filter((f) => !usedFileIds.has(f.id) && (!q || f.display_name.toLowerCase().includes(q)));
  // The student's own files are above the rest: with some there, not known yet, or not loaded, the list is not called empty.
  const own = useShownSubmitted(courseId, query);
  const submitted = own.shown.length > 0 || !!own.failed;
  const empty = loose.length === 0 && !submitted && !own.pending;
  const hiddenUnits = moduleList.length - units.length;
  // A course without units is just its files, in either view: no heading over them.
  const noUnits = !unitsError && moduleList.length === 0;
  const looseRows = (
    <ul className="divide-y divide-separator px-4">
      {loose.map((f) => (
        <FileRow key={f.id} courseId={courseId} title={f.display_name} file={f} />
      ))}
    </ul>
  );

  return (
    <>
      {unitsError && <div className="mb-3"><ErrorMessage error={unitsError} /></div>}
      {notSynced && (
        <p className="mb-3 rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {t('The Files list has not been synced yet, so only files linked from units are shown. Open Files in Canvas, or press Sync now.')}
        </p>
      )}
      {fileList === null && !noUnits && (
        <p className="mb-3 rounded-md bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {t('This course hides its Files area, so only files linked from units are shown (without size/date details).')}
        </p>
      )}

      <div className="space-y-3">
        <SubmittedFiles courseId={courseId} query={query} />
        {units.map(({ module, items }) => (
          <Unit key={module.id} module={module} modules={moduleList} items={items} courseId={courseId} fileById={fileById} />
        ))}

        {noUnits && loose.length > 0 && <div className={cardClass}>{looseRows}</div>}
        {noUnits && loose.length === 0 && !notSynced && !q && fileList === null && <EmptyCard>{t('This course hides its Files area.')}</EmptyCard>}
        {noUnits && empty && !notSynced && (q || fileList !== null) && <EmptyCard>{q ? t('Nothing matches.') : t('No files in this course.')}</EmptyCard>}
        {!noUnits && mode === 'files' && loose.length > 0 && (
          <details open className={`group ${cardClass}`}>
            <FoldTitle className={foldTitle}>
              {t('Not in a unit')}
              <Count n={loose.length} />
            </FoldTitle>
            {looseRows}
          </details>
        )}
        {moduleList.length > 0 && units.length === 0 && empty && <EmptyCard>{t('Nothing matches.')}</EmptyCard>}
        <CutNote list={fileList} canvasUrl={baseUrl ? `${baseUrl}/courses/${courseId}/files` : null} />
      </div>

      {mode === 'files' && hiddenUnits > 0 && (units.length > 0 || loose.length > 0 || submitted) && !q && (
        <p className="mt-3 text-xs text-muted">
          {hiddenUnits === 1
            ? t('1 unit hidden because it contains no files. Switch to “{choice}” to see it.', { choice: t('Everything in each unit') })
            : t('{n} units hidden because they contain no files. Switch to “{choice}” to see them.', { n: hiddenUnits, choice: t('Everything in each unit') })}
        </p>
      )}
    </>
  );
}

/** A unit's (or the loose files') heading: the disclosure arrow, the name and the count. */
const foldTitle = 'px-4 py-3 font-semibold';

function Unit({ module, modules, items, courseId, fileById }: { module: Module; modules: Module[]; items: ModuleItem[]; courseId: number; fileById: Map<number, CourseFile> }) {
  const count = items.filter((i) => i.type !== 'SubHeader').length;
  return (
    <details open className={`group ${cardClass}`}>
      <FoldTitle className={foldTitle}>
        {module.name}
        <Count n={count} />
        <span className="ml-2">
          <ModuleBadge module={module} />
        </span>
      </FoldTitle>
      <ModuleNote module={module} modules={modules} className="mx-4" />
      <UnitItems items={items} courseId={courseId} fileById={fileById} className="px-4" />
    </details>
  );
}

/** The rows of one unit (module). Shared by Files-by-unit and the Pages tab (which passes the unit's mastery paths). */
export function UnitItems({
  items,
  courseId,
  fileById,
  paths,
  className = '',
}: {
  items: ModuleItem[];
  courseId: number;
  fileById: Map<number, CourseFile>;
  /** Mastery paths by item id: each shows under its item. */
  paths?: Record<number, MasteryPaths>;
  className?: string;
}) {
  return (
    <ul className={`divide-y divide-separator ${className}`}>
      {items.map((item) => {
        const path = paths?.[Number(item.id)];
        if (path)
          return (
            <Fragment key={item.id}>
              <UnitItem item={item} courseId={courseId} fileById={fileById} />
              <MasteryPathRow courseId={courseId} item={item} paths={path} />
            </Fragment>
          );
        return <UnitItem key={item.id} item={item} courseId={courseId} fileById={fileById} />;
      })}
    </ul>
  );
}

/** One row of a unit: a heading, a file, or any other item. */
function UnitItem({ item, courseId, fileById }: { item: ModuleItem; courseId: number; fileById: Map<number, CourseFile> }) {
  if (item.type === 'SubHeader')
    return (
      // The instructor's own heading inside a unit, often a whole sentence: in its own case, not forced to capitals.
      <li className="pb-1.5 pt-3 text-sm font-semibold text-muted">{item.title}</li>
    );
  if (item.type === 'File') return <FileRow courseId={courseId} title={item.title} file={fileById.get(item.content_id ?? -1)} item={item} />;
  return <ItemRow item={item} courseId={courseId} />;
}

function rowShell(icon: UiIconName | undefined, indent: number, body: ReactNode, meta?: string, iconClass = 'text-muted', aside?: ReactNode) {
  return (
    <li className="relative flex items-center gap-3 py-2.5 text-sm" style={{ paddingLeft: indent * 16 }}>
      <span className={iconClass}>{icon ? <UiIcon name={icon} /> : <span className="block h-4 w-4" />}</span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {body}
        {meta && <span className="block text-xs text-muted">{meta}</span>}
      </span>
      {aside}
    </li>
  );
}

// Links go to Canvas's own file page (/courses/:courseId/files/:fileId?module_item_id=:itemId), which
// the viewer resolves through the API. Built from the module item (content_id is the file id), so it
// works even when the course hides its Files area and we have no file metadata.
function FileRow({ courseId, title, file, item }: { courseId: number; title: string; file?: CourseFile; item?: ModuleItem }) {
  const { openFile } = useFileViewer();
  const { baseUrl } = useAuth();
  const api = useApi();
  const markViewed = useMarkViewed(courseId, item);
  const fileId = item ? item.content_id : file?.id;
  const href = fileId ? (baseUrl ? `${baseUrl}/courses/${courseId}/files/${fileId}${item ? `?module_item_id=${item.id}` : ''}` : undefined) : item?.html_url;
  const locked = file?.locked || item?.content_details?.locked_for_user;
  const size = file?.size ?? item?.content_details?.size;
  const meta = [formatBytes(size), formatDay(file?.updated_at)].filter(Boolean).join(' · ');
  // `title` is the unit's own label for the item (instructors rename items), which is what
  // Canvas shows in modules; for loose files the caller passes the file's display name.
  const name = title;
  // The same kind icon and color as the file's card in Messages or on an assignment (PDF red, Word blue…).
  const kind = fileIcon({ display_name: file?.display_name ?? name, 'content-type': file?.['content-type'] });
  const body =
    locked || !href ? (
      <span className="text-muted">
        {name} {locked && <UiIcon name="lock" className="inline h-3.5 w-3.5 align-[-2px]" />}
      </span>
    ) : (
      <button
        type="button"
        onClick={() => {
          openFile(href, name);
          // Canvas used to count a module-item click as "viewed" (for must-view requirements); keep that.
          if (item?.completion_requirement?.type === 'must_view') markViewed(); // and the check shows
          else if (item) api.markModuleItemRead(courseId, item.module_id, item.id).catch(() => {});
        }}
        className={`text-left font-medium hover:underline ${rowLinkClass}`}
      >
        {name}
      </button>
    );
  return rowShell(kind.name, item?.indent ?? 0, body, meta, kind.className, item && <ItemRequirement item={item} courseId={courseId} />);
}

function ItemRow({ item, courseId }: { item: ModuleItem; courseId: number }) {
  const indent = item.indent ?? 0;
  const icon = icons[item.type];
  const markViewed = useMarkViewed(courseId, item);
  const aside = <ItemRequirement item={item} courseId={courseId} />;
  const locked = item.content_details?.locked_for_user;
  const lock = locked && <UiIcon name="lock" className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-muted" />;
  const meta = locked ? lockText(item) : undefined;

  // Pages: fetch content and extract embedded files (slug comes from page_url, not html_url)
  if (item.type === 'Page' && item.page_url)
    return <PageItemRow key={item.id} item={item} courseId={courseId} pageUrl={item.page_url} indent={indent} aside={aside} onOpen={markViewed} />;

  // Assignments and discussions have an in-app page; everything else opens in Canvas. The module item's id keeps
  // Previous / Next on this unit there (ModuleItemNav).
  if ((item.type === 'Assignment' || item.type === 'Discussion') && item.content_id)
    return rowShell(icon, indent, (
      <>
        <Link to={`/courses/${courseId}/${item.type === 'Assignment' ? 'assignments' : 'discussions'}/${item.content_id}?module_item_id=${item.id}`} onClick={markViewed} className={`font-medium hover:underline ${rowLinkClass}`}>
          {item.title}
        </Link>
        {lock}
      </>
    ), meta, undefined, aside);
  // Quizzes and external tools open in a new tab, without Canvas's menus (lib/canvasTab.ts).
  if ((item.type === 'Quiz' || item.type === 'ExternalTool') && item.html_url)
    return (
      <li className="flex items-center gap-3 py-1.5" style={{ paddingLeft: indent * 16 }}>
        <div className="min-w-0 flex-1">
          <ToolCard url={item.html_url} name={item.title} icon={item.type === 'Quiz' ? 'quiz' : isAttendanceTool(item.title) ? 'attendance' : 'externalTool'} detail={meta} />
        </div>
        {aside}
      </li>
    );
  const href = item.external_url ?? item.html_url;
  return rowShell(
    icon,
    indent,
    href ? (
      <a href={href} target="_blank" rel="noreferrer" onClick={markViewed} className={`font-medium hover:underline ${rowLinkClass}`}>
        {item.title} <UiIcon name="newWindow" className="inline h-3.5 w-3.5 align-[-2px] text-faint" />
      </a>
    ) : (
      <span>{item.title}</span>
    ),
    meta,
    undefined,
    aside,
  );
}

function PageItemRow({ item, courseId, pageUrl, indent, aside, onOpen }: { item: ModuleItem; courseId: number; pageUrl: string; indent: number; aside: ReactNode; onOpen: () => void }) {
  const { openFile } = useFileViewer();
  const page = usePage(courseId, pageUrl);
  const body = page.data?.body ?? '';
  const files = useMemo(() => linkedFiles(body), [body]);

  return (
    <>
      {rowShell(
        icons.Page,
        indent,
        // The page's own section on the Pages tab (expanded and scrolled to), not Canvas.
        <Link to={`/courses/${courseId}?page=${encodeURIComponent(pageUrl)}`} onClick={onOpen} className={`font-medium hover:underline ${rowLinkClass}`}>
          {item.title}
        </Link>,
        item.content_details?.locked_for_user ? lockText(item) : undefined,
        undefined,
        aside,
      )}
      {files.map((file) => (
        <li key={file.id} className="relative flex items-center gap-3 py-2.5 text-sm" style={{ paddingLeft: (indent + 1) * 16 }}>
          <span className={fileIcon({ display_name: file.name }).className}><UiIcon name={fileIcon({ display_name: file.name }).name} /></span>
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <button type="button" onClick={() => openFile(file.url, file.name)} className={`text-left font-medium hover:underline ${rowLinkClass}`}>
              {file.name}
            </button>
          </span>
        </li>
      ))}
    </>
  );
}
