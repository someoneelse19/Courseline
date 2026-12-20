// Modules, pages and files: units and their items, module progress and sequence, wiki pages, course files and
// the student's own folders.

import { CanvasApiError, type CanvasClient } from '../client';
import { isCut, withMore } from '../cutList';
import type { CourseFile, FileQuota, Folder, MasteryPaths, Module, ModuleItem, ModuleItemSequence, Page, PageRevision } from '../types';

export function modulesApi(client: CanvasClient) {
  const api = {
    /**
     * Course units (modules) with their items, in the instructor's order.
     * When ?include=items is passed, Canvas pre-populates the items array on each module.
     * content_details adds lock state and file size to each item.
     * QUIRK: Canvas drops `items` for modules with >50 items; this function fetches those separately.
     */
    getModules: async (courseId: number): Promise<Module[]> => {
      const modules = await client.getAll<Module>(`/courses/${courseId}/modules`, {
        include: ['items', 'content_details'],
      });
      // QUIRK: Canvas drops `items` for modules with >50 items; fetch those one by one.
      return Promise.all(
        modules.map(async (m) =>
          m.items || !m.items_count
            ? m
            : {
                ...m,
                items: await client.getAll<ModuleItem>(`/courses/${courseId}/modules/${m.id}/items`, {
                  include: ['content_details'],
                }),
              },
        ),
      );
    },

    /**
     * Items within a single module. Useful for refetching just one module's items.
     * Item types can be: "Assignment", "Page", "Discussion", "Quiz", "ExternalTool",
     * "ExternalUrl", "File", "SubHeader", etc. Some items have no content_id
     * (e.g., SubHeader section headers).
     */
    getModuleItems: (courseId: number, moduleId: number) =>
      client.getAll<ModuleItem>(`/courses/${courseId}/modules/${moduleId}/items`, {
        include: ['content_details'],
      }),

    /**
     * Wiki pages in a course, with bodies.
     * include[]=body puts every body in the list itself; pages that still come without one (block-editor
     * pages, or a Canvas that ignores the include) are fetched one by one.
     * QUIRK: many schools hide the Pages tab, which makes the /pages index 404
     * ("that page has been disabled for this course") even though individual pages
     * (/pages/:slug) still load. In that case we discover slugs ourselves: Page items
     * in modules (item.page_url) plus pages linked from the course front page.
     * `loadModules` lets the caller share a modules list it loads anyway.
     */
    getPages: async (courseId: number, loadModules: () => Promise<Module[]> = () => api.getModules(courseId)): Promise<Page[]> => {
      const orNull = async <T,>(p: Promise<T>): Promise<T | null> => {
        try {
          return await p;
        } catch (e) {
          if (e instanceof CanvasApiError && ['not_found', 'forbidden', 'unauthorized'].includes(e.kind)) return null;
          throw e;
        }
      };

      let list: Page[] | null = null;
      try {
        list = await client.getAll<Page>(`/courses/${courseId}/pages`, { sort: 'title', include: ['body'] });
      } catch (err) {
        if (!(err instanceof CanvasApiError) || !['not_found', 'forbidden'].includes(err.kind)) throw err;
      }
      if (list) {
        // One page Canvas refuses on its own (locked, or deleted since the list was made) is left out, not the list.
        const pages = await Promise.all(list.map((p) => (p.body !== undefined ? p : orNull(client.get<Page>(`/courses/${courseId}/pages/${p.url}`)))));
        return withMore(pages.filter((p): p is Page => p !== null), isCut(list));
      }

      const [modules, front] = await Promise.all([orNull(loadModules()), orNull(client.get<Page>(`/courses/${courseId}/front_page`))]);
      const slugs = new Set<string>();
      for (const m of modules ?? []) for (const i of m.items ?? []) if (i.type === 'Page' && i.page_url) slugs.add(i.page_url);
      if (front?.url) slugs.add(front.url);
      for (const m of (front?.body ?? '').matchAll(/\/courses\/\d+\/pages\/([^"'?#\s<>/]+)/g)) slugs.add(decodeURIComponent(m[1]));

      const pages = await Promise.all(
        [...slugs].map(async (slug) => {
          if (slug === front?.url) return front; // already have it, body and all
          const page = await orNull(client.get<Page>(`/courses/${courseId}/pages/${slug}`));
          return page ? { ...page, url: page.url ?? slug } : null;
        }),
      );
      // Different slugs (old/renamed, case, encoding) can resolve to the same page; keep one per page.
      const seen = new Set<string>();
      return (pages.filter((p) => p !== null) as Page[]).filter((p) => {
        const id = String(p.page_id ?? p.url);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    },

    /**
     * Fetch a single wiki page's content (HTML body with embedded files/links).
     * Pages are module items of type 'Page'; this fetches the full HTML so you can
     * extract embedded files, links, etc. The url parameter is the page slug (not the full path).
     */
    getPage: (courseId: number, url: string) =>
      client.get<Page>(`/courses/${courseId}/pages/${url}`),

    // ── Editing a page where the teacher lets students (`context`: `courses/<id>` or `groups/<id>`; `slug` unencoded) ──

    /** A new page. Canvas publishes a student's at once, and refuses one where students do not write pages. */
    createPage: (context: string, title: string, body: string) => client.send<Page>('POST', `/${context}/pages`, { wiki_page: { title, body } }),
    /** Save a page's new text. Students may change only the body (Canvas keeps the title as it is). */
    updatePage: (context: string, slug: string, body: string) =>
      client.send<Page>('PUT', `/${context}/pages/${encodeURIComponent(slug)}`, { wiki_page: { body } }),
    /** Deletes a page. In a group every member may; in a course only its teachers. */
    deletePage: (context: string, slug: string) => client.send<Page>('DELETE', `/${context}/pages/${encodeURIComponent(slug)}`),
    /** A page's saved versions, newest first (Canvas shows them only to people who may edit the page). */
    getPageRevisions: (context: string, slug: string) => client.getAll<PageRevision>(`/${context}/pages/${encodeURIComponent(slug)}/revisions`),
    /** One saved version, with its body. */
    getPageRevision: (context: string, slug: string, revisionId: number) =>
      client.get<PageRevision>(`/${context}/pages/${encodeURIComponent(slug)}/revisions/${revisionId}`),
    /** Make an earlier version the current one (Canvas saves it as a new version). */
    revertPage: (context: string, slug: string, revisionId: number) =>
      client.send<PageRevision>('POST', `/${context}/pages/${encodeURIComponent(slug)}/revisions/${revisionId}`),

    /** One file's metadata, including `url`: a pre-signed download link that works without a session. */
    getFile: (fileId: number | string) => client.get<CourseFile>(`/files/${fileId}`),

    /** Marks a module item as viewed (satisfies "must view" requirements). Only matters for items that have one. */
    markModuleItemRead: (courseId: number, moduleId: number, itemId: number) =>
      client.send<unknown>('POST', `/courses/${courseId}/modules/${moduleId}/items/${itemId}/mark_read`),

    /**
     * The mastery paths of one unit's items, by item id (only items that have them). The units list cannot carry them:
     * Canvas adds `mastery_paths` only to a unit's own items list.
     */
    getMasteryPaths: async (courseId: number, moduleId: number): Promise<Record<number, MasteryPaths>> => {
      const items = await client.getAll<ModuleItem>(`/courses/${courseId}/modules/${moduleId}/items`, { include: ['mastery_paths'] });
      const out: Record<number, MasteryPaths> = {};
      for (const item of items) if (item.mastery_paths) out[Number(item.id)] = item.mastery_paths;
      return out;
    },

    /** Choose one set of a mastery path: Canvas then releases its assignments to the student. */
    selectMasteryPath: (courseId: number, moduleId: number, itemId: number, setId: number) =>
      client.send<unknown>('POST', `/courses/${courseId}/modules/${moduleId}/items/${itemId}/select_mastery_path`, { assignment_set_id: setId }),

    /** Bytes of a file from its signed URL (see client.getBlob). */
    downloadFile: (url: string) => client.getBlob(url),

    /**
     * Every file in the course's Files area, or null if the course hides it.
     * QUIRK: many courses disable the Files tab, which makes this 401/403 even though
     * the same files are reachable through modules — so callers must treat null as
     * "use module item links instead", not as an error.
     */
    getCourseFiles: async (courseId: number): Promise<CourseFile[] | null> => {
      try {
        return await client.getAll<CourseFile>(`/courses/${courseId}/files`, { sort: 'updated_at', order: 'desc' });
      } catch (err) {
        if (err instanceof CanvasApiError && ['forbidden', 'unauthorized', 'not_found'].includes(err.kind)) return null;
        throw err;
      }
    },

    // ── modules-links: module progress and the item sequence ──

    /** Marks a module item done (its requirement is "mark as done"), or undoes that. Canvas answers 204. */
    setModuleItemDone: (courseId: number, moduleId: number, itemId: number, done: boolean) =>
      client.send<void>(done ? 'PUT' : 'DELETE', `/courses/${courseId}/modules/${moduleId}/items/${itemId}/done`),

    /**
     * Where an assignment, discussion, page or quiz (or one module item, `ModuleItem` with its id) sits in the course's
     * modules, with the items before and after it. Not in any module: no items (Canvas answers an empty list, or 404).
     */
    getModuleItemSequence: async (courseId: number, assetType: 'Assignment' | 'Discussion' | 'Page' | 'Quiz' | 'ModuleItem', assetId: number | string): Promise<ModuleItemSequence> => {
      try {
        return await client.get<ModuleItemSequence>(`/courses/${courseId}/module_item_sequence`, { asset_type: assetType, asset_id: assetId });
      } catch (err) {
        if (err instanceof CanvasApiError && err.kind === 'not_found') return { items: [] };
        throw err;
      }
    },

    /** The root folder of the student's own files (`users/self`), a group's (`groups/<id>`) or a course's (`courses/<id>`). */
    getRootFolder: (context: string) => client.get<Folder>(`/${context}/folders/root`),
    getFolder: (folderId: number) => client.get<Folder>(`/folders/${folderId}`),
    getSubfolders: (folderId: number) => client.getAll<Folder>(`/folders/${folderId}/folders`),
    getFolderFiles: (folderId: number) => client.getAll<CourseFile>(`/folders/${folderId}/files`),

    // ── My files: changing the student's own files ──

    /** How much of the student's file space is used (bytes). */
    getFileQuota: () => client.get<FileQuota>('/users/self/files/quota'),
    /** Every folder of `context` at once (`users/self`), with full names: where a file can be moved. */
    getAllFolders: (context: string) => client.getAll<Folder>(`/${context}/folders`),
    /** Upload one file into a folder (all three steps); a name already there gets a number added. */
    uploadToFolder: (folderId: number, file: File) => client.uploadFile(`/folders/${folderId}/files`, file),
    /** Rename a file or move it to another folder; a name already there gets a number added. */
    updateFile: (fileId: number, change: { name?: string; parent_folder_id?: number }) =>
      client.send<CourseFile>('PUT', `/files/${fileId}`, { ...change, on_duplicate: 'rename' }),
    deleteFile: (fileId: number) => client.send<CourseFile>('DELETE', `/files/${fileId}`),
    createFolder: (parentFolderId: number, name: string) => client.send<Folder>('POST', `/folders/${parentFolderId}/folders`, { name }),
    updateFolder: (folderId: number, change: { name?: string; parent_folder_id?: number }) => client.send<Folder>('PUT', `/folders/${folderId}`, change),
    /** Delete a folder and everything in it (`force`: Canvas refuses a folder that is not empty otherwise). */
    deleteFolder: (folderId: number) => client.send<Folder>('DELETE', `/folders/${folderId}?force=true`),
  };
  return api;
}
