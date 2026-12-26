# Courseline

Courseline is a web app for students that shows your Canvas courses, assignments, grades, messages and calendar in a
simpler layout, on a computer and on a phone.

**Open it at [courseline.app](https://courseline.app)** · [Start using it](#start-using-it) ·
[What it can't do yet](#what-it-cant-do-yet) · [Privacy and security](#privacy-and-security) ·
[Run it yourself](#run-it-yourself)

![Courseline on a computer, showing the dashboard, and on a phone, showing all assignments](docs/screenshots/overview.png)

It is a student's personal project. It is not part of Canvas, Instructure or any school, and none of them has approved
it. You sign in with an access token that you make in your own Canvas account.

## What it does

**Courses**
- Pages and modules in one list that you can fold and reorder.
- PDF, Word, Excel, PowerPoint, images, code, video and more open inside the app. Nothing downloads until you press
  Download.
- Search a course: its pages, assignments, announcements, discussions and file names.
- People, files by unit or by folder, and announcements and discussions with their replies.
- Your groups, and the Canvas spaces that are not classes (a library, student life) as one news feed.

**Assignments**
- One list of the work from all your courses: pending, missing and done.
- Hand in files, a web address, or text written in an editor with headings, tables, pictures and equations.
- Read feedback and rubrics, answer comments, and do the peer reviews you were given.
- Take Canvas's classic quizzes. Each answer is saved in Canvas as you give it.

**Grades**
- Your grade over time and, when Canvas shares class statistics, an estimate of where you stand in the class.
- What-if scores that follow the course's weights and drop rules (on a computer).

**Messages**
- Your Canvas inbox as conversations. Reply, attach files, or write to teachers, classmates and groups.
- Search, star, archive, forward and delete, with a few seconds to undo a delete.

**Calendar**
- Due dates, course events, your own events and notes, by day, week, month or year.
- Sign up for slots that your teachers offer.

**Made for phones too**
- Swipe a conversation to archive it or mark it read, swipe a message to answer it, swipe between days.
- Add it to an iPhone's home screen and it opens like an app.

**Your way**
- Light and dark, your own accent color, and a color, icon and name for each course.
- High contrast and a dyslexia-friendly font.
- English, Spanish and Brazilian Portuguese.
- Text you have not sent is kept: an assignment's text in your browser until you hand it in, a reply, event or note
  while the app stays open.

## Pictures

All the names, courses and grades are made up.

| Pages and modules in one list | Grades |
|---|---|
| ![A course's units with their pages and files, dark](docs/screenshots/course-pages.png) | ![Grade over time, the current grade and the class estimate](docs/screenshots/grades.png) |
| **Writing a submission** | **The calendar's week** |
| ![The text editor with an essay in it](docs/screenshots/text-editor.png) | ![A week with classes, due dates and personal events, dark](docs/screenshots/calendar.png) |
| **A PDF in the file viewer** | **Taking a quiz** |
| ![A PDF open in the app, dark](docs/screenshots/viewer-pdf.png) | ![A classic quiz with its questions and the time left](docs/screenshots/quiz.png) |

On a phone: messages with one swiped open, a conversation, the calendar's month, and a course's grade.

<p>
  <img src="docs/screenshots/phone-inbox.png" width="24%" alt="The message list on a phone, one conversation swiped open to delete or archive it">
  <img src="docs/screenshots/phone-messages.png" width="24%" alt="A conversation on a phone, dark">
  <img src="docs/screenshots/phone-calendar.png" width="24%" alt="The calendar's month on a phone">
  <img src="docs/screenshots/phone-grades.png" width="24%" alt="A course's grade on a phone, dark">
</p>

## Start using it

> **Before you sign in,** know what you are agreeing to. Courseline is one student's personal project. A token can do
> almost everything you can do in Canvas, and on courseline.app it passes through the author's server, so using the site
> means trusting the author with it. [Privacy and security](#privacy-and-security) explains this; please read it first.

**1. Get a token from Canvas**

1. Sign in to your school's Canvas in a browser.
2. Open **Account → Settings** and scroll to **Approved Integrations**.
3. Press **+ New Access Token**. Write "Courseline" as the purpose and choose an expiry date.
4. Press **Generate Token** and copy it right away. Canvas does not show it again.

No **+ New Access Token** button? Some schools turn tokens off. Ask your Canvas administrator; Courseline has no other
way in.

**2. Sign in**

Open [courseline.app](https://courseline.app), type your school's Canvas address (what the address bar shows when you
are in Canvas), and paste the token.

If you don't want your token to pass through the author's server, [run Courseline yourself](#run-it-yourself) on your
own computer and sign in there instead.

**3. Put it on your phone** (iPhone)

Open courseline.app in Safari, tap **Share**, then **Add to Home Screen**. If iOS offers **Open as Web App**, leave
it on.

**To stop:** log out, then delete the token in Canvas, under **Approved Integrations**. It stops working at once.

## What it can't do yet

- **Work without a token.**
- **Work with every Canvas.** It has been used with one school's Canvas, and others can differ, so try a practice
  assignment before you hand in something important. If your school's file storage refuses the upload, the app says so
  and sends you to Canvas. courseline.app does not work with a Canvas that a school runs on its own servers.
- **Some quizzes and tools.** New Quizzes, quizzes that need LockDown Browser, quizzes with a kind of
  question Courseline does not know, and external tools open in Canvas.
- **Record audio or video, or annotate a document,** for a submission. Do that in Canvas.
- **Preview old `.doc` and `.ppt` files.** You can download them.
- **Replace Canvas's own grade.** The class figures are estimates, and what-if scores are only for planning.

Some parts have only been tried on a made-up Canvas so far, among them taking a quiz and peer review. The full list is
in [Known gaps](docs/known-gaps.md).

## Privacy and security

- **Your token can do almost everything you can do in Canvas:** read your grades and messages, submit work and write in
  your name. Make one only for Courseline, and never share it.
- **On courseline.app it is kept encrypted in a cookie** that no script on the page can read. If you run Courseline
  yourself, or your browser refuses that cookie, it is saved encrypted in your browser instead, where a script on the
  page can get at it. Logging out deletes it; without a connection, the cookie goes as soon as there is one again.
- **A harmful script or browser extension on the page can still act as you** while the page is open, or read the token as
  you type it. So can someone using your unlocked computer. Don't sign in on a shared one.
- **On courseline.app, everything between you and Canvas passes through a small server** (`api.courseline.app`, on
  Cloudflare): your token, and what you read, write, upload and download. It passes requests on to Canvas and is set up
  to keep no copy and no log. Whoever runs it could change it to read what passes through.
- **A copy of your courses, grades, pages, announcements, discussion lists and calendar stays in your browser,**
  encrypted, for up to a week, so the app opens faster. Messages are never in it. Logging out deletes it, and you can
  turn it off in Settings → General.
- **No ads, analytics or tracking.** A crash report is sent only if you press the button, and you can read it first.

The app's own [privacy page](https://courseline.app/privacy) says more. The known risks, including the ones still
open, are in the [security model](docs/security.md). The biggest one is that a harmful script on
the page could act as you in Canvas and, where the token is saved in the browser itself, take the token too.

## Run it yourself

You need [Node](https://nodejs.org) 22.13 or newer.

```bash
npm install
cp .env.example .env      # then put your school's Canvas address in it
npm run dev               # prints the address, usually http://localhost:5173
```

On a Mac you can double-click `start-courseline.command` instead of the last line. For Windows, see
[On Windows](docs/getting-started.md#on-windows).

If your school's Canvas blocks requests from the browser (a "CORS" error), set `VITE_USE_DEV_PROXY=true` in `.env` and
start it again. Requests then go through the server on your own computer.

Never commit `.env`, and never publish a build made with a real token in it: the token ends up in the built files.

All the commands and settings are in [Run it](docs/getting-started.md).

## For developers

React, TypeScript, Vite and Tailwind CSS. There is no backend beyond three small Cloudflare Workers for courseline.app.

| To | Read |
|---|---|
| Find your way around | [Developer guide](DEVELOPER_GUIDE.md), the index of all the docs |
| See how it fits together | [Architecture](docs/architecture.md) |
| Make a common change, step by step | [Cookbook](docs/cookbook.md) |
| Know what works and what is missing | [Status](docs/status.md) and [Known gaps](docs/known-gaps.md) |
| Understand Canvas's API and its surprises | [Canvas quirks](docs/canvas-quirks.md) |
| Know about the browser extension on `extension-edition` (paused) | [Branches and editions](docs/branches-and-editions.md) |

## License

[Courseline Personal Use License 1.0.0](LICENSE.md), adapted from PolyForm Noncommercial 1.0.0 but stricter. In plain
words:

- **You can** use it, change it and share it free of charge, with the license attached, **as an individual, for
  yourself**: your own courses with your own Canvas account, learning, hobby projects.
- **Organizations cannot use it at all**, commercially or not. That includes schools, districts, colleges and
  universities (and their staff acting in their roles), learning-platform and edtech companies, non-profits and
  governments. They cannot deploy or host it for students or staff, offer or endorse it as an official tool, build it
  into their own products or systems, or base their own software on its code.
- **You cannot** sell it, sell a changed version of it, run it as a service for other people, or use it to make money.
- **Any other use needs a separate written license** from the copyright holder. Contact the author.

This is a "source-available" license, not an OSI-approved open-source one: the code is public, but only individuals may
use it, and only for themselves. This summary is not the license; [LICENSE.md](LICENSE.md) is.

## Contributing

Report a problem or ask a question in [Issues](https://github.com/someoneelse19/Courseline/issues). They are public:
never post your token, grades or messages there.

For a change to the code, read [Conventions](docs/conventions.md), and make sure all three pass:

```bash
npm run typecheck && npm test && npm run build
```
