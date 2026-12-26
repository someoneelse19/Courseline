# Settings, theme, accent, and what is stored

Everything the app itself remembers lives in `localStorage` (what the extension captured is kept by the extension in
`chrome.storage.local` and only held in memory by the app):

| Key | Holds | Written by |
|---|---|---|
| `courseline.credentials` | `{v: 2, baseUrl, iv, iv2, token}`: the token AES-GCM encrypted twice (cookie `courseline_vault` and a non-extractable key in IndexedDB `courseline-vault`). On courseline.app `{v: 3, baseUrl, session, hint, at}`: no token, only the session's number, the token's first characters and when the cookie was last set | `AuthContext`, `lib/tokenVault.ts`, `context/hostedSignIn.ts` |
| `courseline.session-end` | the numbers of hosted sessions whose cookie is still to be deleted (absent = none) | `context/hostedSignIn.ts` |
| `courseline.sign-outs` | another value after every log out on courseline.app, so that a sign-in under way in another tab does not outlive it | `context/hostedSignIn.ts` |
| `courseline.refused` | the number of the last session whose token Canvas refused (never the token), so that the other tabs give that reason | `context/hostedSignIn.ts` |
| `courseline.no-cookie` | when the browser last refused the hosted proxy's cookie: a saved token is not moved again for a week | `context/hostedSignIn.ts` |
| `courseline.selected-courses` | JSON array of course ids (absent = show all) | `CourseFilterContext` |
| `theme` | `"light"` or `"dark"` once picked in Settings → Appearance → **Theme** (absent = **Automatic**: as the device, also when it changes while the app is open) | `ThemeContext` |
| `courseline.theme-checked` | `"1"` once a theme saved before Automatic existed has been looked at (see **Dark mode** below); not exported | `index.html` |
| `courseline.accent` | custom accent `#rrggbb` (absent = default) | `ThemeContext` |
| `courseline.accent-vars` | the computed palette, so `index.html` can apply it before first paint | `ThemeContext` |
| `courseline.pages.<courseId>` | `{order: string[], collapsed: string[]}` for the Pages tab | `CoursePagesPage` |
| `courseline.course-styles` | `{ [courseId]: { color?: "#rrggbb", icon?: <key>, nickname?: string } }` (Settings → Course order, names, colors and icons; absent = automatic / Canvas's name) | `CourseStyleContext` |
| `courseline.course-order` | course ids in the order the student put them (absent = Canvas's order) | `CourseFilterContext` |
| `courseline.seen` | `{ "<courseId>:announcements" \| "<courseId>:assignments": { ids, since } }`: what was seen per course, for the tab dots (announcements: only the fallback when Canvas's read state is not known) | `lib/seen.ts` |
| `courseline.feedbackSeen` | `{ since: { "<courseId>": ms }, seen: { "<courseId>:<assignmentId>": ms } }`: when each course's record started, and the newest feedback seen per assignment (the fallback when Canvas's read state is not known) | `lib/feedback.ts` |
| `courseline.language` | `"en"`, `"es"` or `"pt"` (absent = the browser's language) | `LanguageContext` (`saveLanguage` in `i18n/index.ts`) |
| `courseline.skip-extension` | `"1"` after logging out of extension mode, so the token form shows; removed by `enableExtension()`. Never written in the API-token edition | `AuthContext` |
| `courseline.user` | the Canvas user id of the saved token, so logging out before Canvas has answered finds this student's drafts, and copies (`lib/savedData.ts`) are kept only for whoever is signed in; removed with the token | `lib/savedUser.ts` |
| `courseline.extension-status-open` | `"1"` / `"0"`: whether the sidebar's extension status is opened (full edition only) | `ExtensionStatus` |
| `courseline.draft.<host>~<userId>.<courseId>.<assignmentId>` | the unsent text entry (cleaned HTML) of one account; removed when it is submitted or emptied, or on logout if the student chooses (a draft saved as `courseline.draft.<courseId>.<assignmentId>`, before drafts had an owner, moves to the account that opens it) | `SubmissionForm` (`lib/editorHtml.ts`) |
| `courseline.trusted-sites` | hosts the student said not to ask about again before leaving Courseline (absent = ask for every site); Settings → General → **Leaving Courseline** removes them | `LeaveContext` |
| `courseline.editor-light-page` | `"1"` while the text-entry editor's **White page** is on (only offered in dark mode) | `RichTextEditor` |
| `courseline.communities.hidden` | course ids of communities hidden from the feed and the count | `lib/communities.ts` |
| `courseline.communities.kind` | `{ [courseId]: "class" \| "community" }`: the student's corrections to `looksLikeClass` | `lib/communities.ts` |
| `courseline.visits.<host>~<userId>` | Courseline's own history: the screens opened in the last three weeks, up to 200 (main screens, course tabs, item pages; `{ path, title, context?, at }`), shown with Canvas's in Settings → Account → Recent history, which can clear it; not exported | `lib/visits.ts` |
| `courseline.canvasHistory.<host>~<userId>` | Canvas's own history as last synced (`{ entries, newest, reached, resume }`: what is read, up to when, how far back, where the read back goes on), so a later visit reads only what is new; three weeks; not exported | `lib/canvasHistory.ts` |
| `courseline.token-expiry` | the day the access token expires (`YYYY-MM-DD`), typed at sign-in or in Settings → Account; the banner warns from a week before. Removed on logout and when switching to the extension; not exported | `lib/tokenExpiry.ts` |
| `courseline.sync-course-styles` | `"1"` while Settings → Courses → **Keep in step with Canvas** is on (absent = off): nicknames, colors and the order also go to Canvas | `lib/courseSync.ts` |
| `courseline.a11y` | `{ contrast?: boolean, dyslexicFont?: boolean }`: Settings → Appearance → **Accessibility** (absent = both off); `index.html` applies it before first paint | `lib/a11y.ts` |
| `courseline.sidebar` | `{ assignments?, calendar?, communities?, groups?, myFiles?: boolean }`: Settings → General → **Sidebar**, one switch per item that can be hidden (absent = All assignments, Calendar and Communities shown, My files hidden, Groups shown while the student is in a current group). Dashboard, Messages, Settings and the list of courses always show and are not stored (courses are chosen under Settings → Courses). A hidden item leaves the sidebar only; its route still works | `lib/sidebarEntries.ts` |
| `courseline.clock` | `{ hourCycle?: "h12" \| "h23", firstDay?: 0-6 }`: Settings → General → **Date and time** (each absent = as the computer has it) | `lib/systemClock.ts` |
| `courseline.calendar.hidden` | the calendars unticked in the Calendar's list: context codes (`course_1`, `user_42`, `group_7`) and `notes` (absent = all shown) | `lib/calendarFilter.ts` |
| `courseline.calendar.list` | `on` / `off`: the list of calendars beside the calendar (absent = open on a window at least 1024px wide; under 960px it is not used: the list starts closed and lies over the calendar); not exported | `lib/calendarFilter.ts` |
| `courseline.calendar.phone` | `{ month, day, done }`: the phone calendar's month and day views, and whether submitted work shows (on the computer's calendar too) | `components/PhoneCalendar/options.ts` |
| `courseline.keep-data` | `"off"` when Settings → General → **Faster start** is off (absent = on): no copy of Canvas's data is kept between visits (IndexedDB `courseline-data`) | `lib/savedData.ts` |
| `courseline.trail` | `{ steps, at, saved }`: the screens gone through, for Back after the home-screen app was closed (written only there; good for a day; removed on logout; not exported) | `lib/trail.ts` |
| `courseline.welcome` | `"open"` from when the first run shows until it is finished or skipped, then `"done"`; not exported | `lib/welcome.ts` |

All reads/writes are wrapped in `try/catch` (storage can be blocked in private windows). Nothing is synced between
browsers or devices; to move them, Settings → General → **Export and import settings** writes the preferences
(`theme`, language, accent, selected courses, course order and styles, trusted sites, editor white page, community keys,
the sidebar entries, Canvas sync, accessibility, the clock, the hidden calendars, the phone calendar's views, keeping a copy of the data and `courseline.pages.*`) to a JSON file and reads one back (`lib/settingsTransfer.ts`). The other keys above are left
out: the sign-in, drafts, what was seen, and panel state. Add a new preference's key to `KEYS` there. The app used to be called Better Canvas: on load, the inline script in `index.html` moves any
`better-canvas.*` key to its `courseline.*` name (unless that already exists) and deletes the old one, so nobody is
signed out by the rename.

**Dark mode:** class-based: the `@custom-variant dark` line in `src/index.css` makes every `dark:` utility follow the `.dark` class (not the OS setting), except inside an element with the `.force-light` class, where `dark:` styles are off again and the color roles below take their light values (the text-entry editor's white page; give that element its own light colors, e.g. `force-light bg-white text-neutral-900`). `ThemeContext` toggles the `dark` class on `<html>`. `index.html` applies the
choice, or what the device says, before React loads. Only a choice is saved, never what the device said. Until Dec 25, 2026 the first
visit saved that too. So the script in `index.html` looks at a saved theme once per browser (`courseline.theme-checked`). The same as the
device's at that moment, it is dropped and the student is on Automatic. Nothing changes on screen then, but it can later: someone who
always wanted Dark, on a device that switches by itself, is on light the next morning and has to pick Dark again in Settings. A
different one stays: it was a choice, or what the device said on the first visit, and keeping it changes nothing for the student. What is
picked after that look is never dropped, nor is the theme of an imported settings file, old ones included: the mark is the browser's, not a
setting, and is there before anything can be imported. A Light or Dark picked before it can be: Automatic went live on Dec 25, 2026 (about
23:20) without the look, so a choice made between then and the first start with it is dropped too if it is the device's. If the mark cannot
be saved, nothing is dropped. The same blocks that set the color roles also set `color-scheme` (`dark` on
`.dark`, `light` on `:root` and `.force-light`), so what the browser draws itself follows the theme class too: without
it, a Mac set to always show scrollbars got white scrollbar tracks on every dark scrolling list (the conversation list
most visibly), and native form controls stayed light.

**Colors (Apple's light and dark looks, Nov 23, 2026):** the interface uses a few color roles, not the `neutral-*` scale, so a screen has a handful of grays that each mean something. Each role is one class with a light and a dark value (`src/index.css`; the values are Apple's system colors): `bg-page` (the window: grouped gray / black), `bg-surface` (cards, sidebar, header, menus, fields: white / `#1c1c1e`), `bg-surface-2` (an opaque raised or inset area: the open grades row, the conversation list), `bg-fill` and `bg-fill-strong` (translucent grays for chips, secondary buttons, hovered rows, tiles inside a card), `border-separator` (lines between rows and sections), `border-edge` (a card's outline: **none in light mode**, where the white card on the gray page is enough, a faint line in dark mode), `border-control` (text fields), and `text-label` / `text-muted` / `text-faint`. In light mode things are told apart by their base color rather than outlines: header and sidebar are white next to the gray page with no line between, cards have no border, items inside a card are gray tiles (`bg-fill`) rather than outlined boxes. A hover over an opaque surface uses `hover:tint` (the fill laid over the surface) so the page never shows through. Paper renderings (a PDF page, a spreadsheet, the editor's white page) keep fixed light colors in both themes.

**Accent color:** `@theme` in `src/index.css` maps `--color-accent-50 … --color-accent-950` to the CSS variables `--accent-50 … --accent-950` (space-separated RGB), so every `accent-*` class follows the chosen color. The defaults (Tailwind's blue) are in `:root` in the same file. `lib/accent.ts` generates all 11 steps from one hex (that hex is shade 600; if white text on it, or a link in it on the light page, does not read, shades 600 to 900 are darkened until contrast ≥ 4.5, while the shades dark mode's links and tints use stay the chosen color's: only buttons are darker in both modes; a preset's button in Settings shows shade 600, `accentShown`), and `ThemeContext` writes the variables onto `<html>`.

**Accessibility** (`lib/a11y.ts`, Settings → Appearance): two switches set attributes on `<html>` that
`src/index.css` reads. *High contrast* (`data-contrast="more"`) redefines the color roles (black or white text, darker
secondary text, visible separators, field outlines and card edges in both themes), thickens the focus ring and
underlines links in Canvas content. *Dyslexia-friendly font* (`data-font="dyslexic"`) sets OpenDyslexic
(`@fontsource/opendyslexic`, its Latin 400 and 700 imported in `main.tsx`, so the browser fetches the files only once
the font is in use) with more letter and word spacing, and longer lines in Canvas content; code keeps its monospace.

**Courses in step with Canvas** (`lib/courseSync.ts`, `pages/SettingsPage/CanvasSync.tsx`; token mode, off until
switched on): a nickname set in Settings → Courses also goes to Canvas (`setCanvasNickname`; Canvas takes fewer than
60 characters, so the field allows 59 while the switch is on; blank removes it), a color once it has stayed put for
600 ms (`setCanvasCourseColor`; the custom picker changes it while dragged), and the order of the courses listed
(`setCanvasCourseOrder`, Canvas's dashboard positions). Back to the automatic color leaves Canvas's color as it was.
**Bring in Canvas's nicknames, colors and order** (after a confirm) reads all three (`getCanvasCourseStyles`) and
replaces Courseline's for the courses listed (`fromCanvas`, `applyStyles`); courses Canvas has no place for keep
theirs, after the rest. What Canvas refuses shows under the switch.

**Notifications** (Settings → Notifications, `pages/SettingsPage/NotificationSettings.tsx`): a table, one row per category (grouped
as `groupNotificationCategories` groups them, with a line on when Canvas sends it from `CATEGORY_EXPLANATIONS`) and one
column per channel, each email address and each push device, with a frequency picker in every cell (Right away, Daily,
Weekly, Off; a dash where Canvas does not offer the category for that channel). It scrolls sideways on a narrow screen.

**Notifications by course** (Settings → Notifications, `pages/SettingsPage/CourseNotifications.tsx`): each visible
course Canvas answers for, with a switch: muted, Canvas sends nothing about that course whatever the categories say
(Canvas's per-course switch: GraphQL `notificationPreferencesEnabled(contextType: Course, courseId)` on the user, one
alias per course, and `updateNotificationPreferences(contextType: Course, courseId, enabled)`; key
`courseNotifications:<ids>`). Reading checked on the school's Canvas (Dec 17, 2026); changing a switch not tried there.

**The Canvas account's settings** (Settings → Account, token mode).
*Ways to contact you* (`ContactsCard.tsx`): email addresses and phones, added (Canvas sends something to confirm, which is
done in Canvas) and removed after a confirm; Canvas refuses to remove the school's own. *Canvas time zone and language*
(`RegionCard.tsx`): what Canvas uses on its own pages and in its emails; Courseline's language is separate. *Signature and
automatic reply* (`InboxCard.tsx`): hidden where the school has them off. The signature is also what Messages adds (see
[Messages](messages.md)). *Access tokens* (`TokensCard.tsx`): each with its last use and expiry, the one Courseline signs
in with marked (by its first five characters, all Canvas shows), deleted after a confirm; deleting that one signs out.

**More in Canvas** (Settings → Account, `pages/SettingsPage/CanvasLinks.tsx`): what stays in Canvas, as links.
*Help*: the school's Help menu where Canvas lets the student read it (`getHelpLinks`; "Ask your instructor a question"
opens a new message in Courseline, Canvas-only actions such as Report a problem are left out, `lib/helpLinks.ts`),
otherwise **Help in Canvas** (its menu has them). *QR code for the Canvas app* (`/profile/qr_mobile_login`, which signs
the Canvas Student app in where the school allows it). *ePortfolios* (`/dashboard/eportfolios`), also when the student
has none, since Canvas is where one is made; not where the school has them off.

**Course filter:** `selected === null` means "show everything". Once the user picks courses, courses added to Canvas
later stay hidden until re-selected (documented in the file).
