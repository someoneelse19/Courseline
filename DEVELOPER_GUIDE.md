# Courseline — Developer Guide

What this project is, how it is built and why, and where to change things. This page is the index: **read it, then open
only the pages your task needs.** Each topic has one page in [`docs/`](docs/).

**Audience:** any developer (or AI assistant) opening this codebase for the first time. No prior knowledge of Canvas
or of this project is assumed. Basic React + TypeScript is.

> `README.md` is the short public version (setup, token, Canvas API notes); where the two disagree, this guide is newer.
> The browser extension (`extension-edition` branch only) has its own `extension/README.md`, with manual checks in
> `extension/TESTING.md`. The guide, `docs/` and `README.md` are the same files on `main` and `extension-edition`.

## Find the right page

**New here?** [Run it](docs/getting-started.md) → [How it fits together](docs/architecture.md) →
[Conventions](docs/conventions.md), then the recipe for your change in the [Cookbook](docs/cookbook.md).

| You want to | Read |
|---|---|
| Install, run, configure, test (macOS, Linux, Windows) | [Run it](docs/getting-started.md) |
| Know the data path, the provider stack, how files and outside links open | [How it fits together](docs/architecture.md) |
| Make a common change (a screen, a tab, an endpoint, a setting, a translation, a test…) step by step | [Cookbook](docs/cookbook.md) |
| Follow the house rules: data access, naming, styling, file size, docs, stability | [Conventions](docs/conventions.md) |
| Find which file does what | [File map](#file-map) |
| Understand one part in depth | [Subsystems](#subsystems) |
| Understand code that looks odd because of Canvas | [Canvas quirks](docs/canvas-quirks.md) |
| Fix an error message or a broken setup | [Troubleshooting](docs/troubleshooting.md) |
| Touch tokens, untrusted HTML, or the extension's permissions | [Security model](docs/security.md), with the risk register |
| Ship, merge into `extension-edition`, or publish the repository | [Branches and editions](docs/branches-and-editions.md) |
| Add or update a package | [Dependencies](docs/dependencies.md) |
| Know what works, what is missing and what is next | [Status](docs/status.md), [Known gaps and ideas](docs/known-gaps.md) |

### File map

| Page | Covers |
|---|---|
| [The app](docs/file-map/app.md) | `src/api/`, `src/context/`, `src/hooks/`, `src/pages/`, `src/components/` |
| [`src/lib/`](docs/file-map/lib.md) | Pure logic, no React: grades, messages, Office files, formatting |
| [The browser extension](docs/file-map/extension.md) | `extension/` (`extension-edition` only) and `src/extension/`, the app's side of it |
| [Tests](docs/file-map/tests.md) | What each test file checks, and what nothing checks |
| [Project root, entry points and connector](docs/file-map/project.md) | Config files, `main.tsx`, `App.tsx`, `index.css`, the Claude desktop connector |

### Subsystems

| Area | Pages |
|---|---|
| Canvas data | [Authentication and credentials](docs/subsystems/auth.md) · [API client](docs/subsystems/api-client.md) · [Endpoints in use](docs/subsystems/endpoints.md) · [Cache and hooks](docs/subsystems/cache-and-hooks.md) · [HTML sanitization and file links](docs/subsystems/html-content.md) |
| The app's frame | [Routing](docs/subsystems/routing.md) · [Settings, theme, accent, and what is stored](docs/subsystems/settings-and-theme.md) · [Styling system](docs/subsystems/styling.md) · [Dates, times and the computer's clock](docs/subsystems/dates-and-clock.md) |
| Screens | [Pages tab](docs/subsystems/pages-tab.md) · [Files](docs/subsystems/files.md) · [File viewer](docs/subsystems/file-viewer.md) · [Grades](docs/subsystems/grades.md) · [Assignments and submissions](docs/subsystems/assignments.md) · [Messages](docs/subsystems/messages.md) · [Unread markers](docs/subsystems/unread-markers.md) |
| Without a token | [Extension mode](docs/subsystems/extension-mode.md) (development paused) |

## What this is

Courseline is a **browser app that replaces the Canvas LMS student interface**. It is a React single-page app that
talks directly to your school's Canvas REST API (`https://<school>/api/v1/...`) using a personal access token, or, on the `extension-edition` branch, from what the Courseline browser extension (`extension/`) saves
from Canvas's own pages in the student's browser. There is
**no backend of our own**: everything runs in the browser, and the only server is the Vite dev server during
development.

What it gives you over Canvas itself:

- A course page that shows **Pages and Modules as one list** (collapsible, reorderable), so it looks the same whether
  the teacher built the course from Pages or from Modules.
- An **in-app file viewer** for PDF, Word, Excel, PowerPoint, images and code, with page numbers, typed zoom and an
  explicit Download button. Nothing downloads unless you press that button.
- An **in-depth grades page** per course: grade over time, assignment groups, what-if scores, goal calculator, and an
  estimate of the class median grade.
- **Messages**: Canvas's Inbox as texting-style threads named by their subject, with replies, new messages to teachers
  and classmates, and attachments with previews.
- **Announcements and discussions** with their replies as the same kind of conversation: read them, see which are new,
  and reply to the class or to one person.
- A **calendar** and an **All assignments** list across the selected courses, and each course's work by unit.
- A **reading view** (larger text, calmer page, read aloud) on pages, instructions and posts.
- Dark mode, a **user-chosen accent color**, per-course colors and icons, and English, Spanish and Portuguese.
- (`extension-edition` only) A **browser extension** as a second way in, for students who cannot get a token.

Stack: React 18, TypeScript (strict), Vite 6, Tailwind CSS 4, React Router 7. Tests: Vitest 5. No state library, no UI kit.

**Two editions, one codebase** (details in [Branches and editions](docs/branches-and-editions.md)): the `main` branch, where all work
happens, builds the **API-token edition** (token sign-in only; the app never looks for or talks to the browser
extension), and `extension-edition`, a fork that follows `main`, builds the full app with the extension as a second way in. Only `edition.json` differs between the branches. This guide is the
same file on both, so anything that exists only on `extension-edition` is marked so.
