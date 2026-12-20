# How it fits together

## The one data path

Every piece of Canvas data follows the same route. Learn this and you can find anything.

```
 Page / component
      │  calls
      ▼
 hooks/useCanvasData/        one tiny hook per resource, a file per topic, e.g. useAssignmentGroups(courseId)
      │  calls
      ▼
 hooks/useQuery.ts           key + fetcher  →  { data, loading, error, refetch }
      │  asks
      ▼
 context/DataContext.tsx     keyed in-memory cache, 5-minute freshness, de-dupes in-flight requests,
      │                      re-renders only the components reading the key that changed
      │  calls the fetcher, which is
      ▼
 api/canvas/                 one function per Canvas endpoint, a file per topic (typed with api/types/)
      │  calls
      ▼
 api/client.ts               fetch wrapper: auth header, pagination, rate-limit/error mapping, proxy
      │
      ▼                      (optional) Vite dev proxy  →  Canvas  https://<school>/api/v1/...
```

In extension mode (the `extension-edition` branch only: the extension installed, no token saved) `AuthContext` builds the `api` object
with `src/extension/extensionApi/` (`createExtensionApi`) instead of `api/canvas/`. It has the same `CanvasApi` type
and answers from the snapshot that `src/extension/bridge.ts` loaded from the extension, so pages, hooks and the cache
stay the same. Calls that must reach Canvas (sending a message, loading the inbox, Sync now) are passed to the extension
through `bridge.ts`, and the extension opens Canvas pages in background tabs for them. See [Extension mode](subsystems/extension-mode.md). The API-token edition (`main`) has only the token path drawn above.

Rules that keep this working:

- **Nothing outside `src/api/` calls Canvas with `fetch`.** Pages call hooks. (The file viewer's `fetch(fileUrl)` calls, and `lib/officePictures.ts` reading a preview's pictures, read *local* `blob:` copies, not Canvas.) In extension mode the app sends no API requests to Canvas: `src/extension/bridge.ts` asks the extension by `window.postMessage`.
- **API failures are returned, not thrown**: `useQuery` gives you `error`; render it with `<ErrorMessage>`. The
  `ErrorBoundary` only catches render crashes; from it the student can send a report (`lib/crashReport.ts`).
- **Cache keys must include every input** to the fetcher (`assignments:${courseId}`), otherwise two different requests
  share one cache slot.

## The provider stack (outermost first)

`main.tsx` → `ErrorBoundary` → `ThemeProvider` → `AuthProvider` → `BrowserRouter` → `LanguageProvider` → `PullProvider` → `App`.
Inside `App`, once logged in: `DataProvider` (with `RefreshOnNewData`) → `CourseFilterProvider` → `CourseStyleProvider` →
`LeaveProvider` → `FileViewerProvider` → `ExtensionPinnedSync` (left out of the API-token edition) → `Routes`.

`DataProvider` sits **inside** the auth gate on purpose: logging out unmounts it, which discards every cached response.
It is also keyed by `source:baseUrl`, so switching between the extension and a token, or to another Canvas, starts
with an empty cache. New captured data does not rebuild it: `RefreshOnNewData` calls `refreshAll()` when `dataVersion`
changes, which reloads what is on screen in place.
`LeaveProvider` asks before anything leaves Courseline (see [Leaving Courseline](#leaving-courseline) below); it sits outside `FileViewerProvider`, whose extension-mode file opens go through it.
`FileViewerProvider` renders the single shared file-viewer modal for the whole app. `PullProvider` renders the Sync now
panel (`PullPanel`) and sits outside the auth gate.

## Rendering instructor HTML

Canvas pages, assignment descriptions and submission bodies are HTML written by other people. They always go through
`components/HtmlContent.tsx` (DOMPurify). Never use `dangerouslySetInnerHTML` on Canvas content directly. Message
bodies are plain text: `lib/messages.ts` `linkify` splits them into text and http(s) links, rendered as text and `<a>`
elements, never as HTML. Spreadsheets are drawn cell by cell as elements (`components/FileViewer/SheetTable.tsx`),
never as injected HTML.

## Opening files

Every Canvas file link, anywhere, calls `useFileViewer().openFile(url, name)`. The viewer looks the file up through
the API, downloads it into memory, and renders that local copy. See [The file viewer](subsystems/file-viewer.md). In extension mode there
is no token to download with, so `openFile` opens the file in Canvas in a new tab instead (`extension-edition` only).
Files listed on their own (an assignment's files, what you handed in, attachments on feedback and on messages) are
drawn by `components/Attachments.tsx` as cards (a kind icon, the name, the size; images as thumbnails when the link is
signed), the way Messages shows them; links inside instructor HTML stay links.

## Leaving Courseline

Anything that would take the student out of Courseline (to Canvas or any other site) asks first: a small **Leave
Courseline?** dialog naming the site (Canvas by name), the address, **Stay** / **Continue**, and **Don't ask again for
<host>** (saved in `courseline.trusted-sites`; Settings → General → **Leaving Courseline** lists them, each with
**Ask again**). `context/LeaveContext.tsx`.

- **Links** are caught in one place: `LeaveProvider` listens for `click` and `auxclick` (middle click) on the document
  in the capture phase, so links in instructor HTML, message bodies, Word/Excel previews, module rows and submitted URLs
  are all covered without knowing about it. A web link to another origin that is not trusted is stopped and the dialog
  opens; **Continue** opens it (a new tab when the link had `target="_blank"` or the click was modified, else the same
  tab), inside that click so the browser allows the tab.
- **Plain exits do not ask** (the owner's rule: only ask when it is not obvious the link leaves): a link containing
  `ExternalLabel` (the ↗ "Open in Canvas" buttons; it carries `data-leave-label`), anything inside `data-leave-ok` (the
  "Open in a new tab" under an embedded page), `ToolCard`s ("Opens in a new tab"), download links (`download`), `mailto:`,
  and links inside the text editor (`contenteditable`, which do not open). `HtmlContent` strips both markers from
  instructor HTML, so a page cannot opt its own links out.
- **From code**, use `useLeave().leave(url, open)`: `useCanvasTab().open` (the assignment page's **Open quiz** /
  **Open activity**) and extension-mode `openFile` do. Outside a provider (a component tested alone) it opens at once.
- The dialog sits above the file viewer (`z-[60]`) and takes Escape first (a window capture listener), so Escape closes
  the dialog without closing the viewer under it.
