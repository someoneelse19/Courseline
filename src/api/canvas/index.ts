// Canvas endpoints. One small function per resource, in the file of its topic; createCanvasApi gathers them.
// A new endpoint goes in its topic's file, and in src/extension/extensionApi/createExtensionApi.ts too.

export type { SubmissionReadState } from './assignments';
export { createCanvasApi, type CanvasApi } from './createCanvasApi';
export { PEOPLE_SEARCH_MAX, STUDENTS_FIRST } from './people';
export type { QuizAnswerWrite, QuizAttempt } from './quizzes';
