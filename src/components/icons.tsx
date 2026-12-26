import type { ReactNode } from 'react';
import { useCourseColors, useCourseIcons } from '../hooks/useCanvasData';
import type { CourseIconKey } from '../lib/courseIcons';

// Inline 24px stroke icons (no icon library); they inherit the surrounding text color.
export function Icon({ children, className = 'h-4 w-4' }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const navIcons = {
  dashboard: (
    <Icon>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </Icon>
  ),
  assignments: (
    <Icon>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </Icon>
  ),
  calendar: (
    <Icon>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </Icon>
  ),
  messages: (
    <Icon>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />
    </Icon>
  ),
  communities: (
    <Icon>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M16 14.1a5 5 0 0 1 5 4.9" />
    </Icon>
  ),
  settings: (
    <Icon>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </Icon>
  ),
  // courses-groups: student groups, and the student's own files.
  groups: (
    <Icon>
      <circle cx="12" cy="7" r="3" />
      <circle cx="5" cy="10" r="2" />
      <circle cx="19" cy="10" r="2" />
      <path d="M7 20a5 5 0 0 1 10 0M1.5 19a3.5 3.5 0 0 1 5-3.2M22.5 19a3.5 3.5 0 0 0-5-3.2" />
    </Icon>
  ),
  myFiles: (
    <Icon>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Icon>
  ),
};

const fileOutline = <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5" />;

/** Icons for the rest of the interface (in place of emoji, which look different on every system). */
const uiShapes = {
  file: fileOutline,
  fileText: (
    <>
      {fileOutline}
      <path d="M9 13h6M9 17h6" />
    </>
  ),
  pdf: (
    <>
      {fileOutline}
      <path d="M8.5 17v-4h1.2a1.2 1.2 0 0 1 0 2.4H8.5M13 13v4M13 13h2.5M13 15h2" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </>
  ),
  sheet: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M3 15h18M9 3v18" />
    </>
  ),
  slides: (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M12 17v4M8 21h8" />
    </>
  ),
  code: <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />,
  video: (
    <>
      <rect x="2" y="6" width="14" height="12" rx="2" />
      <path d="m22 8-6 4 6 4z" />
    </>
  ),
  audio: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  archive: (
    <>
      <rect x="2" y="3" width="20" height="5" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4" />
    </>
  ),
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  /** Move to a folder. */
  folderMove: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <path d="M8 13h8M13 10l3 3-3 3" />
    </>
  ),
  upload: <path d="M12 15V3M7 8l5-5 5 5M5 21h14" />,
  download: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  pencil: (
    <>
      <path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z" />
      <path d="m15 5 4 4" />
    </>
  ),
  link: <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />,
  externalTool: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M17.5 14v7M14 17.5h7" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  paperclip: <path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15.5 7" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  moon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  quiz: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
    </>
  ),
  discussion: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" />,
  assignment: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  warning: <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" />,
  check: <path d="M20 6 9 17l-5-5" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  table: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </>
  ),
  // The text-entry editor's table bar: a row or column added on one side (the plus), removed (the cross), the header
  // row, merging cells, removing the table.
  tableRowAbove: (
    <>
      <rect x="3" y="12" width="18" height="9" rx="2" />
      <path d="M3 16.5h18M12 3v6M9 6h6" />
    </>
  ),
  tableRowBelow: (
    <>
      <rect x="3" y="3" width="18" height="9" rx="2" />
      <path d="M3 7.5h18M12 15v6M9 18h6" />
    </>
  ),
  tableRowDelete: (
    <>
      <rect x="2" y="7" width="13" height="10" rx="2" />
      <path d="m17.5 9.5 5 5M22.5 9.5l-5 5" />
    </>
  ),
  tableColumnLeft: (
    <>
      <rect x="12" y="3" width="9" height="18" rx="2" />
      <path d="M16.5 3v18M3 12h6M6 9v6" />
    </>
  ),
  tableColumnRight: (
    <>
      <rect x="3" y="3" width="9" height="18" rx="2" />
      <path d="M7.5 3v18M15 12h6M18 9v6" />
    </>
  ),
  tableColumnDelete: (
    <>
      <rect x="7" y="2" width="10" height="13" rx="2" />
      <path d="m9.5 17.5 5 5M14.5 17.5l-5 5" />
    </>
  ),
  tableHeader: (
    <>
      <path d="M5 3h14a2 2 0 0 1 2 2v4H3V5a2 2 0 0 1 2-2z" fill="currentColor" />
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 15h18M9 9v12M15 9v12" />
    </>
  ),
  tableMerge: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M12 3v5M12 16v5M5 12h5M19 12h-5M8 10l2 2-2 2M16 10l-2 2 2 2" />
    </>
  ),
  tableDelete: (
    <>
      <rect x="3" y="3" width="13" height="13" rx="2" />
      <path d="M3 9.5h13M9.5 3v13m6 2.5 5 5m0-5-5 5" />
    </>
  ),
  attendance: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M9 15.5l2 2 4-4" />
    </>
  ),
  grades: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  /** Opens outside Courseline, in a new tab (Canvas, a website, a tool): the one "external" icon. */
  newWindow: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
  logOut: <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9" />,
  send: <path strokeWidth={2.5} d="M12 19V5M6 11l6-6 6 6" />,
  compose: <path d="M12 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6M10 14l.6-2.8L18.300 3.500a1.400 1.400 0 0 1 2.200 2.200l-7.700 7.700z" />,
  filter: <path d="M4 7h16M7 12h10M10 17h4" />,
  grip: <path strokeWidth={3} d="M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01" />,
  chevronUp: <path d="m18 15-6-6-6 6" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronLeft: <path d="m15 18-6-6 6-6" />,
  chevronRight: <path d="m9 18 6-6-6-6" />,
  // account-search: the course search.
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  // courses-groups: a favorite course.
  star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />,
  refresh: <path d="M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />,
  alignLeft: <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
  alignCenter: <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
  alignRight: <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />,
  alignJustify: <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />,
  // The text editor's toolbar.
  listBullet: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path strokeWidth={3} d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
    </>
  ),
  listNumber: <path d="M10 6h11M10 12h11M10 18h11M4 10h2M4 6h1v4M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />,
  indentLess: <path d="m7 8-4 4 4 4M21 12H11M21 6H11M21 18H11" />,
  indentMore: <path d="m3 8 4 4-4 4M21 12H11M21 6H11M21 18H11" />,
  quote: <path d="M17 6H3M21 12H8M21 18H8M3 12v6" />,
  horizontalRule: <path d="M3 12h18M8 8l4-4 4 4M16 16l-4 4-4-4" />,
  clearFormat: <path d="M4 7V4h16v3M5 20h6M13 4 8 20M15 15l5 5M20 15l-5 5" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  redo: <path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />,
  keyboard: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
    </>
  ),
  // Discussions: a reply's like and its menu.
  heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8z" />,
  more: <path strokeWidth={3} d="M5 12h.01M12 12h.01M19 12h.01" />,
  // messages area: thread actions.
  forward: <path d="m15 17 5-5-5-5M20 12H9a5 5 0 0 0-5 5v2" />,
  reply: <path d="m9 17-5-5 5-5M4 12h11a5 5 0 0 1 5 5v2" />,
  // The phone calendar's views and lists.
  viewCompact: <path strokeWidth={3} d="M5 7h.01M12 7h.01M19 7h.01M5 12h.01M12 12h.01M19 12h.01M5 17h.01M12 17h.01M19 17h.01" />,
  viewDetails: (
    <>
      <rect x="4" y="4" width="16" height="6.500" rx="1.500" />
      <rect x="4" y="13.500" width="16" height="6.500" rx="1.500" />
    </>
  ),
  viewDay: <rect x="6" y="4" width="12" height="16" rx="2" />,
  viewDays: (
    <>
      <rect x="3" y="4" width="7.500" height="16" rx="1.500" />
      <rect x="13.500" y="4" width="7.500" height="16" rx="1.500" />
    </>
  ),
  checklist: <path d="m3 6 1.500 1.500L7 5M3 12l1.500 1.500L7 11M3 18l1.500 1.500L7 17M11 6h10M11 12h10M11 18h10" />,
  tray: <path d="M3 13v5a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-5l-3-8H6zM3 13h5a4 4 0 0 0 8 0h5" />,
  // A quiz question marked to come back to; a timed quiz's clock.
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  userPlus: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </>
  ),
  mailUnread: (
    <>
      <path d="M14 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6" />
      <path d="m2 8 10 6 4-2.4" />
      <circle cx="19" cy="5" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type UiIconName = keyof typeof uiShapes;

/** One interface icon, in the surrounding text color. */
export function UiIcon({ name, className }: { name: UiIconName; className?: string }) {
  return <Icon className={className}>{uiShapes[name]}</Icon>;
}

/**
 * The arrow on anything that opens and closes in place (a section, a row, a details panel): points right when closed,
 * down when open. The one disclosure arrow in the app. Without `open`, it follows the <details> whose title it is in.
 */
export function Disclosure({ open, className = 'h-4 w-4' }: { open?: boolean; className?: string }) {
  const turn = open === undefined ? '[details[open]>summary_&]:rotate-90' : open ? 'rotate-90' : '';
  return <UiIcon name="chevronRight" className={`${className} text-faint transition-transform ${turn}`} />;
}

// The drawings for each CourseIconKey (names and keys: lib/courseIcons.ts).
const courseShapes: Record<CourseIconKey, ReactNode> = {
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 19V5M9 7h6" />
    </>
  ),
  science: (
    <>
      <path d="M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3" />
      <path d="M7.5 15h9" />
    </>
  ),
  calculator: (
    <>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <path d="M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  code: <path d="M16 18l6-6-6-6M8 6l-6 6 6 6" />,
  art: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1.1.9-2 2-2h2.3A3.7 3.7 0 0 0 21 8.8C21 5.5 17 3 12 3z" />
      <path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </>
  ),
  health: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5 1.1-1.1a5.5 5.5 0 0 0 0-7.8z" />,
  physics: (
    <>
      <circle cx="12" cy="12" r="1" />
      <ellipse cx="12" cy="12" rx="10" ry="4" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    </>
  ),
  history: <path d="M3 21h18M5 18h14M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 3L3 9h18z" />,
  writing: <path d="M17 3l4 4L8 20l-5 1 1-5z" />,
  business: (
    <>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
    </>
  ),
  nature: <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10zM2 22c2-6 6-9 9-10" />,
};

export function CourseIconShape({ iconKey, className }: { iconKey: CourseIconKey; className?: string }) {
  return <Icon className={className}>{courseShapes[iconKey]}</Icon>;
}

/** A course's chosen icon, drawn in its color. */
export function CourseIcon({ courseId, className }: { courseId: number; className?: string }) {
  const colorOf = useCourseColors();
  const iconOf = useCourseIcons();
  return (
    <span style={{ color: colorOf(courseId) }} className="flex">
      <CourseIconShape iconKey={iconOf(courseId)} className={className} />
    </span>
  );
}
