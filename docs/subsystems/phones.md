# Phones

What the app does differently below Tailwind's `md` (`usePhone()`, or `md:` classes where only the look changes).

- **Screens, not folded rows.** Grades rows, announcements, discussions and a page linked from another page open a
  screen of their own. `useScrollMemory` starts each at its top and returns to the old place on Back (on a computer too).
- **Pages** shows its sections open, as on a computer. The button under them leaves only their names, each with a handle
  to drag it by (`SectionOrder`); `PullDown` ignores a touch on a handle (`data-drag-handle`).
- **Icons for actions**, with the name in `aria-label` and `title`. A conversation's actions are in one "…" menu.
  Settings' "Open in Canvas" is only its icon, so the card's title keeps the row.
- **All assignments** gives each row's course a line of its own: beside the date it was cut to a few letters.
- **Tabs** (`TabBar`) fade at an end that has more. **Search fields** (`PullDown`) come out when the page is pulled down
  at its top, or on focus.
- **Grades** opens on the grade card, with links to Work status, Grade over time and Assignments, each a screen
  (`?view=`, `GradeLinks.tsx`; ignored once the screen is wide). It has no what-if scores and picks its filter from a menu.
  A submitted **assignment** shows the submission,
  the feedback, the instructions and then handing in again.

## Turning the phone

Sideways, most phones are wider than `md`, so `usePhone()` flips while the student may be typing. What has a form in it
must be the same element in both layouts, or React builds it again, empty: `CourseLayout` gives the tab a fixed `key`,
and `AssignmentDetailPage` keeps its two columns and reorders the cards with CSS (`max-md:contents`, `order`; a screen
reader still reads the instructions first). `CalendarPage` keeps the calendar a form is open in until the form closes.
Tests turn the screen with `test/phoneScreen.ts`. A `Sheet` with something typed in it asks before it closes.

## The keyboard and the home screen

On iOS the keyboard covers the page without making it smaller, and to show the field iOS moves the visible part of the
page down (`visualViewport.offsetTop`) without scrolling it: `position: fixed` stays behind, off the screen, and
`window.scrollTo` changes nothing. So `lib/viewport.ts` puts the app's frame where the visible part is: `--app-top` and
`--app-height`, used by `.app-shell`, overlays and sheets. Anything new that is fixed to the top of a phone needs both.
`--safe-bottom` is the room for the home bar, 0 while the keyboard is up.

iOS knows where the keyboard ends at once but slides the page there (about 210 ms opening, 320 ms closing, measured
on an iPhone recording), so while the keyboard comes or goes `data-viewport-moving` on `<html>` makes the frame,
`--safe-bottom` and what is marked `data-follows-viewport` (sheets, overlays) slide on the same curves (index.css).
Closing starts when the field loses its focus, about 50 ms before iOS reports it. The page hears of each slide
late (some 12 ms opening, 44 ms closing, from a second recording), so each starts that far into its curve. Something new that follows
`--app-top` or `--app-height` needs `data-follows-viewport`, or it jumps while the rest slides.

Better still is no slide: a box marked `data-keyboard-still` (the message, discussion reply and assignment reply
boxes) and tapped on iOS is focused again with `preventScroll` right after the tap (`lib/stillFocus.ts`), so iOS only
makes the visible part shorter and nothing above the box moves. It goes through a spare, invisible field, so the
box's blur handlers run: mark only boxes whose blur does nothing that matters. If iOS slides anyway, what follows
still keeps the frame with it.

While the keyboard is up iOS also lets a finger drag the visible part of the page, and the frame with it (a third
recording: up to 100 px down, black above the header, then a spring back). `touch-action: none` on the frame stops at
the nearest scroll area, and one with nothing left to scroll that way (a conversation with one message) hands the drag
to the page. So `lib/keyboardDrag.ts` cancels a one-finger drag, while the keyboard is up, unless something under the
finger can still scroll that way (`scrollsUnder`). A finger on a field or editable text (`inEditable`: inputs,
textareas, the Tiptap editor) is left alone, for the caret, selection handles and a long draft. A new area that
scrolls is found by its `overflow` and needs nothing.

The bar iOS puts above the keyboard (up and down arrows, ✓) cannot be turned off from a web page or a home-screen
app: only native apps can. One report (Sep 2026, unconfirmed) says it comes from a `<form>` around the field, so the
conversation box, the discussion reply and the assignment reply are not in one (Enter and Send work without it). If
the bar still shows there on a phone, that report is wrong, and nothing else can be done about it.

To try once the phone is on iOS 27.3 or later (the readout shows the version): Safari 27.3 (Dec 14, 2026) added
`interactive-widget=resizes-content` to the viewport meta tag, which makes iOS shrink the layout above the keyboard
itself, so there would be nothing to keep in step. Apple does not say whether iOS still slides the page with it,
whether the resize is animated, or whether it applies to home-screen apps; keep `lib/viewport.ts` as the fallback for
older iOS. A sticky header or a fixed frame that only pads its bottom does not help: iOS slides them off the screen too.

No browser here shows a real keyboard. To see what a phone does, tap "Courseline" in the header five times: a readout
(`components/ViewportReadout.tsx`) shows the heights and offsets, to screenshot with the keyboard open.

Opened from the home screen, iOS fades the top of the page unless something fixed or sticky, opaque and at least 90%
of the width is there: that is why `Header` is `sticky top-0` with a solid background. Do not make it translucent.

## A file as a screen

`FileViewerContext` puts the open file in the history entry's `state.file`, so Back closes it, and `FilePage` draws it over
`<main>` under the course's name and tabs. `PagePanel` has the bars: back, name and download; zoom and page; the sheets
of a workbook. `usePinchZoom` stretches the document while two fingers move and draws it at the new zoom once they lift (the number in the bar follows them all along);
the page's own zoom is off there, so the bars keep their size.

## The calendar (`components/PhoneCalendar/`)

After the iPhone's: years, months and a day one inside another, edge to edge. The place is in the address, so Back goes
out one step. It shares `useCalendarRange`, `lib/calendarLayout.ts` and `lib/calendarFilter.ts` with the desktop one.

| File | What it is |
| --- | --- |
| `index.tsx` | The place in the address, the bars, and which screen or sheet is open |
| `CalendarContext.ts` | What every part needs; `useMonthItems(month)`: data is asked for one calendar month at a time, so views share it |
| `MonthView.tsx` | Months scrolled without end (only those near are drawn, and one scrolled past asks for nothing): Compact, Details, or List with the day's items below; pinching goes between the first two |
| `YearView.tsx`, `ListView.tsx`, `SearchView.tsx` | Small months; every day with something on it; a search half a year each way |
| `DayView.tsx`, `Timeline.tsx` | One or two days by the hour. Work due and notes are in the strip on top. Pinch for taller hours; hold a free hour to add an event. Two days are as on the iPhone (`DaysTimeline`): the hours stay at the left and the days move a day at a time, so any two days in a row can be shown; a tapped day of the week comes first |
| `Pager.tsx` | Pages side by side, moved by its own touch handling: days and weeks. A swipe counts when the finger lifts, so quick ones in a row all count (the browser's snapping loses them). With `visible` 2 (two days), a swipe turns as many days as it went over (`swipeEnd`: at least one for a flick, at most two), and the caller lays out the strips (`strips`, `data-strip`) that move together |
| `DetailView.tsx`, `EventSheet.tsx`, `CalendarSheets.tsx` | An event's or note's screen; adding or changing one; which calendars show, and undated work and sign-ups |
