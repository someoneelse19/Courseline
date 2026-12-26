# Files (`CourseFilesPage.tsx`)

Shows each module with its items. A search box filters by title, and a menu picks **Files only** (the default: file
items, and pages with the files found inside their HTML; units with neither are hidden, with a count) or **Everything in
each unit** (also assignments, linking to the in-app page, discussions and links; quizzes and external tools as `ToolCard`s that open in a new tab). In Files only, files
in the course's Files area that no unit links to are listed last under "Not in a unit"; a course without units shows just its files, with no heading, or "No files in this
course." when the student handed in none either. File names wrap anywhere, so one without spaces stays in its card. In extension mode, units missing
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

## My files (`pages/MyFilesPage.tsx`)

The student's own files, one folder at a time (`?folder=<id>`, the root when absent; `useMyFolder`). With a token:

- **Storage used** under the title (`getFileQuota`, `StorageUsed`: "12.3 MB of 500.0 MB used" and a bar, amber from 90%).
- **Upload files** into the open folder, one after another ("Uploading 2 of 3: …"; a file Canvas refuses says why and
  the rest still go; `uploadToFolder`, a name already there gets a number added) and **New folder** in it. A locked
  folder (Canvas's Submissions folder) gets neither. On a phone both are in the menu of a + in the title row.
- Each folder and file has **Rename**, **Move** and **Delete** at the row's end (`ItemActions` in
  `components/MyFilesTools.tsx`). Move offers every folder from `GET /users/self/folders` except where the item is, the
  folder itself and folders inside it, and locked ones (`moveTargets` in `lib/myFiles.ts`). Delete asks first, saying
  when a folder has things in it (all of it goes: `force=true`), since students cannot restore from Canvas's trash.
- After any change the open folder, the list of all folders and the quota refresh (`changedByMyFiles`).

None of it is verified on the school's Canvas yet.
