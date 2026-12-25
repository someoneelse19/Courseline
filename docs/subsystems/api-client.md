# The API client

`api/client.ts`. Key behavior:

- **Every request** sends `Authorization: Bearer <token>` and `credentials: 'omit'` (never Canvas cookies).
- **The token only goes to the Canvas address, over https.** `normalizeBaseUrl` upgrades a typed `http://` address to
  `https://` (only `localhost`/`127.0.0.1` keep http, for local mocks). `getAll` re-roots every `next` link on the
  Canvas origin, so a `Link` header cannot send the token elsewhere. Anything that may point at another host (file
  storage, an upload's confirm address) is fetched **without** the token; `isCanvasOrigin(url, baseUrl)` is the check.
- **`get(path, params)`** — one JSON resource. **`getAll(path, params)`** — a list: requests `per_page=100` and follows
  the `Link: rel="next"` header until there is none (max 50 pages as a runaway guard; a list cut there is marked `more`, which `isCut` in `api/cutList.ts` reads, and `components/CutNote.tsx` says so under Files, Pages, Announcements, Discussions and a group's lists). An API function that filters or maps such a list carries the mark over with `withMore` (`getPages` does). `getUpTo(path, params, max, maxPages)` reads at most `max` items or `maxPages` pages and returns `{ items, more }` (Messages pages its folders with it). **`send(method, path, body)`**
  — POST/PUT/DELETE with a JSON body. **`uploadFile(slotPath, file, extra)`** — Canvas's three-step upload (see
  [Assignments and submissions](assignments.md)); `extra` adds fields to the slot request (Messages passes
  `parent_folder_path: 'conversation attachments'`).
- **Array params** get Canvas's bracket form automatically: `include: ['a','b']` → `include[]=a&include[]=b`.
- **Errors** become `CanvasApiError` with a `kind`: `unauthorized`, `forbidden`, `rate_limit`, `not_found`, `network`,
  `server`, `unknown`, and `hidden`, which only extension mode raises (a section missing from the course's Canvas
  menu). Rate limiting is detected from a 403 whose body says "Rate Limit Exceeded" (Canvas does not use 429; a 429
  is treated the same way). A console warning appears when `X-Rate-Limit-Remaining` drops below 100.
- **`getBlob(url)`** downloads file bytes from a **pre-signed** URL (no auth header, because the URL carries its own
  verifier). **`downloadTarget(url, baseUrl, origin)`** decides where to fetch from: Canvas-origin URLs are re-rooted on
  `origin` (the real Canvas address, or `/canvas-proxy`), anything else is fetched as-is.
- **The dev proxy.** When `VITE_USE_DEV_PROXY=true`, `AuthContext` sets `proxyPrefix: '/canvas-proxy'`; the client sends
  every request to the Vite dev server, and `vite.config.ts` forwards it to Canvas. This avoids browser CORS blocking.
  It also sets **`followRedirects: true`**, because Canvas answers file downloads with a redirect to a different host
  (file storage), and following it server-side keeps the bytes same-origin. It drops the browser's `Cookie` header:
  cookies for `localhost` (the token vault's secret, and any other local app's, since cookies are shared across
  ports) are not sent on to Canvas. It deletes the header from the incoming request on the proxy's `start` event,
  before the outgoing headers are built. Not on `proxyReq`: with `followRedirects` that event fires after the headers
  are sent, `removeHeader` throws `ERR_HTTP_HEADERS_SENT`, and the dev server dies on every file download (the viewer
  then reports a CORS block; seen Nov 19, 2026). **The proxy exists only while
  `npm run dev` runs.** It does nothing in a built app.
- **The hosted proxy (courseline.app).** (How it keeps the token: [Authentication](auth.md#the-session-on-the-hosted-proxy).) Canvas sends no CORS headers to courseline.app, so the build deployed there
  (`.github/workflows/deploy.yml`) sets `VITE_CANVAS_PROXY_URL=https://api.courseline.app`. `AuthContext` then sets
  `proxyPrefix` to `hostedProxyPrefix(baseUrl, …)`, e.g. `https://api.courseline.app/school.instructure.com`, and every
  request, `next` page and Canvas-hosted download is re-rooted there, exactly as with the dev proxy. `proxy/worker.js`
  (a Cloudflare Worker) forwards it to `https://<host>/<path>` and adds the CORS headers. It serves only the app's
  origins (`ALLOWED_ORIGINS`; a local page only where the `DEV_ORIGIN` variable names it, never on the deployed Worker),
  only `/api/…` and `…/files/…` paths, and only Canvas hosted by Instructure. A script can fake the `Origin` header, so
  before sending anything `isCanvasHost` asks DNS (Cloudflare's DNS over HTTPS, the answer kept 5 minutes) whether the
  host is under `instructure.com` or an alias (CNAME) of a name that is, as a school's own address is; else 400, and 502
  when DNS does not answer. The first answer must also carry Canvas's own headers (`x-request-context-id` and friends),
  else 502. It follows redirects itself, sending the token to the
  Canvas host only, drops cookies both ways, and logs nothing (Workers Logs are off). It passes the browser's
  `User-Agent` on, to the file storage after a redirect too: both refuse requests without one (Canvas's CDN with an error
  page, the storage with a 403, so no file opened; seen Dec 19, 2026). `proxy/worker.test.js` tests it.
  What it says for itself is English, for whoever reads the logs. Where a student can get to read it, the answer has a
  code in `X-Courseline-Problem` (`address`, `token`, `no-canvas`, `not-passed-on`), which `serverProblem` in
  `api/session.ts` puts into the student's language; it is never passed on from Canvas. With a session, `no-canvas` reads as a server
  error: the address has worked.
  **With the session cookie it passes on only what `ROUTES` lists.** A new call in `src/api/` needs its line there, and
  the Worker deployed *before* the app, or the call gets a 403 on courseline.app while it works on a local run.
  `src/api/canvas/workerRoutes.test.ts` sends every function of the API through the real Worker, so it fails until the
  line is there. The Worker is one file without imports: it can be pasted into Cloudflare's editor.
  **Rate limit:** a Cloudflare rule (dashboard → courseline.app → Security rules; not in this repo) blocks an IP address
  for 10 s after 150 requests in 10 s. Going quickly through every course peaks at about 55, twice that with preflights
  (measured Dec 19, 2026). The block (429) has no CORS headers, so the app shows "Could not reach Canvas". Everyone on one
  network can share an address: raise the number if a class uses the app together. Deploy: Cloudflare dashboard (worker
  `courseline-proxy`, custom domain `api.courseline.app`) or `npx wrangler deploy` in `proxy/`. Builds without
  `VITE_CANVAS_PROXY_URL` (local, other hosts) talk to Canvas directly.
- **Token mode only.** In extension mode nothing goes through this client: `createExtensionApi` answers from the
  snapshot (what the extension captured from Canvas pages), and reading and sending mail go through the extension, which
  makes those calls from Canvas tabs with the student's own session. In the API-token edition this client is the only
  way data arrives.
