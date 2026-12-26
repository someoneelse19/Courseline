# Styling system

- **Tailwind 4 only**, no CSS modules. Everything global lives in `src/index.css`. Tailwind scans only `index.html` and
  `src/**/*.{ts,tsx}` (the `@source` lines), so write **complete class names** in source; names assembled from pieces
  (`` `bg-${color}-600` ``) are never generated.
- **Tailwind 4 differences worth knowing** (the project migrated from 3): borders default to `currentColor`, so always give
  a border its color (`border border-separator`); utilities were renamed (`shadow-sm`→`shadow-xs`, `shadow`→`shadow-sm`,
  `rounded`→`rounded-sm`, `outline-none`→`outline-hidden`); buttons no longer get a pointer cursor and placeholders no longer
  get a gray color, so small rules in `@layer base` restore both (and draw one accent focus ring for everything).
  `@apply` only works inside `src/index.css`.
- **Grays are the color roles**, not a scale: `bg-page`, `bg-surface`, `bg-surface-2`, `bg-fill`, `bg-fill-strong`,
  `border-separator`, `border-edge`, `border-control`, `text-label`, `text-muted`, `text-faint` (see 6.6). They carry
  their own dark values, so they need no `dark:` twin. Do not reach for `neutral-*` (or `slate`/`gray`/`zinc`) in the
  interface; the only `neutral-*` left are paper renderings that stay light in both themes. The UI is deliberately
  color-neutral so the accent is the only brand color.
- **Controls come from `components/ui.tsx`** (`buttonClass`, `iconButtonClass`, `fieldClass`, `tabClass`, `pillClass`,
  `cardClass`, `MoveButtons`, `RemoveButton`, `BackLink`, `BackRow`, `ExternalLabel`, `NewPill`) and icons from `components/icons.tsx`,
  so the same action looks the same on every screen. Secondary buttons are a gray fill, not an outline; text fields and
  dropdowns keep an outline (`border-control`).
- **A box to write to someone is `Composer`** (`components/Composer.tsx`): attach, the text (Shift+Enter sends, Enter is a new line) and Send, whether
  it is a message, a reply in a discussion, a comment on a submission or on a peer review. What else a place offers goes
  below it (the signature, **Send to the whole group**). A field of a form (a rubric comment, a signature) stays a `fieldClass` text box.
