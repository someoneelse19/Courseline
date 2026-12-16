# Courseline

React 18 + TypeScript (strict) web client for Canvas LMS. No backend: the app calls the school's Canvas API with the
student's token.

## Commands

```bash
npm run typecheck && npm test && npm run build   # all three must pass before a change is done
npx vitest run src/lib/grades.test.ts            # one test file
npm run dev                                      # http://localhost:5173
npm run visual -- --compare                      # screenshots vs. a baseline (docs/cookbook.md)
```

## Where to look

[DEVELOPER_GUIDE.md](DEVELOPER_GUIDE.md) is the index of `docs/`. Open only the page the task needs:

- how to make a common change: `docs/cookbook.md`
- what a file does: `docs/file-map/` (`app.md`, `lib.md`, `tests.md`, `extension.md`, `project.md`)
- how a part works: `docs/subsystems/` (`grades.md`, `messages.md`, `file-viewer.md`…)
- odd Canvas behavior: `docs/canvas-quirks.md`

## Rules

- Data path: page → hook (`hooks/useCanvasData/`) → `useQuery` → `api/canvas/` → `api/client.ts`. No `fetch` to
  Canvas anywhere else.
- Canvas HTML is untrusted: render it only through `components/HtmlContent.tsx`.
- User-visible text goes through `t()`, with the string added to both `i18n/es.ts` and `i18n/pt.ts`.
- Work on `main`. Never edit `edition.json` there, and never merge `extension-edition` into `main`.
- Extension development is paused: a new `CanvasApi` function gets `needsToken` in
  `src/extension/extensionApi/createExtensionApi.ts` and nothing more.
- Keep files under about 500 lines. Split by topic into a folder of the same name with an `index.ts`
  (`docs/conventions.md`, "File size and folders").
- A change to something documented updates its page in `docs/` too.
