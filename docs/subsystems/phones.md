# Phones

What the app does differently below Tailwind's `md` (`usePhone()`, or `md:` classes where only the look changes).

- **Screens, not folded rows.** Grades rows, announcements, discussions and a page linked from another page open a
  screen of their own. `useScrollMemory` starts each at its top and returns to the old place on Back (on a computer too).
- **Pages** shows its sections open, as on a computer. The button under them leaves only their names, each with a handle
  to drag it by (`SectionOrder`); `PullDown` ignores a touch on a handle (`data-drag-handle`).
- **Settings → Courses:** a row of the order list keeps its handle, icon and pencil, and its two arrows are in what the pencil
  opens, so the name has the row's width. An arrow keeps the focus after a move, also at either end (`MoveButtons`, `keepFocus`), and its
  place on the screen, for a second tap (`holdInPlace`); where the page cannot
  scroll, a tap in the same spot counts as the same arrow for a moment.
- **A quiz with an end** keeps the time left, and a button to the question list and Submit, in a line that sticks under
  the course tabs (`QuizAttempt.tsx`; below `lg`, so on an upright tablet too). What is jumped to stops under it (`JUMP_ROOM`).
- **The page's title is in the top bar**, where a computer has "Courseline" (`context/BarContext.tsx`), so a page starts
  with what it has to say. "Courseline" is at the top of the menu instead.
  - In the bar: the title of a page the sidebar opens (`PageTitle`), and a course's name and grade (`CourseTitle`: a long
    name is cut, never the grade). The page still draws its title, inside `BarTitle`, so it comes and goes with it.
  - In the page: the name of what is inside those (an assignment, a post, a folder, a group, a community), with its way
    back, and an open conversation. The bar then says the part of the app (`barName` in `Header.tsx`), as it does while a
    page loads, and "Courseline" over the calendar, which has its own title just below. That is never an `<h1>`: a page has one.
    The calendar's is the month, the day or the event; its year, list and search, and an event
    that is loading or gone, have one for screen readers only.
  - A course that is loading or failed is named as in the sidebar.
  - A page's main buttons, one or two, can go in the bar too (`BarAction`: New group; My files' + and Open in Canvas; the filter and New
    message of Messages, while its list is shown). Only buttons:
    turning the phone draws them anew, so a form they open stays in the page.
  - A course's tabs start right under the bar, where they stick.
  - **Log out** is not in the bar but at the end of the menu, under Settings, and always asks first (`LogoutButton`).
- **The way back is an arrow on the title's line** (`BackRow`), named for a screen reader by where it goes: the screen the
  student came from, as everywhere. It can be tapped 44 px high and wide. With no title to stand beside (loading, an
  error, a Grades screen) `BackLink` keeps its words.
- **Icons for actions**, with the name in `aria-label` and `title`. A conversation's actions are in one "…" menu,
  and so are a community's (in its banner, with the way back; `Action` in `CommunityPage.tsx`).
  Settings' "Open in Canvas" is only its icon, so the card's title keeps the row.
- **All assignments** gives each row's course a line of its own: beside the date it was cut to a few letters.
- **People** has no title nor count (the tab and Everyone say them), and its one heading is for a screen reader. The roles
  are a dropdown on the line of the People / Groups switch.
- **No line over the content for one small control.** It goes on a title's line (the grading period on the grade card's)
  or after the content, which starts right under the tabs: the order of the Pages tab, New page and New discussion in
  words (`EndButton`), the order of discussions, the Files menu, and the storage used in My files.
- **Short cards.** 16 px between cards (`stackClass`), 24 from `md` up. A dashboard course with nothing due is one line
  and its ring; Course summary is a list, not a table; a quiz's facts are one wrapping line; the reply boxes have shorter
  words for the empty box on the narrowest phones (`hint` of `Composer`), so it stays one line high. There,
  what is new in a post's row follows the date (`useSmallPhone`); beside the title it took a line of its own.
- **Tabs** (`TabBar`) fade at an end that has more. **Search fields** (`PullDown`) come out when the page is pulled down
  at its top, or on focus.
- **Grades** opens on the grade card, with links to Work status, Grade over time and Assignments, each a screen
  (`?view=`, `GradeLinks.tsx`; ignored once the screen is wide), with the way back and the grading
  period on one line. The table's headings are for a screen reader only.
  It has no what-if scores and picks its filter from a dropdown (a sheet).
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