- **Brand color is `accent-*`** (never `indigo`/`blue` directly).
- **The calendar's marks** are three (`components/Calendar/dayMark.ts`), on phone and computer, and never differ by color
  alone, as black or gray can be the accent:
  - *The clicked day* is a filled circle in the text's color. Only a click makes one (`lib/calendarPlace.ts`), and it lasts
    until the calendar moves: a swipe, an arrow and Today leave none, and another view keeps it. A single day on screen
    (Day, the phone's one day) counts as clicked, as it is the one being read.
  - *Today* has the accent: filled while no day is clicked (`TODAY_ALONE`), a ring while another day is, and filled with a
    ring inside when it is the clicked day (in dark mode the light accent, as a dark one is lost on the black page).
  - *Days on screen together* have one gray band behind them (`DAYS_BAND`), never the accent: the week in the small month,
    the phone's two days. With high contrast it has an outline. A month or a year has no band.
  The small month beside the calendar marks its dimmed days too; the Year view does not, or a day would be marked twice. A
  week over two months is named after the one most of its days are in.
- **Status colors** (`green`, `amber`, `red`, `blue` badges) carry meaning and are intentionally *not* tied to the
  accent. Always pair a status color with a text label.
- **Dark mode:** every colored class that is not a color role needs a `dark:` twin. Deliberate exceptions: the viewer's spreadsheet page is
  white in both modes (`bg-white text-black`, `color-scheme: light`), so a file's own colors read as they were made; and
  the text-entry editor's optional white page, which uses `.force-light` to switch every `dark:` style inside it off.
- **Messages** fills the screen with its two panes instead of cards (`MessagesPage.tsx`; a list row has the list's color too,
  `SwipeRow.tsx`, as it covers its swipe buttons). In dark mode the list, a conversation, New message, Forward and Add people
  have the page's black (`dark:bg-page`) like every other page, down through the message bar, so on a phone they run into the
  black iOS shows around the bar above the keyboard. The headers, the list's title row and the fields are `bg-surface`;
  received bubbles are `bg-surface-2` (`ChatBubbles`' `onPage`), as `bg-fill` over black is the same shade as a file card
  inside the bubble. In light mode all of it is white on a phone; from `md` the list is gray and the conversation white.
  Under 810 px (`panes:`, a breakpoint in `index.css`) the two are not side by side, and up to 960 px (`roomy:`) the list
  is narrower: see [Messages](messages.md).
- **Layout rule:** only `Layout.tsx` adds outer page padding; pages and tabs must not. The exception is Messages
  (`/messages` and below), and the calendar on a phone: `Layout` gives it no padding and no page scroll (`fullBleed`), because its list and thread
  panes scroll on their own. A card shown instead of that calendar (an error, no courses) brings the `p-4` itself.
- **Even padding in a card:** what is seen sits the same distance from all four edges (`p-4`). Rows have padding of
  their own, so a list inside a card takes `rowsClass(2 | 2.5 | 3)` (the rows' `py-`), which takes it off at the list's
  ends; a ghost button that ends a card takes `ghostEndClass`, so its text lines up with the text above.
  The same for a round icon button at the start of a row (the composer's attach or formatting button): it is pulled out
  by its inner space (`-ml-2.5`), so the icon is as far from the edge as the Send button at the other end. A row or
  wrapper that is there only for buttons is not drawn when it has none: its margin alone would make one edge deeper.
  `Spinner` is centred in the space it fills, with the same room above and below it (`py-6`), so the box it is in
  needs nothing more around it.
- **Between cards** there are 24 px, 16 on a phone: `stackClass` (`ui.tsx`), or `gap-4 md:gap-6` in a grid of columns.
- **An explanation under a card's title** says what the student needs to choose, in one or two short sentences: not what the controls
  already show, nor that a setting is kept in this browser (Settings, General, Export says it once for all). One kept in Canvas says so.
- **Checkboxes and switches:** `index.css` draws every checkbox and radio button (16 px, the accent color), so give one no
  size or color of its own; at most `mt-0.5` beside text of several lines. A setting that is on or off and changes at once
  is `components/Switch.tsx`, at the right end of its row, and so is on/off in a phone's sheet. What is part of a form, or
  picked from a list, is a checkbox.
- **What folds open** is a `<details>` with `FoldTitle` (`ui.tsx`) as its title, so it has the app's arrow, never the
  browser's black triangle. A title with more to it draws its own `<summary>` with `Disclosure` in it.
- **How many** there are, beside a name, is `Count` (`ui.tsx`): "Undated · 3", muted; a filter pill writes the same in its own color.
  Not "(3)", but for the words of a button ("Show all (12)").
- **Choosing a view** of the same things (By date or By unit, People or Groups, Pending, Missing or Done, Event or Note) is
  `components/Segmented.tsx`, in a gray track. Pills (`pillClass`) only filter a list; underlined tabs (`TabBar`) are the
  parts of a page.
- **Buttons that add something** are `components/AddButton.tsx`: blue as a page's main action, gray (`inCard`) in a card's
  title row, round with only an icon on a phone (`inNarrowList`: in Messages' list on an upright tablet too). Two kinds of thing (My files' Upload files and New folder)
  are two buttons with words, and on a phone one + with both in a menu (`menu`, `components/Menu.tsx`).
- **"Open in Canvas"** is `components/OpenInCanvas.tsx`: a gray button in a page's title row (`button`), only its icon on a
  phone; a small link in a card. Blue only when Canvas is the only way to hand in ("Submit in Canvas").
- **Tap sizes:** at least 36 px on a touch screen. An icon button (`iconButtonClass`) is that size whatever its `size`; buttons and
  pills (`buttonClass`, `pillClass`) keep their look and take taps a little above and below; a `Segmented` choice grows to 36 px, as its track would cut
  that off. A small control that cannot grow
  takes `tapAreaClass`. The name that opens a list's row (a file, a unit item, a person) takes `rowLinkClass`, so a tap
  anywhere on the row opens it: the row is `relative`, and any other link or button in it comes after the name and is
  `relative` too, to keep its own taps. In a table the first cell is the `relative` one (Safari ignores it on a `tr`),
  and the row's `onClick` opens it from the others (`CoursePeoplePage.tsx`).
- **A search field** is `components/SearchField.tsx`: a magnifier, and "Search" and what is searched, without dots (`short`:
  only "Search" to see where the rest would be cut, as in Messages' narrow list). With
  its results in a panel under it, `SearchBox`. On a touch screen it is 44 px high, as a dropdown is (`touchFieldClass`).
- **Links** in text or a card, and small buttons that read as one ("Show more"), are `linkClass`: accent 600, underlined on
  hover, in no other shade. A name that opens its page keeps the text's color and underlines on hover; a link in a status box
  or a message bubble takes that box's color, always underlined.
- Responsive: mobile-first; the sidebar is a drawer below `md`. Closed, the drawer is `inert`; open, it has the focus, the page behind it is
  `inert`, and Escape closes it and gives the focus to the menu button (`useDrawer` in `Sidebar.tsx`). Full-height frames use `h-dvh`/`min-h-dvh` (the
  height that is really visible on a phone, with Safari's toolbars), never `h-screen` or `vh`.
- **Phones and tablets** (the rules at the end of `index.css`, outside every layer so they beat utilities): on a touch
  screen (`pointer: coarse`) every field you type into is 16 px, because iOS zooms the page in when a field
  with smaller text is tapped; a double tap does not zoom (pinching still does); and `html`, `body` and `Layout`'s
  `<main>` never scroll sideways. Something too wide scrolls inside its own box (a tab bar, `.canvas-html`), or loses
  columns on a phone: the grades and people tables move the status and the role under the name below `sm`. The grades
  table does so again from `md` to `lg`, where the sidebar leaves it little room, with the due date too.
  `npm run visual -- --phone` lists what is wider than a 320 or 390 px phone and any field under 16 px.
- **A tablet is a computer with less width, not a big phone.** Its version is closer to the desktop one than to the
  phone's: keep the desktop layout and adapt it only for touch (bigger controls, nothing that shows only on hover) and for
  less width. With the sidebar open a page has about 480 px at 768 and 736 px at 1024, so look at both, in Spanish too.
  - *Two columns* are `columnsClass` and `mainColumnClass` (`ui.tsx`): thirds from `xl`; from `lg` to `xl` the narrow one is
    20rem, as a third is too little for a form or a reply box. Below `lg`, one column.
  - *What shows on hover* always shows on touch (`pointer-coarse:opacity-100`), as the pencil in Settings, Courses.
  - *A post's row* below `lg` has what is new at the end of the title's line and the date under it: one line has no room.
  - *Turned, or in split view*, what floats is placed again: the calendar's `Popover` does it on `resize` and stays inside
    the window, with its text and focus.
- What a phone does its own way (screens, files, the keyboard, the calendar) is in [Phones](phones.md).
- **Scroll areas keep their scroll:** `index.css` gives every vertically scrolling element (`overflow-auto`,
  `overflow-y-auto`, `overflow-y-scroll`) and every `textarea` `overscroll-behavior-y: contain`, so reaching the end of
  a field or panel does not start scrolling the page behind it.

## Buttons that end a form or a dialog

`actionsClass` (`components/ui.tsx`) is their row, in a dialog and in a page alike: at the right, Cancel first and the
main button last. Delete beside Edit is `remove` (gray with red words); red-filled `danger` is only for the question's answer. Cancel is always `secondary` (gray), the same size as the main button, never `ghost`. A form with
only a main button has it at the right too; something said beside it (a hint, "Saved in Canvas.") takes `mr-auto`. The
buttons of a page's title row, and a full-width button (signing in, starting a quiz), are not part of this.

## Asking first

Before anything is deleted, given up or discarded, ask with `components/Question.tsx`, never `window.confirm` or a question
built into the page:

```tsx
if (!(await ask({ text: t('Delete this reply? This cannot be undone.'), action: t('Delete') }))) return;
```

- `text` is the whole question: what goes, and whether it can come back. `action` is the red button and the title. `cancel`
  replaces "Cancel" where that could be taken for the action ("Cancel booking" / "Keep it"). `safe` makes the button the
  accent color, for a question that loses nothing (reserving a place).
- `askWhich` has several ways to go on (which events of a series). `discardFirst(typed, leave)` leaves at once when nothing
  was typed and asks "Discard what you typed?" otherwise; `Sheet`, `Popover`, `RichTextOverlay` and
  the Cancel button of every form with a text field use it, and the text is then forgotten. An attached file counts as typed. While what was typed is being
  sent, none of them asks or closes (the question would outlive the form): disable the button, or make the form `inert`. Leaving the
  page asks nothing; the editors and forms keep the text ([Text left unsaved](routing.md#text-left-unsaved)).
- It is over everything, a file or another dialog included. Cancel has the focus, so Enter alone deletes nothing; Escape,
  Close and a click outside are a no, and close only the question. So is leaving the page (Back, a swipe, any other change of
  address, signing out): nothing asked there may still be answered on the next one. Any other dialog drawn outside its page, or
  by a page that Back can stay within, closes with `useWentBack` (`lib/pageLeft.ts`); a sheet or popover with something
  typed in it stays open then, with the text. Tab goes round its buttons (`lib/keepFocus.ts`, the tour's too). It needs no provider. In tests: `test/question.ts`.
- What went wrong afterwards is shown in the page. No question where there is an Undo instead (a conversation deleted from
  the list) or where nothing is lost (a file taken out of a message not sent yet).

## Motion

What opens over the page moves in, and out the same way. `index.css` has the only durations, `--motion-dialog` (200 ms) and
`--motion-menu` (150 ms), and one curve, `--motion-ease`; all of it is 0 when the system asks for reduced motion.

- A dialog fades in and its panel rises a little: `Overlay` does it (`animate-dialog`), so use `Overlay` for every dialog.
- A menu or a small panel grows from what opened it: `animate-menu`, with the corner it grows from (`origin-top-right`).
- To leave with motion, call `useLeaveMotion(ref, 'dialog' | 'menu')` (`lib/leaveMotion.ts`) with a ref on the element that
  has the class. The component still goes at once, and only its picture stays to fade, so no tap, focus or keyboard waits.
- Animate only `opacity`, `translate` and `scale`. A sheet slides up from the bottom (`animate-sheet`) and
  down again, from where the finger let go when it was pulled (`useLeaveMotion(ref, 'sheet')`, as long as a dialog).

## The same thing on every page

- **One word for one thing**, in each language. Handing work in is "Submit" ("Entregar" in Spanish and Portuguese, and what
  was handed in is "entrega"; "Enviar" is for messages, reviews and files). A grade is "Calificación" in Spanish, never "Nota", and
  "Nota" in Portuguese; the score of one assignment is "Puntuación" in Spanish. "Nota" is read as a grade in both, so a calendar note is
  "Recordatorio" / "Lembrete"; a discussion is "Foro" in Spanish. "All assignments" is only the list of every course.
- **Titles:** a page, course, group or community has `pageTitleClass` (`PageTitle`); one thing inside it (an assignment, a
  discussion, a quiz, a page) has `itemTitleClass`. Messages' title is smaller on a phone, where it shares a row with buttons.
  On a phone the first kind is in the top bar, a course's too ([phones](phones.md)).
  The first kind is the page's one `<h1>`, and the second an `<h2>` under a course's; in a group or a community, whose own
  name is not on the page, a post's title is the `<h1>` (`TopicPage`).
- **The top of a page:** Back above the title (`BackRow`; on a phone an arrow at the start of the title's line), then the title, then its actions as gray buttons (`buttonClass()`). A
  community also keeps a banner in its color, around its icon and title (on a phone, around the way back, the title and a "…" menu with its actions).
- **Rows:** posts are `Topic` and people have `PersonAvatar` and `MessagePersonLink` wherever they are listed (a course, a
  group, a community). A post's preview is cut by `previewText`, at a word. Finished work is
  faded in the assignment lists and the calendar, from the moment it is handed in (`isDone`); the Syllabus tab's summary
  marks it with a dot instead. In the assignment lists (by date and by unit) and the Grades table its name is as gray as its date
  (`FADED_NAME`) and lighter than the rest's medium weight, not the row at half opacity, which makes the date
  unreadable. The phone calendar's rows do the same for work handed in and for a past day (`ItemRow`); only the items
  in the calendars' month and week grids fade by opacity, on a computer only once their due date has passed (`isFaded`).
- **Dates:** when something is due is `formatDue` (day and time) everywhere, but for the Grades table on a window
  under 1024 px, which has no room for the time; `formatDay` is for days that have no time.
- **Nothing here:** a page with nothing to show says so in a card (`EmptyCard`); inside a card that is already there, `EmptyState`.
- **Something failed:** `ErrorMessage`; `FailedLine`, one plain line with Try again, for a small part of a screen whose rest is there; when it is all a page about one thing has to show, `LoadError`, with the way back above it. With `action` when it follows something the student did, so a screen reader says it at
  once (`role="alert"`); without it for what fails while a page loads. A list put together from several requests says
  "nothing" only when none of them failed (`loadFailure` in `lib/loadFailure.ts`: not what Canvas refuses or hides, which is
  just not there). The dashboard says it once when all it asks for fails for the same reason (`useDashboardFailure`;
  its cards then say nothing; it waits at most 3 s for a request that does not answer); a course's own failure is one line
  in its card, under what the last visit left there.

## Dropdowns

A choice from a list is `components/Select.tsx`, never a `<select>`, whose list each browser draws its own way:

```tsx
<Select label={t('Sort discussions')} value={order} onChange={setOrder} options={[{ value: 'newest', label: t('Newest first') }]} />
```

- `label` names it for screen readers and titles the phone's sheet (`title` says it shorter there), so give it even when the
  words are also beside it. An option's `short` is what the button says when the label is too long for it.
  Values are strings or numbers and keep their type; an empty choice is an option with the value `''`.
- `size` is the height of what it stands beside: `sm` in a card's header or a table, `md` in a toolbar, `lg` in a form of
  full-width fields (with `className="w-full"`). `inRow` is the gray one for a row of a phone's sheet.
- **On a phone** the list is a `Sheet`, over the sheet the button is in, if any. From 20 options on it has a search field.
  On any touch screen the button is at least 44 px high.
- **Elsewhere** the list opens under the button, or over it where there is more room, in the browser's top layer
  (`popover`), so nothing cuts it off. In a dialog it is drawn inside that dialog: the calendar's `Popover` closes on a
  press outside itself.
- **Keys:** the button is a `combobox` and the list a `listbox`, which has the focus while it is open. Its Escape does not
  reach the dialog around it. Picking fires an `input` event, as a `<select>` does, so a form that asks before it is
  discarded knows it was changed (`useTyped`).
- In tests, use `test/select.ts`.

- An option's `n` (how many it shows) and `mark` (a dot for something new) stand at its end: Grades' filter on a phone.

## Menus

What floats from a button is in `components/Menu.tsx`, so it has one look and one motion:

- `Menu`: actions ("…" on a conversation or a reply), or views with a tick on the one in use (the phone calendar). `at` is its
  button, or a point for a right click. Arrows move, and Escape, Tab or a tap outside close it. The page under it is covered,
  so that tap does nothing else.
- `FloatingLayer`: the box over the page that `Menu` and a dropdown's list are drawn in.
- `FloatingBox`: a panel with more in it, drawn where it is used, which closes itself: Messages' filter, search results,
  people to mention, the text editor's menus. It moves sideways to stay inside what would cut it off (a dialog, the window).
- `Tick` marks the choice in use in all of them. Never a colored row.
