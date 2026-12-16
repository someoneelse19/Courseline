// The course menu and its tabs: outcomes, conferences, collaborations, module item sequences.

import type { Module, ModuleItem } from './modules';

/**
 * One entry of a course's Canvas menu, as the student sees it (GET /courses/:id/tabs). `id` is Canvas's: "home",
 * "discussions", "quizzes"… and "context_external_tool_<tool id>" for an external (LTI) tool.
 */
export interface CourseTab {
  id: string;
  label: string;
  type: 'internal' | 'external' | string;
  html_url: string;
  full_url?: string;
  position?: number;
  hidden?: boolean;
}
// --- Course tabs (syllabus, outcomes, conferences, collaborations) ---

/** One learning outcome with the student's own result (from `outcome_rollups`). */
export interface OutcomeResult {
  id: number;
  title: string;
  /** The student's rollup score; null when nothing has been assessed yet. */
  score: number | null;
  points_possible?: number;
  mastery_points?: number;
  /** Score at or above the mastery points; null when not assessed or the outcome has no mastery points. */
  mastered: boolean | null;
  /** The outcome's rating that the score reaches ("Exceeds Mastery"…), when it has ratings. */
  rating?: string;
}

/** One past assessment of an outcome (Tools tab → Outcomes → Past results). */
export interface OutcomeAttempt {
  id: string;
  score: number | null;
  possible?: number;
  /** When it was submitted or assessed. */
  assessedAt?: string;
  /** What it was assessed on (an assignment, a quiz…), and that item's Canvas address. */
  on?: string;
  url?: string;
}

/** A web conference (BigBlueButton…) in a course. `join_url` and `url` may be null, depending on the conference type. */
export interface Conference {
  id: number;
  title: string;
  conference_type?: string;
  description?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
  long_running?: boolean;
  url?: string | null;
  join_url?: string | null;
}

/** A collaboration (a shared Google or Microsoft document) the student can open. */
export interface Collaboration {
  id: number;
  title?: string | null;
  description?: string | null;
  collaboration_type?: string;
  url?: string | null;
  user_name?: string | null;
  updated_at?: string | null;
}

// ── modules-links: module progress and the module item sequence ──

/** What completes a module item. `completed` is the student's own state (sent to students only). */
export interface ModuleCompletionRequirement {
  type: 'must_view' | 'must_submit' | 'must_contribute' | 'min_score' | 'min_percentage' | 'must_mark_done' | string;
  min_score?: number;
  min_percentage?: number;
  completed?: boolean;
}

/** GET /courses/:id/module_item_sequence: where an item sits in its module(s), with the items before and after it. */
export interface ModuleItemSequence {
  items: Array<{ prev: ModuleItem | null; current: ModuleItem | null; next: ModuleItem | null }>;
  modules?: Array<Pick<Module, 'id' | 'name'>>;
}
