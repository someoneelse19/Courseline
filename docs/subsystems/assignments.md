# Assignments and submissions

- `AssignmentDetailPage`: there is no Details card. The header holds the title and, on the right, the status pill and
  the "Submit in Canvas" / "Open in Canvas" button (`components/AssignmentTitle.tsx`; work handed in on paper, or not at
  all, has only "Open in Canvas", and the facts say so). On a phone the page's button has its own line under the facts,
  and the status goes with the facts when it would break a word of the title; under the title a wrapping facts line (`Facts`: "Due … · 10 pts ·
  Available from … · Closes …", or "No due date" / "No points"). How to submit and the allowed file types are added to
  that line only when `SubmissionForm` is not on the page (extension mode, or no upload/text-entry type), since the
  form already shows both (its tabs and "Allowed: …"). The wide left column has the instructions (sanitized), files found in the instructions (opened in the viewer) and the rubric. The right column
  holds three cards whose order depends on whether anything is handed in yet (`submitted`: a submission not in Canvas's
  `unsubmitted` state, graded ones included). Not yet: `SubmissionForm` ("Submit assignment"), feedback ("Your
  submission" shows only once there is something in it). Handed in: your submission, feedback, then `SubmissionForm` with `resubmit` ("Resubmit assignment", a
  "Resubmit" button). The cards are keyed by name, so a half-written reply survives the switch. Your submission: files
  as `Attachments` cards; long text or more than two files is cut short, and **…view full submission** opens it whole
  in the overlay; feedback: comments with a **Reply** box
  (`postSubmissionComment`). A graded submission shows its score in a
  ring filled to the share of the points (`ScoreRing` from `GradeCard.tsx`, "Out of N pts" beside it) and, when the assignment has
  `score_statistics`, the class bar modelled on the Canvas app's grade card (`ClassStats`, drawing `StatsTrack`): a track from 0 to the
  points possible (or the highest score, if above), ticks at the low and high with a heavier band between them, a line
  at the mean (amber) and one at the median, a dot for your score, and "Low / Mean / Median / High" under it. With a token the statistics come from
  `getAssignment`; in extension mode from the Grades page's statistics (merged in through `assignmentsOf`), so they
  appear once that course's Grades page has synced. Hidden by the instructor → no bar. Unread feedback
  ([Unread markers](unread-markers.md)): what was unread when the page opened is kept for the
  visit (Canvas's read state with a token, else the record in `lib/feedback.ts`), so a **New feedback** pill in the
  header, **New grade** over the score and **New** on each new comment (with "· n new" in the Feedback card title)
  stay while you read; then it is marked read (in Canvas with a token, `markSubmissionRead`, and in the record here)
  once the full submission (with comments) and Canvas's read state have loaded. With a token the lists know about
  comments too (Canvas's read state covers them); with the extension they know only what their submission carries
  (the grade time always, comments rarely), so a comment-only reply shows on the assignment itself but not in the list. In extension mode (`readOnly`) the
  submission form and the Reply box are replaced by a note that submitting and replying need an access token, and the
  header's "Submit in Canvas" button does it in Canvas.
- **Marks on the submission** (`components/SubmissionMarks.tsx`, top of Your submission): a redo request
  (`redo_request`, "Mark for redo" in SpeedGrader) as an amber note to hand it in again; a status of the school's own
  (`custom_grade_status_id`, named from GraphQL's `customGradeStatusesConnection`, asked only when a submission has
  one; "a status of the school's own" when Canvas will not name it); a sticker (`sticker`, as an emoji with its name).
  Canvas added these lately; each shows only when Canvas sends it (not yet seen on the school's Canvas).
- **Group assignments** (`group_category_id` set): a **Your group** card leads the right column (`components/Teammates.tsx`,
  `getAssignmentTeammates`: `GET /courses/:id/assignments/:aid/users/:userId/group_members`, token mode) with everyone
  else in the student's group and a Message link each, and says whether the grade is for the group or per student
  (`grade_group_students_individually`). The reply box gets **Send to the whole group** (Canvas's `comment[group_comment]`),
  ticked unless the group is graded per student.
- **Peer review** (`pages/PeerReviewPage.tsx`, `/courses/:id/assignments/:aid/peer-reviews/:reviewee`, token mode):
  the assignment's **Peer reviews** card links each classmate with work to review ("Review Ana"; anonymous reviews as
  "Anonymous classmate") to this page. `:reviewee` is `user-<id>`, or `anonymous-<id>` (the submission's anonymous id)
  when reviews are anonymous (`revieweeOf`, `revieweeKey`, `parseRevieweeKey` in `lib/submissionInfo.ts`). The page
  shows **Their work** (`getClassmateSubmission`: text, link and files; other kinds link to Canvas), the **Rubric** to
  fill in (`RubricForm`, every criterion that counts needs a rating or points; `assessWithRubric` with
  `assessment_type: peer_review` to the rubric association from `getRubricSelfAssessment`), and **Comments**
  (`postPeerReviewComment`). The student's earlier review comes back from `getRubricAssessments` (GraphQL, by the
  submission id) and **Change your review** sends it again to the same assessment; when Canvas does not show it (it
  may hide reviews until the classmate's grade is posted) a done review offers **Fill it in again**. After sending,
  the review list (`peerReviews:<aid>`), this work and its rubrics refresh. Whether a comment alone completes a review
  without a rubric is Canvas's to say: the status pill shows what it answers. None of this is verified on the school's Canvas yet.
- **Rubric card** (`components/RubricCard.tsx`, left column): the criteria with one filled-in rubric marked: the
  teacher's (REST's `rubric_assessment`, once posted) first, then the student's self-assessment and classmates'
  reviews from `getRubricAssessments` (`rubricViews`), with a **Teacher / You / Classmate n** picker when there are
  several and a caption saying whose is shown. When the teacher turned self-assessment on and Canvas still takes one
  (`getRubricSelfAssessment`: `rubricSelfAssessmentEnabled`, `canUpdateRubricSelfAssessment`, accepted once),
  **Assess yourself** opens a `RubricForm`; it goes to `assessWithRubric` with `assessment_type: self_assessment`
  for the student's own user id, then `rubricSelf:<aid>` and `rubricAssessments:<submissionId>` refresh and the card
  shows it. Extension mode shows the teacher's alone and asks nothing more. Unverified on the school's Canvas.
- **Rubrics** (`components/Rubric.tsx`): `RubricView` marks each criterion's chosen rating (by id, else by name and
  points, `ratingFor` in `lib/rubric.ts`) and hides points when the teacher does (`rubric_settings.hide_points`);
  `RubricForm` picks ratings (again to clear), takes points for free-form rubrics and range criteria (`components/ScoreInput.tsx`:
  "8,5" or "8.5", sent as the number 8.5), and a comment per criterion.
- **`SubmissionForm`** shows a File-upload tab and/or a Text-entry tab depending on the assignment's
  `submission_types`. Text entry is written in an overlay (`RichTextEditor` in an `OverlayPanel`, with **Done** and
  **Submit** in its footer); the card shows the draft cut short with its word count and **Continue editing**, and its own
  Submit works too. The draft is saved in this browser on every change
  (`courseline.draft.<host>~<userId>.<course>.<assignment>`, so it belongs to one account) and removed after a
  successful submit. Logging out with drafts saved asks whether to delete them (`LogoutButton`). The editor has Canvas's tools: blocks (paragraph, headings 2–4, preformatted), font
  size (8–36pt), bold, italic, underline, strikethrough, text and background color (palette or custom), superscript,
  subscript, inline code, links (Ctrl/⌘+K), images (upload into your files' "Uploaded Media" folder, or an address; alt
  text or "decorative"), documents (uploaded, then linked), equations (LaTeX with a symbol palette and a preview drawn by
  Canvas; a selected equation opens for editing), alignment, bulleted and numbered lists with marker styles,
  indent/outdent, left-to-right / right-to-left, quote, tables (a bar of icons under the toolbar while the cursor is in one, `TableBar`: a row above, below, removed; a column left, right, removed; header row, merge/split, delete), horizontal
  line, clear formatting, undo/redo, an HTML view, the element path, a word count and a keyboard-shortcut list. In dark
  mode, **White page** (next to the word count) writes on white with black text instead, and keeps the text colors the
  student picked visible (dark mode otherwise mutes them); remembered as `courseline.editor-light-page`. Pasting
  keeps formatting the editor knows. Not there (Canvas-only): recording media, apps (LTI tools), links to course
  content, the accessibility checker. For files: pick several, see each with its size, remove any; files whose extension is not in the
  assignment's `allowed_extensions` are flagged (a `blocked` flag on the file, not the translated message, so it
  works in every language) and block the submit. On Submit it uploads the files one at a time,
  and **only if every upload succeeded** posts one submission with all their ids. If one fails nothing is submitted;
  files that already uploaded keep their id, so a retry only re-uploads the failed ones.
- **When it was handed in** (`handedInText` in `AssignmentFeedback.tsx`): "Submitted <date> (late) · attempt n"; a
  graded submission with no `submitted_at` reads "Not submitted (marked missing)" (an automatic zero) or "Graded
  without a submission" (work on paper), never "Submitted No due date".
- **Locked** (`locked_for_user`: not open yet, closed, or behind a module requirement): the banner over the instructions
  gives Canvas's `lock_explanation`, and the submit card says it cannot be submitted now instead of showing the form.
  After a submission the form calls `useAfterSubmit`, which refreshes the lists, the To Do, grades and modules.
- **Attempts (`attemptsInfo` in `lib/submissionInfo.ts`).** With limited `allowed_attempts`, the facts line shows
  "Attempts n of m used" and the form gives way to "You have used all … attempts" once none are left. The allowance
  adds the submission's `extra_attempts` (granted by the teacher), and a submission without an `attempt` number (an
  automatic zero for missing work) has used none.
- **The upload itself (`client.uploadFile`)** follows Canvas's three steps: (1) ask for an upload slot, (2) POST the
  slot's fields plus the file (as the **last** form field) to the storage URL, with no token, (3) confirm. Because a
  browser cannot read a redirect's `Location` from another host, step 3 relies on the browser following the redirect
  and, if that lands on a Canvas URL answering 401/403, repeats the GET with the token; it also accepts a direct JSON
  answer or a `Location` header. A confirm address on any host other than Canvas is fetched without the token. If the storage host refuses the browser (CORS) the message says to use "Submit in
  Canvas" (the button in the page header).
