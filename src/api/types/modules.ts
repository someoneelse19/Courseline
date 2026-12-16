// Units (Canvas modules), their items and mastery paths, course files and upcoming events.

import type { Assignment } from './assignments';
import type { CanvasId } from './core';
import type { ModuleCompletionRequirement } from './courseTabs';

export interface ModuleItem {
  id: CanvasId;
  module_id: CanvasId;
  position: number;
  title: string;
  indent?: number; // nesting level inside the unit
  type: 'File' | 'Page' | 'Discussion' | 'Assignment' | 'Quiz' | 'SubHeader' | 'ExternalUrl' | 'ExternalTool' | string;
  content_id?: CanvasId; // id of the underlying file/assignment/etc. (absent for SubHeader/ExternalUrl)
  html_url?: string; // opens the item inside Canvas
  external_url?: string; // ExternalUrl items
  page_url?: string; // Page items: the wiki page slug (html_url points at /modules/items/:id, NOT the page)
  content_details?: { locked_for_user?: boolean; lock_explanation?: string; unlock_at?: string | null; size?: number; due_at?: string | null };
  completion_requirement?: ModuleCompletionRequirement; // what completes the item, for the module's progress
  /** Only with include[]=mastery_paths on a unit's items, and only on an item that has them. */
  mastery_paths?: MasteryPaths | null;
}

/**
 * The mastery paths after one unit item (Canvas's conditional release): the sets of assignments the student's score on
 * it unlocks. `locked` until it is graded; with more than one set for the score, the student picks one.
 */
export interface MasteryPaths {
  locked?: boolean;
  assignment_sets?: MasteryPathSet[];
  selected_set_id?: CanvasId | null;
  awarded_assignment_ids?: CanvasId[];
}
/** One choice of a mastery path. Canvas lists its assignments as assignment_set_associations (older: assignments). */
export interface MasteryPathSet {
  id: CanvasId;
  position?: number;
  assignment_set_associations?: MasteryPathAssignment[];
  assignments?: MasteryPathAssignment[];
}
export interface MasteryPathAssignment {
  assignment_id: CanvasId;
  model?: { id?: CanvasId; name?: string; points_possible?: number | null; due_at?: string | null; submission_types?: string[] } | null;
}

// A Canvas "module" is what instructors use as a unit/week/chapter.
export interface Module {
  id: CanvasId;
  name: string;
  position: number;
  state?: 'locked' | 'unlocked' | 'started' | 'completed';
  unlock_at?: string | null;
  prerequisite_module_ids?: CanvasId[]; // modules to complete before this one opens
  require_sequential_progress?: boolean; // items must be completed in order
  completed_at?: string | null;
  items_count?: number;
  // QUIRK: `items` is omitted when a module has more than 50 items; getModules() fetches those separately.
  items?: ModuleItem[];
}

export interface CourseFile {
  id: CanvasId;
  display_name: string;
  filename: string;
  url: string; // download URL, pre-signed with a verifier so it works without a session
  size: number; // bytes
  'content-type'?: string;
  updated_at?: string;
  locked?: boolean;
  hidden?: boolean;
}

// /users/self/upcoming_events returns a mix of assignments and calendar events.
export interface UpcomingEvent {
  id: string | number; // string like "assignment_123" for assignments
  title: string;
  type: 'assignment' | 'event' | string;
  html_url: string;
  start_at: string | null;
  end_at: string | null;
  context_code?: string; // "course_123" | "user_456" | "group_789"
  assignment?: Assignment;
}
