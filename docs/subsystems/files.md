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

**Folders.** The menu's third choice, **Folders** (`?view=folders`, the open folder as `&folder=<id>`, so Back goes
up), shows the course's Files area as the teacher arranged it, one folder at a time (`components/CourseFolders.tsx`,
`useFolder('courses/<id>', …)`: `GET /courses/:id/folders/root`, then `/folders/:id`, `/folders/:id/folders` and
`/folders/:id/files`; keys `folder:courses/<id>:<folderId|root>`). It needs neither the units nor the file list, so it
shows at once. The path is drawn from the folder's `full_name` ("Course files / Week 1 / Slides", `folderTrail`) with a
link up to the parent; folders and files hidden from students are left out; the search box filters the open folder.
A course that hides its Files area answers not found / forbidden: the view says so (its files are still listed by
unit). Token mode only. Folder rows and the path are shared with My files (`components/FolderRows.tsx`).

**Your submitted files.** With a token, the list starts with a closed "Your submitted files" section
(`components/SubmittedFiles.tsx`): every file the student handed in to the course's assignments, every attempt,
newest first, each with its assignment (a link to it), attempt and date; the search box narrows it by file or assignment
name. Canvas keeps these files in the student's own "Submissions" folder, whose subfolders name a course only by its
name, so `getSubmittedFiles` reads them from the submissions instead (`GET /courses/:id/students/submissions?student_ids[]=self&include[]=submission_history`,
key `submittedFiles:<courseId>`, reloaded after a submission by `useAfterSubmit`). Not in extension mode (`needsToken`).

A list cut at Canvas's 50-page limit ends with a note (`CutNote`).
