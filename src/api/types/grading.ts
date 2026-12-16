// Grades area: grading periods and letter grading schemes.

import type { CanvasId } from './core';

// --- Grades area: grading periods ---

/** GET /courses/:id/grading_periods (`{ grading_periods: [...] }`). Canvas does not say whether the set is weighted. */
export interface GradingPeriod {
  id: CanvasId;
  title: string;
  start_date?: string | null;
  end_date?: string | null;
  close_date?: string | null;
  weight?: number | null; // percent of the course total, when the periods are weighted
  is_closed?: boolean;
}

// Grades area: letter grading schemes.

/** One letter of a scheme: `value` is the lowest share (0 to 1) of the points that earns it. */
export interface GradingSchemeRow {
  name: string;
  value: number;
}

/** GET /courses/:id/grading_standards/:id (only the fields read here). `points_based` schemes still give `value` as a share. */
export interface GradingStandard {
  id: number;
  title?: string;
  points_based?: boolean;
  scaling_factor?: number;
  grading_scheme: GradingSchemeRow[];
}
