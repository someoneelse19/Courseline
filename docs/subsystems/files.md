# Files (`CourseFilesPage.tsx`)

Shows each module with its items. A search box filters by title, and a menu picks **Files only** (the default: file
items, and pages with the files found inside their HTML; units with neither are hidden, with a count) or **Everything in
each unit** (also assignments, linking to the in-app page, discussions and links; quizzes and external tools as `ToolCard`s that open in a new tab). In Files only, files
in the course's Files area that no unit links to are listed last under "Not in a unit". In extension mode, units missing
from the course's Canvas menu (kind `hidden`) or a Files list not synced yet (kind `not_found`) do not stop the other
part from showing. Modules with more than 50 items come back from Canvas **without** `items`; `getModules` refetches
those separately. If the course's Files tab is disabled, the loose-files section is skipped (`getCourseFiles` returns
`null`) — files are still reachable through modules. A file row has the same kind icon and color as the file's card
elsewhere (`fileIcon` in `components/Attachments.tsx`). A unit's sub-headers (`SubHeader` items) are the instructor's own
text, often a whole sentence, so they keep their case (semibold, muted) rather than being set in capitals.

**Your submitted files.** With a token, the list starts with a closed "Your submitted files" section
(`components/SubmittedFiles.tsx`): every file the student handed in to the course's assignments, every attempt,
newest first, each with its assignment (a link to it), attempt and date; the search box narrows it by file or assignment
name. Canvas keeps these files in the student's own "Submissions" folder, whose subfolders name a course only by its
name, so `getSubmittedFiles` reads them from the submissions instead (`GET /courses/:id/students/submissions?student_ids[]=self&include[]=submission_history`,
key `submittedFiles:<courseId>`, reloaded after a submission by `useAfterSubmit`). Not in extension mode (`needsToken`).

A list cut at Canvas's 50-page limit ends with a note (`CutNote`).
