# The Pages tab (`CoursePagesPage.tsx`)

Shows **modules and wiki pages as one list** of collapsible, reorderable cards, so a teacher's choice of structure is
invisible.

- Sections = every module (rendered with `UnitItems`, shared with the Files tab; one with no items, often a locked
  one, shows its lock note and "No items in this unit yet.") + every wiki page (rendered with `HtmlContent`).
- **Mastery paths** (Canvas's conditional release; token mode): an open unit with graded items (assignments,
  quizzes, discussions) asks for its items with `include[]=mastery_paths` (`getMasteryPaths`, `useMasteryPaths`,
  key `masteryPaths:<cid>:<mid>`; the units list cannot carry them). Under an item with paths, `MasteryPathRow`
  (`components/MasteryPath.tsx`, `pathState` / `pathOptions` in `lib/masteryPaths.ts`) says what comes next: waiting
  for the grade (`locked`); the sets to choose from, each with its assignments, and **Choose this path** (confirmed
  once, then `selectMasteryPath`: `POST …/items/:id/select_mastery_path` with `assignment_set_id`), after which the
  units, their paths and the assignment lists refresh (`changedByPath`); or the set chosen or given by the score.
  Unverified on the school's Canvas.
- Default order: modules first, then pages; the user's saved order (`courseline.pages.<courseId>`) wins.
- **Reordering.** Each section has a grip handle (`UiIcon` `grip`, a button) that is dragged with Pointer Events
  (mouse, pen or touch; `touch-none` so a finger drags rather than scrolls). A drag starts after 5px of movement; a
  line shows where the section will land (`DropLine`, from `rowState`). Alt+ArrowUp / Alt+ArrowDown on the focused
  handle moves it by one place. The small up/down buttons stay as the secondary way. All three end in the same
  `move(from, to)`, which saves `order` with `moveItem` (`hooks/useDragReorder.ts`). No drag handle when there is only
  one section. Dragging near the top or bottom of the page scrolls it (`edgeScroll`), faster closer to the edge;
  a section picked up there and pulled away does not scroll it.
  The drop line stays below the course's title and tabs. After a drop the page stays where it is (no scroll anchoring
  for that moment), and a card that would start under the tabs is scrolled to.
- **On a phone** the cards start open too, without the grip and arrows. Nothing stands over the first one: `Change the
  order` and New page come after the last. The first swaps them for a list of names (`components/SectionOrder.tsx`) to drag by a handle: the row follows the finger
  (`rowState(i).offset`), and Done stays at the bottom of the screen: while
  dragging, the list is only what shows between the tabs and its bar (`cover` in `useDragReorder`). A link to a page opens it as a screen (`?open=<key>`), so Back returns to the link.
- **Page discovery fallback chain** (`getPages` in `api/canvas/modules.ts`): the index is asked for bodies (`include[]=body`), so
  normally the whole tab is one request; pages that come back without a body (block-editor pages) are fetched one by
  one, and one that Canvas refuses on its own (not found, forbidden) is left out rather than failing the list. Many schools hide the Pages tab, which makes the `/pages` index fail (404 "disabled for this course") even
  though individual pages load. So: try the index; if it is refused, **discover slugs** from module items of type
  `Page` (`item.page_url`) plus links found in the course front page (both loaded in parallel; the front page itself is
  reused, not refetched), fetch each, and **de-duplicate** (different slugs can resolve to the same page).
- Either source may legitimately be unavailable; the tab only errors whole if both fail. When only one fails it shows
  that error above the list (with **Try again**), except a hidden Modules tab (not found / forbidden / unauthorized),
  which is expected.
- **Links between pages.** A link in a page to another page of the same course expands that page's card (and it stays
  expanded, saved like a click), scrolls to it and rings it for a moment. A link may use a page's old slug (the teacher
  renamed it; Canvas follows the old address, seen Nov 29, 2026 in Calculus: `group-project` →
  `group-project-numerical-methods`), so a slug not in the list is asked of Canvas (`getPage`, cached as
  `page:<id>:<slug>`) and matched by its current `url` or `page_id`. Not found either way: a note with a link to it in
  Canvas. A page link anywhere else in the app (another course, an assignment's instructions) goes to
  `/courses/<id>?page=<slug>`, which does the same on arrival and then drops the parameter.
- **Editing and history** (token mode): a page whose `editing_roles` include students (or members in a group) or
  `public`, and that is not `locked_for_user`, shows **Edit page** and **Page history** (`components/PageTools.tsx`,
  `canEditPage` in `lib/pageEditing.ts`). Edit opens the rich text overlay on the page's body and saves it with
  `updatePage` (`PUT …/pages/:slug`, only `wiki_page[body]`; the title and roles stay the teacher's). Page history lists
  the versions (`getPageRevisions`, key `pageRevisions:<context>:<slug>`), reads one (`getPageRevision`, key
  `pageRevision:<context>:<slug>:<id>`) and restores it (`revertPage`, `POST …/revisions/:id`); Canvas keeps the
  current text as a version too. After either, the tab's pages and that page's versions refresh (`changedByPageEdit`).
  A group's pages on its page use it too (`where="group"`). Unverified on the school's Canvas: whether students may
  read the versions list.
- **Linked assignments.** Under each page, the assignments and quizzes it links to as cards (`LinkedAssignments`).
