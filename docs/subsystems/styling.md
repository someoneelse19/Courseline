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
  `cardClass`, `MoveButtons`, `RemoveButton`, `BackLink`, `ExternalLabel`, `NewPill`) and icons from `components/icons.tsx`,
  so the same action looks the same on every screen. Secondary buttons are a gray fill, not an outline; text fields keep
  an outline (`border-control`).
- **Brand color is `accent-*`** (never `indigo`/`blue` directly).
- **Status colors** (`green`, `amber`, `red`, `blue` badges) carry meaning and are intentionally *not* tied to the
  accent. Always pair a status color with a text label.
- **Dark mode:** every colored class that is not a color role needs a `dark:` twin. Deliberate exceptions: the viewer's spreadsheet page is
  white in both modes (`bg-white text-black`, `color-scheme: light`), so a file's own colors read as they were made; and
  the text-entry editor's optional white page, which uses `.force-light` to switch every `dark:` style inside it off.
- **Layout rule:** only `Layout.tsx` adds outer page padding; pages and tabs must not. The exception is Messages
  (`/messages` and below), and the calendar on a phone: `Layout` gives it no padding and no page scroll (`fullBleed`), because its list and thread
  panes scroll on their own.
- **Even padding in a card:** what is seen sits the same distance from all four edges (`p-4`). Rows have padding of
  their own, so a list inside a card takes `rowsClass(2 | 2.5 | 3)` (the rows' `py-`), which takes it off at the list's
  ends; a ghost button that ends a card takes `ghostEndClass`, so its text lines up with the text above.
  The same for a round icon button at the start of a row (the composer's attach or formatting button): it is pulled out
  by its inner space (`-ml-2.5`), so the icon is as far from the edge as the Send button at the other end. A row or
  wrapper that is there only for buttons is not drawn when it has none: its margin alone would make one edge deeper.
  `Spinner` is centred in the space it fills, with the same room above and below it (`py-6`), so the box it is in
  needs nothing more around it.
- Responsive: mobile-first; the sidebar is a drawer below `md`. Full-height frames use `h-dvh`/`min-h-dvh` (the
  height that is really visible on a phone, with Safari's toolbars), never `h-screen` or `vh`.
- **Phones and tablets** (the rules at the end of `index.css`, outside every layer so they beat utilities): on a touch
  screen (`pointer: coarse`) every field you type into or pick from is 16 px, because iOS zooms the page in when a field
  with smaller text is tapped; a double tap does not zoom (pinching still does); and `html`, `body` and `Layout`'s
  `<main>` never scroll sideways. Something too wide scrolls inside its own box (a tab bar, `.canvas-html`), or loses
  columns on a phone: the grades and people tables move the status and the role under the name below `sm`.
  `npm run visual -- --phone` lists what is wider than a 320 or 390 px phone and any field under 16 px.
- What a phone does its own way (screens, files, the keyboard, the calendar) is in [Phones](phones.md).
- **Scroll areas keep their scroll:** `index.css` gives every vertically scrolling element (`overflow-auto`,
  `overflow-y-auto`, `overflow-y-scroll`) and every `textarea` `overscroll-behavior-y: contain`, so reaching the end of
  a field or panel does not start scrolling the page behind it.
