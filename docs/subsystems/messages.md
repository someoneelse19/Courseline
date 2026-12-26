# Messages (`pages/MessagesPage/`, `lib/messages.ts`)

Canvas's Inbox (conversations), laid out like a texting app. It works the same in both editions with a token; with the
extension, reading and sending go through the extension (see [Messages in extension mode](extension-mode.md#messages)
and [risk 17](../security.md#risk-register)).

- **One pane or two.** From 810 px (`panes:`, `--breakpoint-panes` in `index.css`), the width of the narrowest full-size
  iPad upright (10.2"), the list is beside the conversation. Under it, on a phone or an iPad mini upright, only one of
  them shows, with an arrow back to the list (`BackArrow.tsx`; also while a conversation loads or when it cannot be: the
  header is there from the start, from the list's copy): with the sidebar, a third column would leave neither enough
  room. Both stay in the page and CSS hides one, so what is typed stays when a tablet is turned. The page's one `<h1>`
  is the title of the list, or of what hides it (`PaneTitle.tsx`). From 810 to 960 px (`panes:max-roomy:`) the list is
  240 px wide instead of 320, **New message** is the round icon (the words would cover the title) and the filter button
  is shorter, so the search keeps its room; its placeholder is only "Search" there (`useNarrowList()`). Under 1080 px a
  conversation's actions are one button with a menu: six buttons would leave its name less than 200 px
  (`useNarrowThread()` in `hooks/usePhone.ts`). Everything else a phone does its own way still starts at `md`. The owner
  wants the tablet closer to the computer than to the phone (Dec 25, 2026; before, two panes started at 960).
- **On a phone** the list's title, its filter and **New message** are in the top bar (`PageTitle`, `BarAction`), so the
  list starts right under it. A conversation and New message keep their own header, and the bar says "Messages".
- **List.** `useConversations('inbox')` and `useConversations('sent')`, merged by `mergeFolders`: each conversation
  once, newest activity first, unread if either copy says so, and none that is archived (Canvas keeps those in the sent
  folder). If the sent folder fails, the inbox alone is shown. In the
  sent folder Canvas puts your own newest message in `last_authored_message(_at)`; `getConversations('sent')` moves it
  into `last_message(_at)`. A conversation is named by its subject (`chatName`; who it is with when it has none), with
  the other people (`otherPeople`, `peopleLabel`) underneath; without a subject they are named once. Its circle (list and
  thread header) has the person's initials, or those of the first two people (`chatFaces`), and is filled
  with the color of the course it is about (`context_code` `course_<id>`, `useCourseColors`); gray with no course, a
  group, or a course that is not among the student's.
- **Paging.** Each folder reads its first page of 50 (`getConversations(scope, filter, pages)`, `client.getUpTo`); the
  list is marked `more` (`isCut`, `api/cutList.ts`) while Canvas has older conversations. A "Load older conversations"
  button ends the list and loads the next 50 when it scrolls into view (an `IntersectionObserver`) or is clicked
  (`useLoadOlderConversations`, which keeps the pages wanted per cache key). A merged list with a folder read only in
  part stops at that folder's oldest conversation, so the other folder's never show ahead of ones still to load. Every
  reload reads as many pages as are shown, never the whole mailbox. The search box only looks through what is loaded.
- **Thread.** `useConversation(id)`. Canvas answers newest first; `threadDays` sorts oldest first, groups by local day
  and marks runs by one author (a gap of 10 minutes or more starts a new run). In a group thread (more than two
  participants) the author's name heads each run by someone else. Bodies are plain text, never HTML: `linkify` turns
  http(s) addresses into links (new tab, `rel="noopener noreferrer"`), everything else is text.
- **Attachments.** Drawn by `components/Attachments.tsx` (shared with the assignment page): images show as thumbnails
  (`thumbnail_url`, else `url`), other files as cards by kind (`attachmentKind`); both open through `openFile()` (the viewer with a token, Canvas in a new tab with the extension).
  An attachment without a `url` (the extension leaves file links out of what it saves) opens the Canvas Inbox in a new tab.
- **Read state.** With a token, Canvas marks a conversation read when `GET /conversations/:id` answers; opening one
  the inbox list still shows as unread takes its dot and the count away at once (`useActionShown`, as a thread action
  does), sends `markConversationRead` once, then reloads the lists and the count
  (`useMailRefresh`, which reloads every shown `conversations:` key, each to the pages it shows). With the extension nothing is marked read (`markConversationRead` does nothing, and the
  extension reads threads with `auto_mark_as_read=false`).
- **Unread badge.** `Sidebar` shows `useUnreadCount()` next to Messages ("99+" above 99) and refetches it every 60 s while the tab is visible.
  With a token that is `GET /conversations/unread_count`; with the extension, the unread conversations in the captured
  inbox.
- **Folders, filters and search.** One filter menu next to the search box (`ListFilter.tsx`, a button that opens a
  menu): the folders **All** (the inbox and the sent folder merged, as above), **Unread**, **Starred**, **Archived** and
  **Sent** (Canvas's own `scope=`; Starred and Archived with a token only, since the extension reads neither), then a
  **Courses** section (All courses, or one) and a **People** section (Everyone, or one person). The button says the
  folder and what is narrowed to; the menu closes on a click outside or Escape. The course and the person narrow the
  folder on Canvas's side (`filter[]=course_<id>` / `user_<id>`, `filter_mode=and` when both); the people offered are
  everyone in the loaded inbox and sent folder (`correspondents`). An unread row has its dot in the left
  margin, before the picture (`UnreadDot`), as in Apple's Messages. The search box looks only through the loaded
  conversations (subject, last message, names, course; every word, accents ignored: `searchConversations`); Canvas's REST API has no message search.
  The choice lives in `MessagesPage` state, so it stays while conversations are opened. Keys: the unfiltered inbox and
  sent folder keep `conversations:inbox` / `conversations:sent`; every other list is `conversations:<scope>|<filter>`
  (`conversationsKey` in `hooks/useCanvasData/messages.ts`), so `conversations:unread` stays the badge's.
- **One change at a time.** Marking read, star, unread and archive for the same conversation go out one after another
  (`inTurn` in `mailActions.ts`): "read" arriving after "archived" would put it back in the inbox. The screen changes at
  once; the lists reload after the last one. Deleting never waits.
- **Thread actions** (token mode only). Star / Unstar, Mark as unread, Archive / Move to inbox, Delete (an inline
  confirm, then a moment to undo it, see below; Canvas deletes the student's copy only). `useConversationAction` changes every loaded `conversations:` list
  at once (`listAfterAction`: dropped from a folder it no longer belongs to), moves the badge (`unreadDelta`) and the
  open thread's copy (`QueryStore.update`), then sends `updateConversation` / `deleteConversation` and reloads the lists
  (`QueryStore.refreshStartingWith('conversations:')`). Mark as unread leaves the thread first and never reloads it:
  `GET /conversations/:id` would mark it read again. Archive and Move to inbox go back to the list once Canvas
  agrees.
- **Swipes** (as in Apple's Messages; `hooks/useSwipe.ts`: a finger or pen on a touch screen, two fingers on a
  trackpad; a mouse drag is not a swipe). In the list (`SwipeRow.tsx`, token mode): a row swiped right shows **Read** /
  **Unread** and **Star** / **Unstar**, and a long swipe right changes read at once; swiped left it shows **Delete**
  and **Archive** / **Inbox**, and a long swipe left archives (or moves back to the inbox). They are the thread's actions (`useConversationAction`,
  plus `read`, which only the list offers); one row is open at a time, and a tap on it, a press anywhere else or a
  scroll closes it. The same four are in the row's menu (`components/Menu.tsx`: right click, the keyboard's menu key, or the
  **⋯** shown on hover and focus), since swiping must never be the only way. How a row moves is
  [below](#how-a-row-moves). In a thread
  (`ChatBubbles`, also the replies to announcements and discussions): swiped left, every message's time shows at the
  right edge, the student's own bubbles moving aside (`hooks/useBubbleSwipe.ts`); any bubble swiped right answers it, as
  **Reply** does: its arrow turns the accent color once letting go would. The answer is drawn at once (`flushSync`),
  since iOS opens the keyboard only for a focus made while the touch is handled.
- **Delete and undo** (`undoDelete.tsx`). Canvas cannot bring a deleted conversation back, so it is told 5 seconds after
  a delete, from the list or the thread; until then the lists leave the conversation out (`useBeingDeleted`) and
  "Conversation deleted" offers **Undo** (it waits while pointed at or focused). Leaving Messages, closing the page (the
  request is sent with `keepalive`) or deleting another conversation sends it at once. If Canvas refuses, the
  conversation comes back and the message says why. The unread badge follows once Canvas is told.
- **Forward** (token mode; `ForwardForm` in `MessagesPage/ForwardAndAdd.tsx`, in the thread's place). A course (the
  conversation's own to start with), the people (`RecipientPicker`, as in New message) and a message; the thread's
  messages go along as Canvas's forwarded messages (`createConversation` with `forwardedMessageIds`, sent as
  `forwarded_message_ids[]`, which Canvas's API documentation leaves out: Canvas's own inbox forwards this way) in a
  new conversation, "Fwd: subject" (`forwardSubject`), which then opens. A forwarded message shows inside the bubble it
  came with (`Forwarded` in `Thread.tsx`: who wrote it and when; Canvas lists its author among the participants).
  Unverified on the school's Canvas.
- **Add people** (token mode, group conversations only: Canvas's `private` is false). `AddPeopleForm`: a course and
  the people not already in the conversation; `addRecipients` (`POST /conversations/:id/add_recipients`), then the
  thread reloads with Canvas's "added" message. They see the whole conversation.
- **Submission comments** (token mode; a folder in the filter menu, `CommentList.tsx`). Not conversations: the student's
  submissions that have comments, newest first, as in Canvas's inbox, which reads them the same way
  (`getCommentThreads`, GraphQL `viewableSubmissionsConnection`; REST has no such list). A row shows the newest comment
  and opens the assignment, where they are all read and answered. At most 250 submissions; the course and person
  filters and the search work on what is loaded. Seen on the school's Canvas, Dec 20, 2026.
- **Reply.** Shift+Enter sends, Enter adds a line, in every box that sends (`lib/sendKey.ts`: only a Shift key really held
  down counts, as an iPhone reports Shift by itself before a capital; ignored while an input method is composing). The box grows to
  160 px. `replyToConversation(id, body, files)` uploads each attachment first (three-step upload into the student's
  "conversation attachments" folder), then posts `add_message` with their ids. The message shows at once (Canvas's
  answer, or a local copy) and the lists and thread reload. Sent or failed, the box then has the focus again, unless the
  person went on to something else; on a touch screen only after Shift+Enter (`hooks/useFocusBack.ts`, every `Composer`).
- **Signature.** The one kept in Canvas (Settings → Account → Signature and automatic reply, `useSignature`) goes at the end
  of a reply or a new message, as Canvas's own inbox does (`withSignature`); a tick under the box leaves it out
  (`SignatureNote.tsx`). Not added when forwarding. Canvas sends the automatic reply itself.
- **Answering one message.** **Reply** beside a bubble. Canvas's inbox has no such thing (a message only joins the
  conversation), so the one being answered is sent inside the text, like email: a last line `> Name: text`, at most
  140 characters of it (`withQuote`). `splitQuote` reads it back, so the thread draws it as a quote (`Quote` in
  `ChatBubbles.tsx`, shared with `TopicReplies`) and the list's preview leaves it out; Canvas shows the line as it is.
  It is last so that previews start with the answer. It still goes to everyone in the conversation.
- **New message** (`/messages/new`). Course (the visible courses) → recipients (`useRecipientChoices` in
  `MessagesPage/RecipientPicker.tsx`: teachers and TAs as chips, then at most 30 classmates as chips, one search box for both; the
  student is left out). With a token the class is never read in full: `useCourseStaff`, and `useClassmates` for
  Canvas's name search while typing, else the classmates written with and the first by name (see the `MessagesPage/`
  row in [File map](../file-map/app.md)); in extension mode `useCourseRecipients`, the captured class list → subject (up to 255 characters, may
  be empty) → message. `createConversation` makes one shared conversation (`group_conversation: true`) with
  `context_code: course_<id>`, then opens it. With a token the picker also offers the student's groups in that course
  (**Your groups**, from `useMyGroups`): a group goes as one recipient, `group_<id>`, which Canvas sends to every
  member. A group's page has **Message the group** (`/messages/new?group=<id>&context_id=course_<id>`); a group outside
  any course is written to with `context_code: group_<id>`. Canvas's compose address (`/conversations?context_id=course_1&user_id=5`),
  opened on the app's own address, lands here filled in (`ComposeRedirect`, `composeTarget`); a person named in it who
  is not in the class list still shows as chosen. Such links inside Canvas HTML shown in the app are not rerouted:
  `HtmlContent` makes them absolute, so they open Canvas's own Inbox in a new tab.
- **Limits.** Up to 10 files and 25 MB in all per message (`MAX_FILES`, `MAX_FILES_BYTES`; the extension's
  `cleanSendRequest` enforces the same).
- **Extension mode.** Opening Messages asks the extension to read the inbox, the sent folder and every thread
  (`refreshMail`, at most every two minutes); a status line says "Updating messages from Canvas…", or offers "Load
  latest messages" when the extension wants a click. Sending goes through `sendMessage` (attachments as base64,
  `filesForExtension`), which waits up to a minute plus 30 s per file. A thread with fewer captured messages than its
  `message_count` says only the newest have come through.

## How a row moves

After Apple's Messages on a Mac, measured frame by frame on a recording (macOS 27, Dec 21, 2026), and *Designing Fluid
Interfaces* (WWDC 2018, session 803). `lib/swipeMotion.ts` has the decisions and the values (`SWIPE`),
`hooks/useRowSwipe.ts` the movement, `hooks/useSwipe.ts` the gesture.

- **The buttons** (`components/SwipeButton.tsx`) are full-height blocks, 74 px each with an icon over a label, two to a
  side, so an open row rests 148 px open. They stay put while the row uncovers them; past their width they share the
  space, and once letting go would do the edge button's action it spreads over the other. Round floating buttons after
  Messages were tried and dropped (Dec 23, 2026): the owner wanted these, as on phones.
- **It settles** as WhatsApp's rows do (Dec 23, 2026, from a spec of its Mac app): one critically damped spring that
  starts at the release speed and takes 0.3 to 0.8 s, chosen by that speed over the distance left (`settleSpring`); a
  fast flick close to its place passes it once and comes back. Closed by a tap or from outside, it takes 0.8 s. On a
  trackpad it settles in 0.35 s instead (the owner's choice): from rest, the 0.8 s spring left a strip of the button
  showing for its last third of a second.
- **One offset, written a frame at a time** to the row's `transform`, never through React state or a CSS transition:
  neither can start at the finger's speed or be caught halfway. A touch on a moving row stops it there and goes on.
- **Tracking.** A touch is a swipe or a scroll once it has moved 10 px, decided once. The row starts moving from that
  point, so it does not jump, and then follows the finger exactly up to where the long swipe arms, and slower and slower past it, on WhatsApp's log
  curve (`stretch`).
- **Letting go.** Faster than 50 px/s the row goes the way it was flicked. Slower, it stays open once 55% of its open
  width is uncovered, wherever it was heading (WhatsApp's rule). Flicked back faster than 300 px/s it closes even armed,
  and it never opens the other side.
- **A long swipe** does the edge button's action (left Archive, right Read / Unread) once it is past half the row's width,
  and at least 30 px past the open buttons; Android gives a tick. Dragged back, it is off again. A finger's fast swipe of
  at least 40% of the width in one go does it too; a light flick never does. If the system takes the touch away, nothing is
  done. Delete is only ever a tap. An archived row slides out and its gap closes, except where an archived conversation
  stays listed (Sent, Starred): there it just closes, as after a long swipe right.
- **An open row closes, no more.** A swipe that began on an open row stops at closed, however far it goes: the other
  side's buttons take another swipe.
- **On a trackpad** the browser sends the glide macOS adds after a flick (about a second of it) as more of the same
  events. `lib/trackpadGlide.ts` tells when the fingers left: fingers are
  jagged from one event to the next and the glide is even (10, 10, 10, 9, 9), which shows after 4 to 7 events, 30 to 60 ms;
  on a 60 Hz screen a gap before it tells sooner. While an event is suspect the row waits. The swipe ends there, with the
  fingers' speed and the place they left the row, and the glide moves nothing; fingers that go on after all take the row
  back. It must not go by how often events come: on a 120 Hz screen the glide comes as often as the fingers do, with no
  gap (the owner's Mac, Dec 21, 2026; its swipes are in `trackpadGlide.test.ts`). A flick (2000 px/s and more, `trackpadPull`) covers hundreds of px, so it only opens or closes: the
  row glides there with its spring and goes no further until the fingers slow down. Slower than that the row is under the
  fingers all the way, and the long swipe counts as a finger's does. In the recording of Messages no swipe that did an
  action was faster. Both were checked with recordings of real MacBook swipes (github.com/xiel/wheel-gestures).
  Distances, speed, spring and how long fingers may rest are fixed (`TRACKPAD` in `lib/swipeSettings.ts`), as the owner
  set them on their trackpad (Dec 23, 2026); the long swipe left is off, since a glide could archive. Students cannot
  change them: the sliders that were in Settings are gone, and what they saved is not read. A finger always uses `SWIPE`.
- **Reduced motion:** quicker springs with no bounce, and a removed row's gap closes at once.
