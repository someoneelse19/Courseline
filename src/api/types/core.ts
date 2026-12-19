// Minimal Canvas API types — only the fields this app reads.
// Canvas responses contain many more fields; add them here as you need them.
// Reference: https://canvas.instructure.com/doc/api/

// QUIRK: Canvas IDs are JSON numbers, but they are 64-bit and in some sharded
// installs can exceed Number.MAX_SAFE_INTEGER (cross-shard IDs look like
// "10000000000123"). If you ever see IDs mangled, send the header
// `Accept: application/json+canvas-string-ids` to get them as strings.
export type CanvasId = number;

export interface UserProfile {
  id: CanvasId;
  name: string;
  short_name?: string;
  primary_email?: string;
  login_id?: string; // the student's own login (at some schools, their student ID)
  avatar_url?: string;
}

export interface Enrollment {
  type: 'student' | 'teacher' | 'ta' | 'observer' | 'designer' | string;
  enrollment_state: string;
  // QUIRK: these only appear when you request include[]=total_scores, and are
  // null when the instructor hides totals or no work has been graded yet.
  computed_current_score?: number | null; // percent, based on graded work only
  computed_final_score?: number | null; // percent, ungraded work counts as 0
  computed_current_grade?: string | null; // letter grade, if the course uses a scheme
  computed_final_grade?: string | null;
  estimated?: boolean; // extension mode only: worked out by Courseline, not Canvas's own total
  // Grades area: with include[]=current_grading_period_scores (and total_scores), on courses that have grading periods.
  has_grading_periods?: boolean;
  totals_for_all_grading_periods_option?: boolean; // whether students may see the "All grading periods" total
  current_grading_period_id?: CanvasId | null;
  current_grading_period_title?: string | null;
  current_period_computed_current_score?: number | null;
  current_period_computed_current_grade?: string | null;
  // GET /courses/:id/enrollments (grading_period_id=… gives that period's figures).
  grades?: { current_score?: number | null; final_score?: number | null; current_grade?: string | null; final_grade?: string | null };
}

export interface Term {
  id: CanvasId;
  name: string;
  start_at?: string | null;
  end_at?: string | null;
}

export interface Course {
  id: CanvasId;
  // QUIRK: courses restricted by date (e.g. a past term) come back WITHOUT a
  // name and with access_restricted_by_date: true. We filter those out.
  name?: string;
  // Canvas's own name when `name` is a nickname (Canvas sends it for its own nicknames; Courseline sets it for the
  // nicknames chosen in Settings).
  original_name?: string;
  course_code?: string;
  workflow_state?: string;
  access_restricted_by_date?: boolean;
  start_at?: string | null; // the course's own dates, when the school sets them (classes do; communities usually not)
  end_at?: string | null;
  created_at?: string | null;
  term?: Term; // include[]=term
  // Whether the instructor weights assignment groups (vs. a plain points total).
  apply_assignment_group_weights?: boolean;
  enrollments?: Enrollment[]; // present on /users/self/courses
  syllabus_body?: string | null; // HTML; only with include[]=syllabus_body
  default_view?: 'wiki' | 'modules' | 'syllabus' | 'assignments' | 'feed' | string; // the course's Canvas home page
  // Grades area.
  hide_final_grades?: boolean; // the teacher hides the course total from students (Canvas then sends no total)
  restrict_quantitative_data?: boolean; // include[]=restrict_quantitative_data: students see letters, not points or percents
  grading_standard_id?: CanvasId | null; // the course's letter grading scheme (null: none chosen; Canvas's default if letters are on)
}
