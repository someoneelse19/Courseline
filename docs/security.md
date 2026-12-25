# Security model

**The core risk:** whatever runs on Courseline's page can act in Canvas as the student. On courseline.app it can no
longer take the token away (since Dec 25, 2026, once the Worker has its key): after sign-in the token is only in an
HttpOnly cookie, sealed by the hosted proxy, and a request with that cookie gets only what is on the proxy's list, on
which nothing hands out a token or a login ([how it works](subsystems/auth.md#the-session-on-the-hosted-proxy)). What
is left of risk 1 there is in the [register](#risk-register).

Everywhere else (a local run, a browser that refuses the cookie, a proxy without its key) the token is kept in this
browser as before. It is saved encrypted (`lib/tokenVault.ts`: AES-GCM under
a key in IndexedDB and a secret in a cookie), so localStorage alone does not give it away, nor does a copy of the
browser profile's files without the OS key store that Chrome encrypts cookies with (IndexedDB's files on disk do
hold the first key; Linux without a keyring encrypts cookies only nominally). But any JavaScript running on this page can still use it (ask the browser to decrypt, or read it in
memory once signed in), and it acts as *you*, with your full Canvas access, until it expires or is revoked. On your own
computer, that is a risk you take for yourself. It is **not** good enough for a shared or public deployment.

The token risk applies to both editions whenever someone signs in with a token. The browser extension parts below (the bridge, captured data, Sync now, messages through the extension) concern the `extension-edition` edition, which is the one that uses the extension. The API-token edition on `main` has no `<meta name="courseline-app">` (`vite.config.ts` removes it), so `extension/bridge.js` never answers its page, and `API_ONLY` turns off every place the app looks for the extension (`extensionInstalled()` is always false).

What the code does to reduce the risk:

- **All instructor HTML is sanitized** (DOMPurify) before display; scripts, event handlers, iframes, forms and `javascript:`
  URLs are stripped. The only iframes kept are video players from Vimeo and YouTube (`VIDEO_EMBEDS`), sandboxed, and
  the CSP's `frame-src` allows no other host. Such a frame is another origin, so it cannot read the page or the token.
- **Spreadsheet cells** are untrusted: the sheet is drawn as React elements (text, never HTML), and only http(s) cell links become links.
- **Message bodies** are plain text: shown as text (never HTML), and only http(s) addresses in them become links
  (`linkify` in `lib/messages.ts`), which open in a new tab with `noopener`.
- **Word hyperlinks** are restricted to http/https/mailto.
- **Tooltip and label text** is rendered by React (escaped), never via `innerHTML`.
- **Requests never send Canvas cookies** (`credentials: 'omit'`; only requests to the hosted proxy carry a cookie, its own).
- **On courseline.app no script can read the token after sign-in**: it is in the proxy's `__Host-` cookie (HttpOnly,
  Secure, SameSite=Strict), AES-GCM under the Worker secret `TOKEN_KEY`, bound to the Canvas address and the session.
  The proxy stores nothing. With the cookie it passes on only the app's own calls (`ROUTES`), written the way the app
  writes them: no encoded slashes, dots or `;`, no change of method, no other token or person named, JSON written out
  again after it was checked, account changes only in the fields Courseline has forms for, and GraphQL only to read,
  but for two named mutations. Requests from other pages are refused by the exact `Origin` (`SameSite` alone would let
  other subdomains of courseline.app in), and need a header that no plain form or image can send.
- **The token only goes to the Canvas address, over https**: `http://` addresses are upgraded, pagination links are
  re-rooted on Canvas, and upload storage and confirm addresses on other hosts get no token (see [The API client](subsystems/api-client.md)).
  With the dev proxy on (`VITE_USE_DEV_PROXY=true`), the token goes to the dev server instead, which forwards every
  request to `VITE_CANVAS_BASE_URL` from `.env`, whatever address was typed at sign-in. The sign-in form says so in red
  (`proxyTargetMismatch` in `lib/devProxy.ts`) when the typed address is another Canvas.
  On courseline.app, the token goes to the hosted proxy at `api.courseline.app` (`proxy/worker.js`, a Cloudflare
  Worker), which forwards it to the Canvas address typed at sign-in and nowhere else (not to file storage on a
  redirect), and keeps no logs or copies. Whoever controls that Worker could read the tokens passing through it, so
  students using courseline.app are trusting its owner with their token.
- **The extension takes the app's commands only from the app**: `background.js` ignores `setCanvasHost`, `openPage`,
  `cancelPull`, `setPinned`, `sendMessage` and `refreshMail` (`APP_ONLY`) unless they come from a `localhost`/`127.0.0.1`
  tab (where `bridge.js` runs).
- **Dependencies are audited in CI** (`npm audit --audit-level=high` after `npm ci`: a high or critical advisory fails the run).
- **PDF.js** runs on the patched major version (older ones had a code-execution advisory for malicious PDFs).
- **File links never navigate or download** without an explicit Download click. The Download link's local copy has no
  type of its own (`downloadUrl` in `useResolvedFile.ts`), and an HTML or XML file's preview copy is plain text
  (`previewType`), so a file is never shown as a page of Courseline's own origin.
- **Content cannot draw over the app**: `.canvas-html` clips whatever it holds to its own box
  ([HTML sanitization](subsystems/html-content.md)).
- **The app does not start inside another site's frame** (`lib/framed.ts`, clickjacking): it shows a link to itself
  instead. On courseline.app the browser refuses the frame before that: `site/worker.js`, the Cloudflare Worker in front
  of GitHub Pages, sends `frame-ancestors 'none'` and `X-Frame-Options`, with `nosniff` and a referrer policy.
- **What is kept between visits is sealed like the token** (`lib/savedData.ts`): courses, grades, pages and the calendar,
  never messages, in IndexedDB under the same two keys, for a week at most, deleted on logout.
- **Crash reports are sent only by the student**, who sees the whole report first (`lib/crashReport.ts`): no name, school,
  course or address, and tokens and emails are taken out. `reports/worker.js` keeps them 90 days without who sent them.
- **GitHub Actions are pinned to commits**, not tags, in `.github/workflows/`. To update one, change the commit and the
  version in the comment beside it.

What it does *not* do (both were meant to be done before anyone else used the app; the site is open without them):

- Keep a script on the page from acting as the student while the page is open, on courseline.app; or keep the token from
  it at all, everywhere else (risk 1).
- Limit where the page can send data (the Content-Security-Policy allows any https host; see risk 13).

## Who courseline.app is for

The site has been public since Dec 18, 2026. On Dec 25, 2026 the owner decided that it is for everybody: any student may
use it, as an individual, for their own courses. Organizations, schools included, still may not (`LICENSE.md`).

**The site was opened with risk 1 unresolved; it is now reduced.** Each student's token passes through the owner's Worker,
sealed in a cookie in the student's own browser. A harmful script on the page could act in Canvas as that student while
the page is open, and whoever controls that Worker, or has both its key and a student's cookie, could read the token.
The sign-in form says where the token goes and links to `/privacy` (`pages/PrivacyPage.tsx`).

## Open decisions (the owner's)

Two questions only the owner can settle; nothing in the code decides them yet. Each lists the choices, what each
needs, and a suggested default (written Dec 16, 2026). Who may use the site is decided
([above](#who-courselineapp-is-for)), and so is the first question, for now.

**1. Moving the token out of the browser.** Decided Dec 25, 2026: out of the scripts' reach, with nothing stored on a
server (the second row). The two rows after it stay possible later.

| Choice | What it needs | What changes |
|---|---|---|
| Keep it in the browser, within reach of scripts | Nothing | How courseline.app worked until then, and how a local run still does. |
| **Seal it in a cookie only the proxy can open (chosen)** | A secret in the Worker (`TOKEN_KEY`); no database | Scripts can no longer read the token. There is no store of tokens to protect, but whoever has the key and a student's cookie has that token. |
| A small backend that holds each student's token | Hosting (a serverless function or a small server), an httpOnly session cookie between the app and it, and every Canvas request going through it | Scripts on the page can no longer read the token; the backend now holds everyone's tokens, which is a new thing to protect (and a reason a school could object). `api/client.ts` already re-roots every Canvas address on one origin (the dev proxy does the same), so the app side is mostly a different `origin`. |
| Canvas OAuth2 with a developer key | One developer key per school, created by that school's Canvas administrator; a backend for the key's secret and the token exchange | Students sign in with Canvas's own page, no personal tokens; access is per student, revocable, and known to the school. The tokens still live on the backend. |

If more is wanted than the cookie:

- **A backend that holds the tokens** is the option that covers every student, whatever their school. It then holds
  personal tokens from many schools, so it has to be protected accordingly.
- **Canvas OAuth2** needs no personal tokens, but covers only the schools that give Courseline a key. Each other school
  would need its own key, or there would have to be an agreement with Instructure. It also needs a backend, which keeps
  the tokens and gives the app only a session cookie.

What is said here about developer keys is general knowledge of Canvas: confirm it with Instructure or a school's Canvas
administrator before relying on it (the [sanctioned access options](known-gaps.md#sanctioned-access-options-to-research-not-decided) list the routes). The first version of this
advice was not to share the app until there was a developer key; the owner opened the site without one.

**2. What happens if tokens go away** (the school turns off personal access tokens, or shortens their life).

`main` has no other way in: sign-in is a personal token (the Microsoft sign-in being tried in Settings → Account
reaches the school's Microsoft services, not Canvas). The choices:

| Choice | What it needs | Notes |
|---|---|---|
| The browser extension (`extension-edition`) | Resuming extension work, which is paused (new features have been token-only since Nov 19, 2026) | Works from the student's own Canvas session, without anyone's approval; follows `main` by merge, so it is behind only by the token-only features. Its risks are 2–12 and 15–17 above. |
| Canvas OAuth2 | The developer key of decision 1 | The same work as decision 1; it then also answers this one. |
| Nothing (Courseline stops working) | Nothing | Everyone who uses Courseline loses it, not only the owner. |

*Suggested default:* keep `extension-edition` following `main` (as now) so it stays ready, and resume it only if the
school turns tokens off before a developer key exists. The token expiry reminder (Settings → Account) already warns a
week ahead, so a token that stops working is not a surprise.

Practical rules:

- Never commit `.env`. Never build and publish with `VITE_CANVAS_API_TOKEN` set.
- When sharing the project folder, **send everything except `node_modules` and `.env`.**
- Revoke tokens you no longer use (Canvas → Settings → Approved Integrations).
- Each person must use **their own** token.

## Deviations from the design doc

The "Courseline Canvas Sync — Design Doc" (Oct 10, 2026) says Sync now should open Canvas pages in **foreground** tabs
the student can watch, and lists "hidden background tabs auto-opening dozens or hundreds of Canvas pages" as
something not to build. It also says the extension should never relay through a second tab. The product now does these differently, by the owner's decisions (Oct 13, 2026, unless a row gives another date):

| Doc | Now | Why |
|---|---|---|
| Foreground tabs the student watches | Background tabs in the current window, each closed by the extension, with a live preview inside Courseline | No new windows or focus changes; works the same in Arc and other Chromium browsers (popup windows behave badly in Arc) |
| Confirmation in the extension | **Start** and **Stop** are inside the Courseline page; the first **Connect** with nothing captured starts the essentials at once (that click is the confirmation) | One place for the student to look |
| One bulk "Sync now" | Also refresh one course, one kind of data (click a freshness chip) or any single page address | Pull exactly what is wanted, quickly |
| About 1–2 s between pages, one page at a time | 4 background tabs at once (`CONCURRENCY`, since Oct 27, 2026), each pausing 400 ms (`PAUSE_MS`) after a page before its next one | A full pass, with linked pages, finishes much sooner |
| Never relay through a second tab | The extension sends the messages the student writes in Courseline. It opens the student's Canvas Settings page in a background tab, whose page script posts the reply or new message (and its attachments) with the form token on that page, then closes it. No cookie is read (Oct 29, 2026) | Messages work without a token. Canvas's Inbox page carries no form token, its Settings page does. See risk 17 |
| No page loads outside a Sync now the student confirmed | Opening Messages has the extension read the inbox, the sent folder and up to 100 threads (GET only, `auto_mark_as_read=false`) from the same kind of background tab, at most every two minutes (Oct 29, 2026); **Load everyone** on a People tab has it read that course's whole class list the same way (Nov 13, 2026) | Canvas loads a thread only when it is clicked in its own Inbox, so passive capture never sees most threads |

What is kept from the doc: nothing runs unless the student clicked in Courseline (enforced by the bridge), every page
is shown in the preview as it loads, Stop works between pages, there is a pause between pages (400 ms in each of
4 background tabs since Oct 27, 2026; one tab at a time before), scope is the student's chosen courses, and nothing
is scheduled or repeats. What is **not** kept: the student does not see the tabs themselves, nor the ones that send
and read messages, which are not in the preview either. If that matters for a school's terms, it is the first thing to
revisit. The doc records these departures, the build's status and the two editions in its own sections (updated Oct 30,
2026: [Courseline Canvas Sync — Design Doc](https://claude.ai/artifact/PN7CvmEZhstZXz6VuUTbRS)).

## Risk register

Everything known to be risky, in one place. **Status:** *Open* = not addressed; *Mitigated* = reduced, with what is left
stated; *Accepted* = deliberately left as it is, which does not make it safe. "Before sharing" means it should be resolved before
anyone other than the author uses the app or the extension; for risk 1 the owner opened courseline.app without that
([who the site is for](#who-courselineapp-is-for)). **Editions:** 1, 13 and 14 apply to both; every other
risk comes from the browser extension and so applies to `extension-edition`. The API-token edition on `main` never talks to the
extension. If someone installs the extension anyway, it still captures from Canvas pages once an address is saved in
its popup (4–7, 11, 12, 15), but the app never reads what it holds.

| # | Risk | Where | Status | Notes / what would fix it |
|---|---|---|---|---|
| 1 | **A script on the app's page can act in Canvas as the student.** On courseline.app it cannot read the token after sign-in; elsewhere it can (it is saved encrypted, but the page can decrypt it). | `proxy/worker.js`, `context/hostedSignIn.ts`, `AuthContext.tsx`, `lib/tokenVault.ts` | On courseline.app **Mitigated** (Dec 25, 2026; only once the Worker has `TOKEN_KEY`). Elsewhere **Open**, on the student's own computer | Left on courseline.app: while the page is open, a script can do whatever Courseline can (read grades and messages, send messages, hand work in, delete a token), and send what it reads to any https site (risk 13). It can catch the token **as it is typed**, or show a false sign-in form to ask for it. It can add an email address or phone to the account (Settings → Account has a form for it; Canvas asks to confirm it as the signed-in student) and read the calendar feed's secret address (Calendar → feed), which goes on showing the calendar after the page is closed. So do the download links of files that Canvas gives with a `verifier`: each opens that one file without a sign-in, and the course calendar and discussion podcast feed addresses. An automatic reply it turns on in the inbox goes on answering, and a group invitation it sent by email stays good. A browser that refuses the cookie, or a proxy without its key, means the old way. Canvas OAuth2 would take away the typed token ([decision 1](#open-decisions-the-owners)). |
| 2 | **Any script running on the app's page can ask the extension bridge for the captured data** (grades, course names, submissions) and can ask it to open Canvas pages in background tabs (see risk 8) and to send or read messages as the student (see risk 17). Same exposure as the token in `localStorage`: fine for a personal tool; it needs a proper boundary before the app is deployed for anyone else. | `extension/bridge.js`, `src/extension/bridge.ts` | Accepted, **before sharing** | The bridge now answers only the Courseline app (risk 3), but a script *inside* that page is still trusted. Fix: an exact-origin grant per site, or `externally_connectable` with a fixed origin. A script cannot start a run by itself: `bridge.js` refuses unless the page has a live user click (`navigator.userActivation.isActive`), or the run continues the run that has just ended (a chain a click started; within 2 minutes, never after Stop), and the extension no longer caps how many pages a run or an hour opens (owner's decision, Oct 27, 2026). A script *can* start one while the student is clicking something. |
| 3 | **The bridge could answer any `localhost` page**, so another project running on the machine could read the captured data. | `extension/bridge.js` | Mitigated | It now answers only on a short list of ports (5173–5180, 4173) **and** only if the page declares `<meta name="courseline-app">`. Match patterns cannot restrict ports, so this is checked at runtime. Another local page could still add that tag and use one of those ports. `background.js` also refuses the app's commands (`setCanvasHost`, `openPage`, `cancelPull`, `setPinned`, `sendMessage`, `refreshMail`) from any tab that is not on `localhost`/`127.0.0.1`, so a Canvas page or any other site cannot give them even if a future script forwarded them. |
| 4 | **Captured responses are stored unencrypted** in `chrome.storage.local`: grades, names, assignment and page text. Anyone with access to the browser profile, or malware running as the user, can read it. | `extension/background.js` | Mitigated | Email, login id and avatar fields, credential fields and **capability URLs** (calendar feed links, file links carrying a `verifier`, which work for anyone who holds them) are removed before saving (`stripSensitive`): a plain URL field is dropped; HTML (instructions, page bodies) keeps its links with only the `verifier` / `access_token` parameter taken out (`scrubCapabilityParams`, `&amp;` separators too), and HTML that still carries a calendar feed or `sessionless_launch` link is dropped whole, leaving `<key>_removed: true` (an assignment's `description_removed` makes its screen say the instructions were not kept, instead of "not synced yet", which no sync would change); anything older than 90 days is deleted (checked hourly). Still unencrypted at rest. **Clear captured data** removes the captures and what is derived from them (`keysToClear`) but deliberately keeps the student's own settings (the saved Canvas address, the courses chosen in the app, where the app lives). |
| 5 | **The capture scripts run on every https page** (the extension asks for access to all sites so it can recognise a Canvas on any domain). A bug in `inject.js` could interfere with an unrelated site, and while a page is undecided, up to 200 same-origin `/api/v1/` responses wait in memory. | `extension/inject.js`, `manifest.json` | Mitigated | Non-Canvas pages are dropped after 4 s and nothing leaves the page. Alternative: ask once per school domain instead of all sites (costs one click). |
| 6 | **A page can forge captures.** `relay.js` accepts any message with the right tag from the page's own window, so any script on that page (a school-added LTI tool, an analytics snippet, a compromised dependency) can post fake records. | `extension/relay.js`, `background.js` | Mitigated | `background.js` drops a record whose URL is not on the page that sent it (`sameOrigin`), and keeps nothing at all unless the student has **saved their Canvas address** (risk 7). So another website cannot add records, and cannot pose as Canvas. A script on the saved Canvas host's own pages can still forge records for that host. |
| 7 | **The Canvas host could be chosen by a page.** The "is this Canvas?" check runs inside the page, where any website can fake it, so an automatic "first Canvas wins" pin would let a hostile site claim the extension and redirect links and Sync. | `background.js`, `src/context/PullContext.tsx`, `src/extension/extensionApi/` | Mitigated | Nothing chooses the host for the student any more: records are kept only from the address saved in the popup or in Settings → Account, and changing it clears the old address's data. Found in code review and fixed. |
| 8 | **Sync now automates page loads using the student's session, now in background tabs.** The student confirms inside the app and sees a live preview, can stop at any time, pages are opened 4 at a time in background tabs (`CONCURRENCY` in `extension/lib/pullRunner.js`), there is no cap on pages per run or per hour (owner's decision, Oct 27, 2026: this raises the automated-access risk below), and nothing is scheduled. A run can only start from a real click on the app's page; a confirmed run may continue from the run that just ended, round after round (the dashboard, then the courses, then the pages they link to, until nothing new turns up), within 2 minutes of each other and never after Stop. But the pages are no longer in a window the student watches, and Instructure or a school could still treat it as automated access under its terms. A student's account, not Courseline, carries that risk. | `extension/bridge.js`, `background.js`, `src/context/PullContext.tsx` | Accepted | This is a deliberate change from the design doc (see below). Keep the guardrails; do not add scheduled, repeating or fully hidden sync. |
| 9 | **Canvas changes its pages or response shapes without notice**, so capture silently stops matching and the app shows old data as if it were current. | `extension/lib/capture.js`, `ExtensionStatus.tsx` | Mitigated | Unexpected shapes are counted, kept as value-free skeletons, and shown as a warning with what to do; every dataset shows a "last updated" time. Values that are well-formed but cannot be right (a date with no time zone, "8,5", statistics misread by a factor) are left out and listed under the sidebar's Extension item (amber "Needs attention"), with what to do (`valueChecks.ts`, `extension-edition` only). Not caught: a value that is wrong but plausible. |
| 10 | **Grades shown in extension mode can be calculated by Courseline**, not Canvas's own totals, and can differ (hidden totals, rules not modelled, grading periods). | `src/extension/extensionApi/`, `lib/grades.ts` | Mitigated | Canvas's own total is used when its Grades page shows it for the whole course (no grading period chosen, or "All grading periods") and no score was captured after that page; otherwise the grade is an estimate, marked `estimated` and labelled on the Grades screen, and the status bar says how grades are worked out. Do not use an estimate for decisions that matter without checking Canvas. |
| 11 | **Pasting the "Copy response shapes" output elsewhere.** It has field names and types only, no values, but a field name can reveal what a school's Canvas contains. | `extension/lib/shape.js` | Accepted | Read it before pasting. |
| 12 | **The extension is loaded unpacked.** Whatever is in the `extension/` folder runs with the extension's permissions, and there is no signing or update channel. Anything that can write to that folder can change what it does. | repository / local disk | Accepted | Keep the folder in a place only you can write to. A signed build is a distribution question, not a coding one. |
| 13 | **Content-Security-Policy on the app is partial.** `connect-src` and `img-src` allow any https host (the Canvas address is user-typed), so a script that did get to run could send data to an https site. GitHub Pages sends no headers of its own, so the policy is a `<meta>` tag; `frame-ancestors`, which only a header can carry, comes from `site/worker.js` (and `lib/framed.ts` stands in for it elsewhere). | `index.html` via `vite.config.ts`, `src/lib/csp.ts` | Mitigated (partly) | The policy blocks plugins, base-URL changes, form posts elsewhere, `eval`, and scripts from anywhere but this site and the one Monaco package on its CDN. Since Dec 19, 2026 a build also blocks injected inline scripts: only `index.html`'s own runs, by its hash (the dev server still allows any). Checked that day in Chrome on a production build: PDF, Word, PowerPoint, Excel and the code viewer open without a violation. A real fix needs a backend. |
| 14 | **Dependencies**: known advisories, accepted ones are listed in [Dependencies](dependencies.md). | `package.json` | Mitigated | Do not run `npm audit fix --force` blindly. |
| 15 | **The extension now saves every read a Canvas page makes**, not only the routes Courseline has a screen for. That includes things other people wrote or that concern them: inbox messages and names, discussion posts, class lists, quiz details. It is all kept unencrypted on this computer (the extension has `unlimitedStorage`), and anything that can read it (risk 2, 4) gets all of it. | `extension/inject.js`, `background.js`, `lib/capture.js` | Mitigated | Credential responses (`/jwts`, tokens, login and OAuth) are never saved, and `token`-type fields and capability URLs are stripped along with email, login id and avatar. Of what Canvas's own pages request, only reads are kept (no writes, no GraphQL mutations). The extension also keeps what it fetches itself when Messages is opened (the inbox, the sent folder and up to 100 threads; risk 17) and Canvas's answer to a message the student sends, so the thread shows it at once. Data read from the page itself is limited to a fixed list of eight kinds (`PAGE_KINDS` in `classifyPage`) and goes through the same stripping; one of them, `currentUser`, is account-level and keeps the signed-in student's id and display name. The Grades page's `ENV.submissions` includes submission comments, with their authors' names, like the API's submissions do. Limits: one response over 3 MB is counted, not kept; at most 6,000 responses (oldest dropped first); nothing older than 90 days. The explorer in Settings → Account shows it all, and **Clear captured data** deletes it. |
| 16 | **Opening a page in Canvas is a visit.** The pages a pull opens load exactly as if the student had opened them, so Canvas may record the view: marking module items "viewed" (which can satisfy a "must view" requirement), clearing unread flags on discussions and announcements, and logging page views that an instructor can see. Apart from a message the student sends, with its attachments (risk 17), the extension writes nothing itself (it sends no other POST, PUT or mutation, and none that a page makes is captured), but Canvas does these things on its own when a page loads. Sending a message or opening Messages loads the student's Canvas Settings page in a background tab, which Canvas may log as a page view; threads are read with `auto_mark_as_read=false`, so they stay unread. | `src/context/PullContext.tsx`, `src/components/PullPanel.tsx` | Accepted | The confirmation says so ("Canvas may record the visit"). Module-item and discussion pages are among the links followed by **Pull linked pages**, and by **Sync now** unless **Essentials only** is ticked. For a course where a recorded view would matter, tick Essentials only and leave Pull linked pages alone. |
| 17 | **The extension can send messages as the student, and reads messages and, on request, class lists itself** (owner's decisions, Oct 29, 2026: sending, and reading threads when Messages is opened, since Canvas loads a thread only when it is clicked). Anything that can talk to the bridge (risk 2) could try to send a message to a teacher in the student's name. | `extension/bridge.js`, `background.js`, `inject.js`, `lib/message.js` | Mitigated | Only after a real click or key press on the app page (`navigator.userActivation`), only from the localhost app (`APP_ONLY`), only a reply in a conversation or a new message to Canvas user ids with a plain-text body (`cleanSendRequest`; anything else is refused), only to the saved Canvas address, from a background Canvas tab whose page script posts to the two message endpoints only (plus, for attachments, Canvas's own file-upload slot in the student's "conversation attachments" folder; at most 10 files, 25 MB in all). The form token comes from the page (`input[name=authenticity_token]` on the Settings page, else the `csrf-token` meta tag); no cookie is read. Reading: GET requests to the messages API only (the 50 newest conversations of the inbox and of the sent folder, then up to 100 threads, each read with `auto_mark_as_read=false`), at most every two minutes and only after a click. A script running while the student clicks something could still send one message, or start one read. **Class lists (extension mode, Nov 13, 2026):** a click on **Load everyone** on a course's People tab has the extension read that course's whole class list (GETs of its `/users` pages only; names and enrollment types kept, nothing else). For a university-wide course that is tens of thousands of names kept on this computer, until **Clear captured data** or 90 days. |

**Before the extension is shared with anyone:** resolve 1 and 2 at a minimum, and decide on 4, 13, 15, 16 and 17. For the API-token edition alone (`main`, no extension), that is 1 and 13. That edition is open to everybody on courseline.app with both only partly mitigated. (3, 6 and 7 were reduced; re-check them against whatever the app is deployed on.)