`offsetTop` also changes when a finger pulls a page past its end, with or without the keyboard (a short conversation,
where nothing scrolls): negative going down, positive going up. iOS then keeps `position: fixed` where it is on the screen, so
the frame must not follow: it went down as the finger went up, up to 142 px, black above it (a recording, iOS 27.2, Dec
24, 2026). `visibleArea` follows no further than the page can slide, its height less the visible height.

iOS knows where the keyboard ends at once but slides the page there (about 250 ms opening, 300 ms closing, measured
on iPhone recordings), so while the keyboard comes or goes `data-viewport-moving` on `<html>` makes the frame,
`--safe-bottom` and what is marked `data-follows-viewport` (sheets, overlays) slide on the same curves (index.css).
Closing starts when the field loses its focus, which is when iOS starts sliding back, 50-70 ms before iOS reports it.
Opening, iOS starts sliding about 80 ms after the focus arrives and reports it some 20 ms later. What the page changes
reaches the screen about 45 ms later, so each slide starts that far into iOS's curve (-42 ms opening, -37 ms closing),
fitted to two recordings with the five-tap readout open (iOS 27.2). The first 2 or 3 frames still trail iOS. Something new that follows
`--app-top` or `--app-height` needs `data-follows-viewport`, or it jumps while the rest slides.

While the keyboard is up iOS also lets a finger drag the visible part of the page, and the frame with it (a third
recording: up to 100 px down, black above the header, then a spring back). `touch-action: none` on the frame stops at
the nearest scroll area, and one with nothing left to scroll that way (a conversation with one message) hands the drag
to the page. So `lib/keyboardDrag.ts` cancels a one-finger drag, while the keyboard is up, unless something under the
finger can still scroll that way (`scrollsUnder`). A finger on a field or editable text (`inEditable`: inputs,
textareas, the Tiptap editor) is left alone, for the caret, selection handles and a long draft. A new area that
scrolls is found by its `overflow` and needs nothing.

The bar iOS puts above the keyboard (up and down arrows, ✓) cannot be turned off from a web page or a home-screen
app, only by native apps. Tried and dropped, on iOS 27.2 (a recording, Dec 23, 2026):
- No `<form>` around the message box (one report said the bar comes from the form): the bar still showed.
- Focusing the tapped box again with `preventScroll`, through a spare field, so that iOS would not slide the page
  (react-native-keyboard-controller does this, tested on iOS 27.3): iOS still slid, and closing got worse, the frame
  up to 150 px above the top for 0.3 s, as iOS started sliding back later than usual.

So for text fields iOS is kept from sliding at all (`lib/quietFocus.ts`, on iPhone and iPad only).
WebKit centers a focused field above the keyboard, even one already in view, but not while the field's text is
transparent. Every field one types in is therefore transparent from the moment it gets the focus until it is above the
keyboard, some 300 ms, with an inert copy drawn in its place. `offsetTop` then stays 0 and only the frame's bottom moves. On a recording (iOS 27.2, Dec 24, 2026) the header
did not move by a pixel, opening or closing, against some 20 px and off the screen without it on the same build.
- The text always comes back: 150 ms at least, 300 ms if no keyboard comes (a hardware one), 700 ms at most, and at once
  on blur, when the page is hidden and when the box goes away.
- iOS no longer brings the field into view either, so in a page that scrolls `rideUp` scrolls it up with the frame's edge.
  What scrolls itself is marked `data-rides-itself` and left alone: the reply box of an announcement or discussion
  (`hooks/useCardBox.ts`). There the whole Replies card comes over the keyboard, heading to end, a part of the way with
  each frame. A card too tall for that has its box stuck over the replies, and moves only while its heading is still
  under the tabs, or to keep its end in view. Whether it fits is decided on the frame's final height, so the box changes once.
  **Reply** on a message focuses that box with `preventScroll`, or the browser jumps to it in one frame; without a keyboard
  coming (a computer) the hook then scrolls the card into view.
- Only the looks change: the value, the events, the selection, the label and the form are left alone, so nothing typed is
  lost or sent twice (a quiz answer is saved as usual). The copy stands outside the field's `<label>` and in no form.
