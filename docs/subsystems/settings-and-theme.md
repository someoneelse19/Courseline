# Settings, theme, accent, and what is stored

Everything the app itself remembers lives in `localStorage` (what the extension captured is kept by the extension in
`chrome.storage.local` and only held in memory by the app):

| Key | Holds | Written by |
|---|---|---|
| `courseline.credentials` | `{v: 2, baseUrl, iv, iv2, token}`: the token AES-GCM encrypted twice (cookie `courseline_vault` and a non-extractable key in IndexedDB `courseline-vault`) | `AuthContext`, `lib/tokenVault.ts` |
| `courseline.selected-courses` | JSON array of course ids (absent = show all) | `CourseFilterContext` |
| `theme` | `"light"` or `"dark"` (absent = follow the system) | `ThemeContext` |
| `courseline.accent` | custom accent `#rrggbb` (absent = default) | `ThemeContext` |
| `courseline.accent-vars` | the computed palette, so `index.html` can apply it before first paint | `ThemeContext` |
| `courseline.pages.<courseId>` | `{order: string[], collapsed: string[]}` for the Pages tab | `CoursePagesPage` |
| `courseline.course-styles` | `{ [courseId]: { color?: "#rrggbb", icon?: <key>, nickname?: string } }` (Settings → Course order, names, colors and icons; absent = automatic / Canvas's name) | `CourseStyleContext` |
| `courseline.course-order` | course ids in the order the student put them (absent = Canvas's order) | `CourseFilterContext` |
| `courseline.seen` | `{ "<courseId>:announcements" \| "<courseId>:assignments": { ids, since } }`: what was seen per course, for the tab dots (announcements: only the fallback when Canvas's read state is not known) | `lib/seen.ts` |
| `courseline.feedbackSeen` | `{ since: { "<courseId>": ms }, seen: { "<courseId>:<assignmentId>": ms } }`: when each course's record started, and the newest feedback seen per assignment (the fallback when Canvas's read state is not known) | `lib/feedback.ts` |
| `courseline.language` | `"en"`, `"es"` or `"pt"` (absent = the browser's language) | `LanguageContext` (`saveLanguage` in `i18n/index.ts`) |
| `courseline.skip-extension` | `"1"` after logging out of extension mode, so the token form shows; removed by `enableExtension()`. Never written in the API-token edition | `AuthContext` |
| `courseline.extension-status-open` | `"1"` / `"0"`: whether the sidebar's extension status is opened (full edition only) | `ExtensionStatus` |
| `courseline.draft.<host>~<userId>.<courseId>.<assignmentId>` | the unsent text entry (cleaned HTML) of one account; removed when it is submitted or emptied, or on logout if the student chooses (a draft saved as `courseline.draft.<courseId>.<assignmentId>`, before drafts had an owner, moves to the account that opens it) | `SubmissionForm` (`lib/editorHtml.ts`) |
| `courseline.trusted-sites` | hosts the student said not to ask about again before leaving Courseline (absent = ask for every site); Settings → Appearance → **Leaving Courseline** removes them | `LeaveContext` |
| `courseline.editor-light-page` | `"1"` while the text-entry editor's **White page** is on (only offered in dark mode) | `RichTextEditor` |
| `courseline.communities.hidden` | course ids of communities hidden from the feed and the count | `lib/communities.ts` |
| `courseline.communities.kind` | `{ [courseId]: "class" \| "community" }`: the student's corrections to `looksLikeClass` | `lib/communities.ts` |
| `courseline.visits.<host>~<userId>` | Courseline's own history: the 30 newest item pages opened (`{ path, title, context?, at }`), shown with Canvas's in Settings → Canvas account → Recent history, which can clear it; not exported | `lib/visits.ts` |
| `courseline.token-expiry` | the day the access token expires (`YYYY-MM-DD`), typed at sign-in or in Settings → Connection; the banner warns from a week before. Removed on logout and when switching to the extension; not exported | `lib/tokenExpiry.ts` |
| `courseline.sidebar` | `{ myFiles?: boolean, groups?: boolean }`: Settings → Appearance → **Sidebar** (absent = My files hidden, Groups shown while the student is in a current group) | `lib/sidebarEntries.ts` |

All reads/writes are wrapped in `try/catch` (storage can be blocked in private windows). Nothing is synced between
browsers or devices; to move them, Settings → Appearance → **Export and import settings** writes the preferences
(`theme`, language, accent, selected courses, course order and styles, trusted sites, editor white page, community keys,
the sidebar entries and `courseline.pages.*`) to a JSON file and reads one back (`lib/settingsTransfer.ts`). The other keys above are left
out: the sign-in, drafts, what was seen, and panel state. Add a new preference's key to `KEYS` there. The app used to be called Better Canvas: on load, the inline script in `index.html` moves any
`better-canvas.*` key to its `courseline.*` name (unless that already exists) and deletes the old one, so nobody is
signed out by the rename.

**Dark mode:** class-based: the `@custom-variant dark` line in `src/index.css` makes every `dark:` utility follow the `.dark` class (not the OS setting), except inside an element with the `.force-light` class, where `dark:` styles are off again and the color roles below take their light values (the text-entry editor's white page; give that element its own light colors, e.g. `force-light bg-white text-neutral-900`). `ThemeContext` toggles the `dark` class on `<html>`. `index.html` applies the
saved/system choice before React loads. The same blocks that set the color roles also set `color-scheme` (`dark` on
`.dark`, `light` on `:root` and `.force-light`), so what the browser draws itself follows the theme class too: without
it, a Mac set to always show scrollbars got white scrollbar tracks on every dark scrolling list (the conversation list
most visibly), and native form controls stayed light.

**Colors (Apple's light and dark looks, Nov 23, 2026):** the interface uses a few color roles, not the `neutral-*` scale, so a screen has a handful of grays that each mean something. Each role is one class with a light and a dark value (`src/index.css`; the values are Apple's system colors): `bg-page` (the window: grouped gray / black), `bg-surface` (cards, sidebar, header, menus, fields: white / `#1c1c1e`), `bg-surface-2` (an opaque raised or inset area: the open grades row, the conversation list), `bg-fill` and `bg-fill-strong` (translucent grays for chips, secondary buttons, hovered rows, tiles inside a card), `border-separator` (lines between rows and sections), `border-edge` (a card's outline: **none in light mode**, where the white card on the gray page is enough, a faint line in dark mode), `border-control` (text fields), and `text-label` / `text-muted` / `text-faint`. In light mode things are told apart by their base color rather than outlines: header and sidebar are white next to the gray page with no line between, cards have no border, items inside a card are gray tiles (`bg-fill`) rather than outlined boxes. A hover over an opaque surface uses `hover:tint` (the fill laid over the surface) so the page never shows through. Paper renderings (a PDF page, a spreadsheet, the editor's white page) keep fixed light colors in both themes.

**Accent color:** `@theme` in `src/index.css` maps `--color-accent-50 … --color-accent-950` to the CSS variables `--accent-50 … --accent-950` (space-separated RGB), so every `accent-*` class follows the chosen color. The defaults (Tailwind's blue) are in `:root` in the same file. `lib/accent.ts` generates all 11 steps from one hex (that hex is shade 600; if it is too light for white text it is darkened until contrast ≥ 3), and `ThemeContext` writes the variables onto `<html>`.

**Course filter:** `selected === null` means "show everything". Once the user picks courses, courses added to Canvas
later stay hidden until re-selected (documented in the file).
