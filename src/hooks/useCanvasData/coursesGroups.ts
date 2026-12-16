import { useApi, useAuth } from '../../context/AuthContext';
import type { CourseState } from '../../api/types';
import { useQuery } from '../useQuery';

// --- Courses and groups (past and future courses, favorites, student groups, personal files) -------------------------

/** The student's groups, each with Canvas's menu for it (token mode). */
/** The student's groups. `enabled: false` (the sidebar with Groups switched off) asks nothing. */
export function useMyGroups(enabled = true) {
  const api = useApi();
  return useQuery(enabled ? 'groups' : 'groups:off', async () => (enabled ? api.getMyGroups() : []));
}

export function useGroup(groupId: number) {
  const api = useApi();
  return useQuery(`group:${groupId}`, () => api.getGroup(groupId));
}

/** The parts of a group's page; each null when the group does not show it. `enabled: false` (not in the group's menu) skips the request. */
function useGroupPart<T>(part: string, groupId: number, enabled: boolean, load: () => Promise<T | null>) {
  return useQuery(enabled ? `group${part}:${groupId}` : 'groupPart:none', async () => (enabled ? load() : null));
}
export function useGroupAnnouncements(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Announcements', groupId, enabled, () => api.getGroupAnnouncements(groupId));
}
export function useGroupDiscussions(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Discussions', groupId, enabled, () => api.getGroupDiscussions(groupId));
}
export function useGroupPages(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Pages', groupId, enabled, () => api.getGroupPages(groupId));
}
export function useGroupFiles(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Files', groupId, enabled, () => api.getGroupFiles(groupId));
}
export function useGroupMembers(groupId: number, enabled = true) {
  const api = useApi();
  return useGroupPart('Members', groupId, enabled, () => api.getGroupMembers(groupId));
}

/** A course's groups (null when Canvas does not list them to students). */
export function useCourseGroups(courseId: number, enabled = true) {
  const api = useApi();
  return useQuery(enabled ? `courseGroups:${courseId}` : 'courseGroups:none', async () => (enabled ? api.getCourseGroups(courseId) : null));
}

/** Someone's Canvas profile, read once their card opens (`userId` null: nothing). Null when the school refuses it. */
export function usePersonProfile(userId: number | null) {
  const api = useApi();
  return useQuery(userId == null ? 'personProfile:none' : `personProfile:${userId}`, async () => (userId == null ? null : api.getPersonProfile(userId)));
}

/**
 * One folder of `context`'s files (`users/self`: the student's own, "My files"; `courses/<id>`: a course's Files area),
 * with its subfolders and files: the root folder when `folderId` is null. Folders Canvas hides from the student are
 * left out. `enabled: false` (no token) reads nothing.
 */
export function useFolder(context: string, folderId: number | null, enabled = true) {
  const api = useApi();
  const prefix = context === 'users/self' ? 'myFolder' : `folder:${context}`;
  return useQuery(!enabled ? `${prefix}:none` : `${prefix}:${folderId ?? 'root'}`, async () => {
    if (!enabled) return null;
    const folder = folderId == null ? await api.getRootFolder(context) : await api.getFolder(folderId);
    const [folders, files] = await Promise.all([api.getSubfolders(folder.id), api.getFolderFiles(folder.id)]);
    return {
      folder,
      folders: folders.filter((f) => !f.hidden_for_user).sort((a, b) => a.name.localeCompare(b.name)),
      files: [...files].sort((a, b) => a.display_name.localeCompare(b.display_name)),
    };
  });
}

/** The student's own files, one folder at a time (My files). */
export function useMyFolder(folderId: number | null, enabled = true) {
  return useFolder('users/self', folderId, enabled);
}

/** How much of the student's file space is used (token mode). */
export function useFileQuota(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'fileQuota' : 'fileQuota:none', async () => (enabled ? api.getFileQuota() : null));
}

/** Every folder of the student's files, by full name: where something can be moved (asked once a move starts). */
export function useAllMyFolders(enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? 'myFolders:all' : 'myFolders:none', async () =>
    enabled ? [...(await api.getAllFolders('users/self'))].filter((f) => !f.hidden_for_user).sort((a, b) => (a.full_name ?? a.name).localeCompare(b.full_name ?? b.name)) : [],
  );
}

/** Past (`completed`) or future (`invited_or_pending`) courses, read only once the student asks for them. */
export function useOtherCourses(state: CourseState, enabled: boolean) {
  const api = useApi();
  return useQuery(enabled ? `courses:${state}` : 'courses:none', async () => (enabled ? api.getOtherCourses(state) : null));
}

/**
 * The school's course catalogue, the courses whose name matches `search` (token mode; null until asked for, and
 * elsewhere). Keyed by the quoted search, so no search can look like another key.
 */
export function useCourseCatalogue(search: string | null) {
  const api = useApi();
  const ask = useAuth().source === 'token' && search !== null;
  return useQuery(ask ? `catalogue:${JSON.stringify(search)}` : 'catalogue:none', async () => (ask ? api.searchCatalogue(search!) : null));
}

/** Whether the school's course catalogue lists any course (token mode; elsewhere false). Asks for one course. */
export function useHasCatalogue() {
  const api = useApi();
  const ask = useAuth().source === 'token';
  return useQuery(ask ? 'catalogueAny' : 'catalogueAny:none', async () => (ask ? (await api.searchCatalogue('', 1)).courses.length > 0 : false));
}

/** The courses the student may have Canvas make an ePub of, with the latest one (token mode; elsewhere []). */
export function useEpubCourses() {
  const api = useApi();
  const ask = useAuth().source === 'token';
  return useQuery(ask ? 'epubCourses' : 'epubCourses:none', async () => (ask ? api.getEpubCourses() : []));
}

/** The ids of the student's starred courses (token mode; elsewhere an empty set). */
export function useFavoriteCourseIds() {
  const api = useApi();
  const token = useAuth().source === 'token';
  return useQuery(token ? 'favorites' : 'favorites:none', async () => (token ? new Set(await api.getFavoriteCourseIds()) : new Set<number>()));
}
