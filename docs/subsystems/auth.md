# Authentication and credentials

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
  login form with **Back**; the saved token goes only when a new one is entered) and **Log out**. The address is not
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
- `useApi()` returns the API object (either kind; both have the `CanvasApi` type) and throws if called while logged out.
  `useAuth()` exposes `status`, `user`, `api`, `baseUrl`, `token`, `login`, `logout`, `error`, `startError`, `checking`, `retry` and `stopRetry` (while `unreachable`), and for extension mode
  `source` (`'token'` or `'extension'`), `snapshot`, `dataVersion` (changes when new captured data arrives, see
  [Cache and hooks](cache-and-hooks.md)), `extensionAvailable` (installed, but the student chose a token) and `enableExtension`.
  In extension mode `token` is null and `baseUrl` comes from the snapshot (`baseUrlOf`).
- **`login(baseUrl, token)`** normalizes the address (`normalizeBaseUrl`), trims the token, saves both and drops any
  snapshot. **`logout()`** deletes the saved credentials; when the extension is installed it also sets
  `courseline.skip-extension`, so the token form shows instead of signing straight back in with the extension.
  **`enableExtension()`** (Connect, and Settings → Use the extension instead) clears that flag **and the saved token**,
  then loads the snapshot.