- It is one rule for the whole app (`isQuiet`), so a new field needs nothing: every textarea, and inputs of type text,
  search, email, tel, url and number. A new dialog must follow the keyboard (`data-follows-viewport`) or scroll in
  something that does, as iOS will not bring its fields up.
- Left to iOS: read-only fields, passwords and the other fields of their form (iOS may fill them in), dates and times,
  the code viewer, and the rich text editor with its menus (`data-own-focus`). Those can still make iOS
  slide, and `lib/viewport.ts` follows it with the curves above; it also does if this ever stops working.

This relies on how WebKit behaves, seen on iOS 27.2, not on anything promised. Check it again on iOS 27.3 or later (the
readout shows the version): Safari 27.3 (Dec 14, 2026) added `interactive-widget=resizes-content`, which `index.html`
already asks for, so iOS shrinks the layout itself. With a box focused and then left, look in the readout for:
- `offTop` still 0 with the keyboard up, and the header still;
- `inner` and `client` back at their full height once the keyboard has gone (another project saw them stay small; then
  ask for `resizes-visual` on iOS before the first layout);
- `kb 1` while the keyboard is up: `viewport.ts` compares with the tallest height seen, so it should still tell.
A sticky header or a fixed frame that only pads its bottom does not help: iOS slides them off the screen too.

No browser here shows a real keyboard. To see what a phone does, tap the title in the header five times: a readout
(`components/ViewportReadout.tsx`) shows the heights and offsets, to screenshot with the keyboard open. Its last line
is a timeline (ms since it opened) of iOS's height and offset next to the frame's `--app-top`, and of the focus coming
and going (IN / OUT), and of `quietFocus.ts` (HIDE / SHOW): left open during a screen recording, it shows when iOS moves compared with the frame.

Opened from the home screen, iOS fades the top of the page unless something fixed or sticky, opaque and at least 90%
of the width is there: that is why `Header` is `sticky top-0` with a solid background. Do not make it translucent.

## A file as a screen

`FileViewerContext` puts the open file in the history entry's `state.file`, so Back closes it, and `FilePage` draws it over
`<main>` under the course's tabs. `PagePanel` has the bars: back, name and download; zoom and page; the sheets
of a workbook. `usePinchZoom` stretches the document while two fingers move and draws it at the new zoom once they lift (the number in the bar follows them all along);
the page's own zoom is off there, so the bars keep their size.

## The calendar (`components/PhoneCalendar/`)

After the iPhone's: years, months and a day one inside another, edge to edge. The place is in the address, so Back goes
out one step. Today is in the student's accent color, not the iPhone's red (the line at the time now stays red); how it,
the day on screen and two days on screen are marked is in [styling](styling.md). It shares `useCalendarRange`, `lib/calendarLayout.ts`, `lib/calendarFilter.ts`, the
search (`Calendar/useCalendarSearch.ts`) and whether submitted work shows (`options.ts`) with the desktop one. List and Two days are only here, Week only there.

| File | What it is |
| --- | --- |
| `index.tsx` | The place in the address, the bars, and which screen or sheet is open |
| `CalendarContext.ts` | What every part needs; `useMonthItems(month)`: data is asked for one calendar month at a time, so views share it |
| `MonthView.tsx` | Months scrolled without end (only those near are drawn, and one scrolled past asks for nothing): Compact, Details, or List with the day's items below; pinching goes between the first two |
| `YearView.tsx`, `ListView.tsx`, `SearchView.tsx` | Small months; every day with something on it; a search half a year each way |
| `DayView.tsx`, `Timeline.tsx` | One or two days by the hour. Work due and notes are in the strip on top. Pinch for taller hours; hold a free hour to add an event. Two days are as on the iPhone (`DaysTimeline`): the hours stay at the left and the days move a day at a time, so any two days in a row can be shown; a tapped day of the week comes first |
| `Pager.tsx` | Pages side by side, moved by its own touch handling: days and weeks. A swipe counts when the finger lifts, so quick ones in a row all count (the browser's snapping loses them). With `visible` 2 (two days), a swipe turns as many days as it went over (`swipeEnd`: at least one for a flick, at most two), and the caller lays out the strips (`strips`, `data-strip`) that move together |
| `DetailView.tsx`, `EventSheet.tsx`, `CalendarSheets.tsx` | An event's or note's screen; adding or changing one; which calendars show (with the names and headings of the computer's list), and undated work and sign-ups |
