import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import type { ModuleItem } from '../api/types';
import { ToolCard } from '../components/ToolCard';
import { BackLink, Card, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useFileViewer } from '../context/FileViewerContext';
import { usePhone } from '../hooks/usePhone';
import { useModuleItemSequence, useModules } from '../hooks/useCanvasData';
import { PAGES_TAB_STATE } from '../lib/html';
import { t } from '../i18n';

// /courses/:courseId/modules/items/:itemId, where a Canvas link to one unit item lands (lib/html.ts canvasLinkRoute).
// The item is looked up in the course's units (usually cached already), else asked of Canvas by its id
// (module_item_sequence), and opens where Courseline shows it: an assignment, quiz or discussion on its page, a page
// in the Pages tab, a file in the viewer. A link or a tool cannot be opened for the student without a click, so it is a
// card; anything else, or an item that cannot be found, lands on the Pages tab.

export type ItemTarget = { to: string; state?: object } | { file: string; name: string } | { external: string; name: string; tool: boolean };

/** Where one unit item opens in Courseline. */
export function moduleItemTarget(courseId: number, item: ModuleItem | null | undefined, baseUrl: string | null): ItemTarget {
  const base = `/courses/${courseId}`;
  const pages = { to: base, state: PAGES_TAB_STATE };
  if (!item) return pages;
  const id = item.content_id;
  switch (item.type) {
    case 'Assignment':
      return id != null ? { to: `${base}/assignments/${id}` } : pages;
    case 'Quiz':
      return id != null ? { to: `${base}/quizzes/${id}` } : pages;
    case 'Discussion':
      return id != null ? { to: `${base}/discussion_topics/${id}` } : pages;
    case 'Page':
      return item.page_url ? { to: `${base}?page=${encodeURIComponent(item.page_url)}`, state: PAGES_TAB_STATE } : pages;
    case 'File':
      return id != null ? { file: `${baseUrl ?? ''}${base}/files/${id}`, name: item.title } : pages;
    case 'ExternalUrl':
      return item.external_url ? { external: item.external_url, name: item.title, tool: false } : pages;
    case 'ExternalTool':
      return item.html_url ? { external: item.html_url, name: item.title, tool: true } : pages;
    default:
      return pages;
  }
}

export function ModuleItemRedirect() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const itemId = Number(params.itemId);
  const { baseUrl, source } = useAuth();
  // On a phone the file is a screen of its own over the Pages tab (context/FileViewerContext.tsx): one step, with it.
  const asPage = usePhone() && source === 'token';
  const { openFile } = useFileViewer();
  const modules = useModules(courseId);
  const fromUnits = modules.data?.flatMap((m) => m.items ?? []).find((i) => Number(i.id) === itemId);
  // Not in the units list (not loaded, refused, or the item is in a unit the list leaves out): ask for it by id.
  const ask = modules.error !== undefined || (modules.data !== undefined && !fromUnits);
  const sequence = useModuleItemSequence(courseId, 'ModuleItem', ask ? itemId : null);
  const item = fromUnits ?? (ask ? sequence.data?.items.find((s) => s.current && Number(s.current.id) === itemId)?.current : undefined);
  const settled = fromUnits !== undefined || (ask && (sequence.data !== undefined || sequence.error !== undefined));
  const target = settled ? moduleItemTarget(courseId, item, baseUrl) : null;
  const fileUrl = target && 'file' in target ? target.file : null;
  const fileName = target && 'file' in target ? target.name : '';

  useEffect(() => {
    if (fileUrl && !asPage) openFile(fileUrl, fileName);
  }, [fileUrl, fileName, openFile, asPage]);

  if (!target) return <Spinner />;
  if ('to' in target) return <Navigate to={target.to} state={target.state} replace />;
  if ('file' in target) return <Navigate to={`/courses/${courseId}`} state={asPage ? { ...PAGES_TAB_STATE, file: { url: target.file, name: target.name } } : PAGES_TAB_STATE} replace />;
  return (
    <>
      <BackLink to={`/courses/${courseId}`}>{t('Pages')}</BackLink>
      <Card title={target.name}>
        <ToolCard url={target.external} name={target.name} icon={target.tool ? 'externalTool' : 'link'} detail={t('Opens in a new tab.')} />
      </Card>
    </>
  );
}
