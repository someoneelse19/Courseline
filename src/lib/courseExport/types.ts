import type { Assignment, AssignmentGroup, Module, Page, Submission } from '../../api/types';
import { type QuizResult } from '../quizResults';

// Builds the contents of the "AI export": a folder of Markdown a language model can read to teach
// the course. Pure (no network, no DOM beyond htmlToMarkdown), so it is easy to test; the fetching
// and zipping live in courseExportRunner.ts.
//
//   README.md        how to use the folder with an AI + a map of everything in it
//   ALL_TEXT.md      all the text in one file (paste into a chat, or give to a tool that takes one file)
//   syllabus.md
//   units/NN-*.md    each unit (module) in the instructor's order, with its pages and assignments inline
//   pages/*.md       every wiki page
//   assignments/*.md every assignment: instructions, due date, points, rubric
//   files/*          the original files (optional)
//   files-text/*.md  text pulled out of those files (PDF, Word, PowerPoint, Excel, text, code)
//   grades.md        (optional) the student's scores, the course total, and quiz results; each assignment
//                    then also gets a "Your result" part (score, feedback, rubric, which questions were wrong)
//   manifest.json    the same map, for programs

export interface ExportFileInfo {
  id: number;
  name: string;
  size: number;
  contentType?: string;
  /** Where the original sits in the folder, if it was included. */
  path?: string;
  /** Where its extracted text sits, and the text. */
  textPath?: string;
  text?: string;
  /** Why the file is missing or only partly there (too big, download failed, no text found, …). */
  note?: string;
}

export interface ExportInput {
  course: { id: number; name: string; code?: string; term?: string };
  syllabusHtml: string | null;
  modules: Module[];
  pages: Page[];
  assignments: Assignment[];
  files: ExportFileInfo[];
  generatedAt: Date;
  /**
   * Set when the export includes images: where each picture that is not a Canvas file (an outside link, a pasted-in
   * data: image) was saved, by its src. Canvas-file pictures use their file's path.
   */
  images?: Map<string, string>;
  /** The student's own results; leaving it out keeps the export free of grades. */
  grades?: ExportGrades;
}

export interface ExportGrades {
  /** Canvas's own course total, when it shows one. */
  total?: { current?: number | null; final?: number | null; grade?: string | null };
  /** The gradebook groups (weights, drop rules, class statistics); may be empty. */
  groups: AssignmentGroup[];
  weighted: boolean;
  /** The student's submission per assignment id, with teacher comments and rubric scores when Canvas gave them. */
  submissions: Map<number, Submission>;
  /** Question-by-question quiz results, when asked for. */
  quizzes: QuizResult[];
}

export interface ExportDoc {
  path: string;
  title: string;
  kind: 'readme' | 'all' | 'syllabus' | 'grades' | 'unit' | 'page' | 'assignment' | 'file-text' | 'manifest';
  content: string;
}
