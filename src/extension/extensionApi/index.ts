// The app's reading of what the browser extension captured. createExtensionApi answers as the Canvas API does; the rest
// tells screens which courses, how fresh and what is missing.

export { sensibleStatistics } from '../valueChecks';
export { gradesPageGroups } from './assignments';
export { coverage, courseUpdatedAt, knownCourses, pinnedIds, workingCourses } from './courses';
export { createExtensionApi } from './createExtensionApi';
export { baseUrlOf, lastUpdatedAt, snapshotHost } from './dataset';
export { failingKinds, freshnessByType, type FreshnessKey } from './freshness';
export { mailFrom } from './mail';
export { modulesFromPage } from './modules';
export { normalizeIds } from './objects';
export { peopleFrom } from './people';
export { hiddenSections, SECTION_PATHS, type CourseSection } from './sections';
export { valueIssues } from './valueIssues';
