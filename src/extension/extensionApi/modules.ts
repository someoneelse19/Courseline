import type { Module, ModuleItem } from '../../api/types';
import { asArray, defined, isObj } from './objects';

// Canvas's model names (the `<Type>_<id>` class on each module item) -> the API's module item `type`.
const MODULE_ITEM_TYPES: Record<string, string> = {
  Attachment: 'File',
  WikiPage: 'Page',
  DiscussionTopic: 'Discussion',
  Assignment: 'Assignment',
  Quiz: 'Quiz',
  'Quizzes::Quiz': 'Quiz',
  ContextModuleSubHeader: 'SubHeader',
  ExternalUrl: 'ExternalUrl',
  ContextExternalTool: 'ExternalTool',
};

/**
 * Modules from a captured Modules page (kind `modulesPage`, read from the page's HTML by the extension), in the API's
 * shape. A wiki page item carries only the page id there; `slugs` (page id -> slug) fills in its `page_url`.
 */
export function modulesFromPage(body: unknown, courseId: number, slugs: ReadonlyMap<number, string> = new Map()): Module[] {
  if (!isObj(body)) return [];
  return asArray(body.modules).map((m) => {
    const moduleId = Number(m.id);
    const items = asArray(m.items).map((it) => {
      const type = MODULE_ITEM_TYPES[String(it.canvas_type)] ?? String(it.canvas_type ?? 'SubHeader');
      const contentId = it.content_id !== undefined && type !== 'SubHeader' && type !== 'ExternalUrl' ? Number(it.content_id) : undefined;
      return defined({
        id: Number(it.id),
        module_id: moduleId,
        position: Number(it.position) || 0,
        title: typeof it.title === 'string' ? it.title : '',
        indent: Number(it.indent) || 0,
        type,
        content_id: contentId,
        html_url: it.html_url,
        external_url: type === 'ExternalUrl' || type === 'ExternalTool' ? it.external_url : undefined,
        page_url: type === 'Page' && contentId !== undefined ? slugs.get(contentId) : undefined,
      }) as unknown as ModuleItem;
    });
    return { id: moduleId, name: typeof m.name === 'string' ? m.name : '', position: Number(m.position) || 0, items, items_count: items.length } as Module;
  }).filter((m) => Number.isInteger(m.id) && m.id > 0 && courseId > 0);
}
