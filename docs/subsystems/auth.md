# Authentication and credentials

Where the token is depends on the build. On courseline.app it is in the hosted proxy's cookie
([below](#the-session-on-the-hosted-proxy)). On a local run, and where the proxy or the browser cannot do that, it is
in the vault:

- Credentials are stored in `localStorage` under **`courseline.credentials`** as `{ v: 2, baseUrl, iv, iv2, token }`:
  the address in the clear, the token AES-GCM ciphertext under two keys (`lib/tokenVault.ts`): a secret in the cookie
  `courseline_vault` (encrypted on disk by Chrome with the OS key store) and a non-extractable `CryptoKey` in IndexedDB
  (`courseline-vault`), both made the first time a token is saved. Clearing cookies or site data signs the student out. A sealed token is opened asynchronously on
  start (`unsealing`: the app shows the spinner and does not try extension mode meanwhile). A token saved in plain text
  by an older version is read once and saved sealed. If it cannot be opened (the key was cleared with the site data,
  or the value was edited), it is removed and the login page shows. Where there is no IndexedDB, nothing is saved.
- If `.env` has both `VITE_CANVAS_BASE_URL` and `VITE_CANVAS_API_TOKEN`, those are used when nothing is stored.
- **Two ways in, one `AuthProvider`.** With saved credentials (or the `.env` pair), data comes from Canvas's API
  (`source: 'token'`, `createCanvasApi`). With no credentials, the extension installed (`extensionInstalled()`: the
  bridge's `data-courselineExtension` attribute on `<html>`) and `courseline.skip-extension` not set, it loads the
  extension's snapshot instead (`source: 'extension'`, `createExtensionApi`; see [Extension mode](extension-mode.md) in
  [File map](../file-map/app.md)). A saved token always wins over the extension.
- **API-token edition** (`API_ONLY` from `src/edition.ts`, the `main` branch): `extensionInstalled()` is always false,
  so only the token path exists, `LoginPage` shows only the token form, and nothing talks to the bridge.
- On start, `AuthProvider` calls `getProfile()` (`GET /users/self/profile` with a token; in extension mode the captured
  profile, else `currentUser`, else the user id on a captured course enrollment). Success → `authenticated`; a token
  Canvas rejects, or any failure right after a token was typed → `unauthenticated` (login screen) with the error. In extension mode an empty snapshot also means
  `unauthenticated` (the login page explains what to do and keeps listening, so the first capture signs the student
  in), and an extension that does not answer in time leaves a signed-in student signed in.
- **`unreachable`**: the check of a *saved* token failed for any other reason (no connection, a server error, the rate
  limit, an unclear 401). The token stays, and `UnreachablePage` says that the student is still signed in, with **Try
  again** (`retry()`; the screen stays, `checking` turns the button to "Checking…"), **Sign in with another token** (the
  login form with **Back**; the saved token goes only when a new one has worked, on a local run as soon as one is entered) and **Log out**. The address is not
  touched, so the page asked for opens. It also tries by itself (`hooks/useAutoRetry.ts`) when the connection comes back
  or the app is looked at again: one check at a time, at least 5 s after the last one (a minute after the rate limit), at
  most twice for each such moment, and not while the form is open. `courseline.user` (`lib/savedUser.ts`) tells **Log
  out** whose drafts to ask about when the profile never loaded.
- The check has **15 seconds** (`CHECK_LIMIT`): with no answer by then, it counts as no connection (`unreachable`, or the
  error on the form for a token just typed). The request is not cut off: a good answer that comes later still signs the
  student in (not once they have opened the form for another token), and a rejection still gives the form with the reason (the same
  form, with what is typed in it, when it is open: `StartPage` draws both).
- `createCanvasApi` is given `onUnauthorized: logout`, so **a token Canvas rejects returns you to the login
  screen**, which says why (at the start and in the middle of a visit; not after logging out). Most 401s are not that but a permission problem (`forbidden`): `api/tokenVerdict.ts` reads which, and where
  the answer does not say, the client asks Canvas for `/users/self` once. No answer to that question signs nobody out.
  See [Canvas quirks](../canvas-quirks.md).
- A session that is gone is told apart from a rejected token: `onUnauthorized` gets why the proxy could not use its cookie
  (`SessionEnd` in `api/session.ts`), and the form then says that this browser no longer has the sign-in.
- `useApi()` returns the API object (either kind; both have the `CanvasApi` type) and throws if called while logged out.
  `useAuth()` exposes `status`, `user`, `api`, `baseUrl`, `tokenHint` (the token's first characters, for Settings → Access tokens; the token itself is given to no component), `login`, `logout`, `error`, `startError`, `checking`, `retry` and `stopRetry` (while `unreachable`), and for extension mode
  `source` (`'token'` or `'extension'`), `snapshot`, `dataVersion` (changes when new captured data arrives, see
  [Cache and hooks](cache-and-hooks.md)), `extensionAvailable` (installed, but the student chose a token) and `enableExtension`.
  In extension mode `tokenHint` is null and `baseUrl` comes from the snapshot (`baseUrlOf`).
- **`login(baseUrl, token)`** keeps only the site of the address (`normalizeBaseUrl`: a course link will do; also done for one saved before), trims the token, saves both and drops any
  snapshot. **`logout()`** deletes the saved credentials; when the extension is installed it also sets
  `courseline.skip-extension`, so the token form shows instead of signing straight back in with the extension.
  **`enableExtension()`** (Connect, and Settings → Use the extension instead) clears that flag **and the saved token**,
  then loads the snapshot.

## The session on the hosted proxy

`context/hostedSignIn.ts` (what the app does), `api/session.ts` (the questions), `proxy/worker.js` (the other end). Only
where `VITE_CANVAS_PROXY_URL` is set and the dev proxy is off (`hostedProxy()`).

**Signing in.** `beginSession`: ask whether the proxy keeps tokens (`GET /session`: 204, or 501 without its key, or 404
from an older one); hand the token over (`POST /session`: the proxy tries it on Canvas and answers with the cookie);
make one request with the cookie; and only when that worked, save `{ v: 3, baseUrl, session, hint, at }` under
`courseline.credentials`. From then on requests carry `X-Courseline-Session` and the cookie, and no `Authorization`.
The status is `loading` meanwhile, which takes the form off the screen and the typed token with it.

**A sign-in that fails changes nothing.** The sign-in there was before stays saved, keeps its cookie and goes on in the
other tabs; the form shows the error, and its **Back** (`resume`) returns to it. The form has the address and the date again (`tried`), and
the token too unless Canvas refused it: Canvas shows a token only once. It is in memory only, wiped once a sign-in worked. Only once the new one has worked is the
old session written down as ended and what was saved on this computer deleted (`take` in `AuthContext`), before anything
of the new student is shown.

| What goes wrong | At a sign-in | For a token saved before |
|---|---|---|
| The proxy keeps no tokens (501, 404) | The old way, once Canvas has taken the token: the vault, and the session before it is ended | Stays in the vault |
| The proxy says the cookie did not come back | The old way | Stays in the vault; tried again after a week (`courseline.no-cookie`) |
| No connection, a server error | The form, with the error. Never the old way | Used as before; tried again at the next start |
| Canvas refuses the token | The form, with Canvas's reason | The same |
| Another tab has the turn for over 10 s | The form, asking to close the other tabs | Used as before; tried again at the next start |

**Students signed in before.** At the start the saved token is opened and moved in the same steps. The sealed token is
replaced only by the last one, so nobody is signed out by it, and it may hold up the start for 8 s at most
(`MOVE_LIMIT`). The vault's two keys stay: what Canvas sent is kept under them too (`lib/savedData.ts`).

**The keys for the copies.** A session seals no token here, so nothing else would make those two keys. `keysForCopies`
(`context/savedSignIn.ts`) makes what is missing each time a session has worked, at a sign-in or a page load, and when
**Faster start** is turned on; never while it is off. It has the turn that sealing a token takes (`sealInTurn`), and looks
right before writing the cookie whether that session is still the saved one. `sealText` and `openText` make no key and do
not renew the cookie, so a save that comes late cannot bring one back. Logging out deletes the cookie key at once and
again in turn (`forgetUnusedKey`), for a tab that was just making one; the next sign-in gets a new one. A page saves copies only
while its own student is the one signed in (`courseline.user`), as another tab may have signed in someone else.

**The session's number** is made by the app and is not a secret. Each session has a cookie of its own,
`__Host-courseline-<number>`, so a tab signed in as one student never reads as another, a new sign-in does not replace the
one before it until it has worked, and a late sign-out does not end the sign-in after it.

**When the proxy cannot use its cookie** it says so in its own header (`X-Courseline-Session`, which it never passes on
from Canvas): `missing` (signed out, or signed in anew, in another tab), `changed` (for another Canvas) and `unreadable` (made with another key)
mean signing in again, unless another tab has saved a newer session, which this one then goes on with ([below](#text-not-sent-when-the-sign-in-ends)). `off` (no
`TOKEN_KEY`) is the server's fault: a 503, and the student stays signed in.

### Text not sent when the sign-in ends

Another tab can log out, or sign in anew, while something is typed in this one, the server's key can change, or Canvas can
revoke the token; whichever request notices it, coming back to the tab is enough.
When the session is gone, the proxy answers so itself
and asks Canvas nothing, so that request, and only that one, can safely be made again (`fetchUrl` in `api/client.ts`; a 401
of Canvas's own is never repeated).

| Since then, in another tab | This tab |
|---|---|
| The same student signed in | `sessionSince` asks Canvas whose the newer sign-in is (`sameStudentSince` in `context/otherTab.ts`), goes on with it and makes the request once more. `api` stays the same object, so the page, uploads under way and a quiz go on. When Canvas cannot be asked, the request fails and everything stays |
| Nobody, or it ended without another tab | The sign-in form, saying that something was not sent. After the same student signs in, it is back where it was typed |
| Another student | Their app, saying that another student signed in (`switched`), and that the one before typed something (`UnsentNote`; not who or what). It comes back when that student signs in again in this tab |

A form that shows because the sign-in ended by itself goes on with one that another tab saves later (`useSignInElsewhere`), as a
reload would, but with the text. Not while something is typed in the form, nor after logging out in this tab.

What was typed is in this tab's memory, per student (`lib/unsent.ts`, `useUnsaved`), never in storage; logging out *in this
tab* deletes it, after asking (`LogoutButton`). A newer sign-in is never lent to a request that an earlier student's page left running.

**Logging out** writes the session's number to `courseline.session-end` and has the cookie deleted (`DELETE /session`). Without a connection the app is logged
out at once and the rest happens at the next start, when the connection returns or when the page is looked at, first of
all. A session is on that list from before it is made until all of it has worked, so a sign-in cut off halfway leaves
no cookie either.

**One at a time.** Whatever sets or deletes a cookie waits for its turn, across tabs (`inTurn`, a Web Lock). A phone can
freeze a background tab in the middle of its turn, so the wait ends after 10 s and *nothing* is asked then. This cannot
bring a cookie back after a log out: the log out is on the list already and never waits, no cookie is set without a turn,
and one that the frozen tab sets when it wakes is still on the list, so it goes at the next chance.
A new sign-in never waits for this tab's own tidying up: it calls off what is being asked (`callOff`), and the rest of the
list is done after it. That is safe, as each session has its own cookie and stays on the list until it is gone.

**A log out is noticed** without a request too: when `courseline.credentials` is gone (a `storage` event, and a look when the
tab is shown), the tab ends its own session and shows the form (a tab in the background
only when it is looked at, as the same student may have signed in again by then). That covers a tab still on the app from before the cookie,
which only deletes that record.

**A log out wins** over a sign-in, or a saved token being moved, that another tab has under way. Each log out changes
`courseline.sign-outs`; what was begun before notes the value first and looks again right before it saves anything
(`signOutCheck`). A move also looks whether anything is still saved: a tab on the app from
before the cookie writes no note, it only deletes that. It then saves nothing, its session stays on the list, and that tab shows the form and why.

**Another record is no log out.** Tabs that load together all begin with the same saved token, and the first to be done moves
it or seals it again. The others then save nothing and go on with what is saved. Sealing takes turns (`sealInTurn`), as two
tabs could each make a key otherwise, and a tab that goes back to the form leaves the cookie secret while a sealed token is saved.

**A refused token** ends only the sign-in it belongs to (`refusedHere`, `isSaved`): when another tab has saved another one since,
that stays, with its cookie, and the tab whose token was refused goes on with it. A refusal that comes late, about the session a page had before the one it has gone on with, ends nothing (`by` in `onUnauthorized`). The session's number is noted under
`courseline.refused` before the record is deleted, so that the other tabs say that Canvas refused the token, not that the
student logged out.

**No answer.** `fetch` does not say why it failed, so `api/noAnswer.ts` asks the site itself (its icon, which is on another
server than the proxy). When that answers, the student's connection works, and the message says that Courseline's server
cannot be reached, or that the answer was too slow (`CanvasApiError.reach`: `connected`). Only where the hosted proxy is used.

**The cookie** lasts 400 days, Chrome's limit. `tendSession` has it set anew once a day (`GET /session` with the session's
number), when the app starts or is looked at. Only that request does it, in turn with signing in and out in every tab:
if any answer could, one that comes late would bring the cookie back after signing out. It also deletes the cookies of all
other sessions, should one be left over. Safari may keep it for only
7 days after it was last set: WebKit does that to cookies from a server it takes for a third party's
([its rule for CNAMEs](https://webkit.org/blog/11338/cname-cloaking-and-web-privacy/)), and, by reports from others,
since Safari 16.4 also where the two servers' addresses differ. Not tried on a real Safari. If so, a student away for a
week signs in again; the vault's cookie, set by a script, has had that limit all along.

**Changing the key:** put the old one in `TOKEN_KEY_OLD` and the new one in `TOKEN_KEY`. Each cookie moves when it is
set anew, so keep `TOKEN_KEY_OLD` for as long as a student may stay away.
Without `TOKEN_KEY_OLD` everybody signs in again. **Going back:** with an older Worker, or without the key, students
who had moved see "You are still signed in", and **Sign in with another token** works there, the old way.
An older *app* cannot read the new record (`v: 3`): everyone who had moved has to sign in again.
