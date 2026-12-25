// The student's Canvas account (account-search): profile, picture, notification preferences, ePortfolios and
// Smart Search.

import { t } from '../../i18n';
import { CanvasApiError, type CanvasClient } from '../client';
import type { UserProfile, AvatarOption, CanvasAccount, CanvasProfileChange, CommunicationChannel, EPortfolio, HelpLink, HistoryEntry, SmartSearchResult, NotificationFrequency, NotificationPreference, CanvasCourseStyles } from '../types';
import { orHidden } from './shared';

/** Each of the student's courses with whether it may notify them. */
/**
 * Whether each course may notify the student. QUIRK: the switch is a field of the user, asked once per course
 * (`notificationPreferencesEnabled(contextType: Course, courseId:)`), as Canvas's own course notification page asks it;
 * there is no such field on Course. One alias per course (`c<id>`); ids are numbers, so they go in as they are.
 */
const courseNotificationsQuery = (courseIds: readonly number[]) =>
  `query CourseNotifications($userId: ID!) { legacyNode(_id: $userId, type: User) { ... on User { ${courseIds
    .map((id) => `c${Number(id)}: notificationPreferencesEnabled(contextType: Course, courseId: "${Number(id)}")`)
    .join(' ')} } } }`;

/** Canvas's per-course notification switch (the course's "Enable notifications" on Canvas's Notifications page). */
const MUTE_COURSE = `mutation MuteCourse($courseId: ID!, $enabled: Boolean!) {
  updateNotificationPreferences(input: { contextType: Course, courseId: $courseId, enabled: $enabled }) { errors { message } }
}`;

export function accountApi(client: CanvasClient) {
  return {
    // --- account-search: Canvas profile, notification preferences, ePortfolios, course search ---

    /**
     * The student's Canvas profile for Settings. The profile has the bio; only /users/self says what the school lets
     * the student change (`permissions`) and whether pronouns are on (the field is sent only then).
     */
    getCanvasAccount: async (): Promise<CanvasAccount> => {
      const [profile, user] = await Promise.all([
        client.get<UserProfile & { bio?: string | null }>('/users/self/profile'),
        client.get<{ pronouns?: string | null; avatar_url?: string; permissions?: { can_update_name?: boolean; can_update_avatar?: boolean } }>('/users/self'),
      ]);
      return toCanvasAccount(profile, user);
    },

    /** Changes the student's own name, display name, bio or pronouns; Canvas answers 401/403 where the school does not allow it. */
    updateCanvasProfile: (change: CanvasProfileChange) => client.send<unknown>('PUT', '/users/self', { user: change }),

    getAvatarOptions: () => client.get<AvatarOption[]>('/users/self/avatars'),

    setAvatar: (token: string) => client.send<unknown>('PUT', '/users/self', { user: { avatar: { token } } }),

    /**
     * A new profile picture: uploaded to the student's "profile pictures" folder (as Canvas's own page does), then
     * chosen through the token Canvas lists for it among the avatar options.
     */
    uploadAvatar: async (file: File) => {
      const uploaded = await client.uploadFile('/users/self/files', file, { parent_folder_path: 'profile pictures' });
      const option = (await client.get<AvatarOption[]>('/users/self/avatars')).find((o) => o.type === 'attachment' && o.id === uploaded.id);
      if (!option) throw new CanvasApiError(t('Canvas did not offer the uploaded picture as a profile picture.'), 0, 'unknown');
      await client.send<unknown>('PUT', '/users/self', { user: { avatar: { token: option.token } } });
    },

    /** The student's email addresses and push devices in Canvas (the channels notifications are sent to), confirmed or not. */
    getNotificationChannels: async (): Promise<CommunicationChannel[]> =>
      (await client.getAll<CommunicationChannel>('/users/self/communication_channels')).filter((c) => c.type === 'email' || c.type === 'push'),

    getNotificationPreferences: async (channelId: number): Promise<NotificationPreference[]> =>
      (await client.get<{ notification_preferences: NotificationPreference[] }>(`/users/self/communication_channels/${channelId}/notification_preferences`))
        .notification_preferences ?? [],

    /** Every notification of one category (its parameterized name, lib/notifications.ts categoryKey) to one frequency. */
    setNotificationCategory: (channelId: number, category: string, frequency: NotificationFrequency) =>
      client.send<unknown>('PUT', `/users/self/communication_channels/${channelId}/notification_preference_categories/${encodeURIComponent(category)}`, {
        notification_preferences: { frequency },
      }),

    /**
     * Whether each of the student's courses may send them notifications (Canvas's per-course switch on its
     * Notifications page, GraphQL `notificationPreferencesEnabled` on the user), by course id, for the given courses.
     * A course Canvas does not answer for is left out.
     */
    getCourseNotifications: async (userId: number, courseIds: readonly number[]): Promise<Record<number, boolean>> => {
      if (!courseIds.length) return {};
      // partial: an answer with errors still carries the courses Canvas could read.
      const data = await client.graphql<{ legacyNode?: Record<string, boolean | null> | null }>(courseNotificationsQuery(courseIds), { userId: String(userId) }, { partial: true });
      const node = data.legacyNode ?? {};
      return Object.fromEntries(courseIds.filter((id) => typeof node[`c${id}`] === 'boolean').map((id) => [id, node[`c${id}`] as boolean]));
    },

    /** Mutes a course's notifications (false) or lets them through again, whatever the categories say. */
    setCourseNotifications: async (courseId: number, enabled: boolean) => {
      const data = await client.graphql<{ updateNotificationPreferences?: { errors?: { message: string }[] | null } | null }>(MUTE_COURSE, { courseId: String(courseId), enabled });
      const problem = data.updateNotificationPreferences?.errors?.[0];
      if (problem) throw new CanvasApiError(problem.message, 400, 'unknown');
    },

    // --- Course nicknames, colors and dashboard order, as Canvas keeps them (Settings → Courses: in step with Canvas) ---

    /** Canvas's own nicknames, colors and dashboard order of the student's courses, by course id. */
    getCanvasCourseStyles: async (): Promise<CanvasCourseStyles> => {
      const [nicknames, colors, positions] = await Promise.all([
        client.getAll<{ course_id: number; nickname: string }>('/users/self/course_nicknames'),
        client.get<{ custom_colors?: Record<string, string> }>('/users/self/colors'),
        client.get<{ dashboard_positions?: Record<string, number> }>('/users/self/dashboard_positions'),
      ]);
      const byCourse = <T,>(entries: Record<string, T> | undefined) =>
        Object.fromEntries(Object.entries(entries ?? {}).flatMap(([code, v]) => (/^course_\d+$/.test(code) ? [[Number(code.slice(7)), v]] : [])));
      return { nicknames: Object.fromEntries(nicknames.map((n) => [n.course_id, n.nickname])), colors: byCourse(colors.custom_colors), positions: byCourse(positions.dashboard_positions) };
    },

    /** Sets a course's Canvas nickname (Canvas takes fewer than 60 characters), or with '' removes it. */
    setCanvasNickname: (courseId: number, nickname: string) =>
      nickname
        ? client.send<unknown>('PUT', `/users/self/course_nicknames/${courseId}`, { nickname })
        : client.send<unknown>('DELETE', `/users/self/course_nicknames/${courseId}`),

    /** Sets a course's color in Canvas (`#rrggbb`). */
    setCanvasCourseColor: (courseId: number, hex: string) => client.send<unknown>('PUT', `/users/self/colors/course_${courseId}`, { hexcode: hex }),

    /** Puts the courses in this order on Canvas's dashboard (first is 0). */
    setCanvasCourseOrder: (courseIds: number[]) =>
      client.send<unknown>('PUT', '/users/self/dashboard_positions', { dashboard_positions: Object.fromEntries(courseIds.map((id, i) => [`course_${id}`, i])) }),

    /**
     * One page of what the student opened in Canvas lately, newest first (`next` undefined for the first): Canvas keeps
     * three weeks and leaves out visits through the API (so nothing opened in Courseline is in it). QUIRK: most pages
     * are empty and the next one is still linked; see lib/canvasHistory.ts, which reads it all. An empty last page
     * when Canvas refuses.
     */
    getHistoryPage: async (next?: string): Promise<{ items: HistoryEntry[]; next: string | null }> =>
      (await orHidden(() => client.getPage<HistoryEntry>('/users/self/history', { per_page: 100 }, next))) ?? { items: [], next: null },

    /** The student's own ePortfolios that are not deleted (null when Canvas refuses: ePortfolios off at the school). */
    getEPortfolios: async (): Promise<EPortfolio[] | null> =>
      (await orHidden(() => client.getAll<EPortfolio>('/users/self/eportfolios')))?.filter((e) => e.workflow_state !== 'deleted') ?? null,

    /**
     * The school's Help menu as Canvas shows it to students (`GET /accounts/self/help_links`): the links the school
     * set, else Canvas's own, keeping those meant for students or everyone. null when Canvas does not let the student
     * read them (it may keep them to its own pages).
     */
    getHelpLinks: async (): Promise<HelpLink[] | null> => {
      const answer = await orHidden(() => client.get<{ custom_help_links?: HelpLink[]; default_help_links?: HelpLink[] } | HelpLink[]>('/accounts/self/help_links'));
      if (!answer) return null;
      const links = Array.isArray(answer) ? answer : answer.custom_help_links?.length ? answer.custom_help_links : (answer.default_help_links ?? []);
      return links.filter(
        (l) => !!l && typeof l.text === 'string' && typeof l.url === 'string' && (!l.available_to || l.available_to.some((who) => who === 'user' || who === 'student')),
      );
    },

    /**
     * Canvas Smart Search (beta, semantic): the course's pages, assignments, announcements and discussions closest to
     * `q`, closest first. Canvas sends `{ results: [...] }` (the docs show a bare list; both are read). Throws when the
     * feature is off at the school, so the caller can fall back to its own word search.
     */
    smartSearch: async (courseId: number, q: string): Promise<SmartSearchResult[]> => {
      const data = await client.get<SmartSearchResult[] | { results?: SmartSearchResult[] }>(`/courses/${courseId}/smartsearch`, { q });
      const results = Array.isArray(data) ? data : (data?.results ?? []);
      return [...results].sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    },
  };
}

// --- account-search ---

/** See getCanvasAccount. */
export function toCanvasAccount(
  profile: UserProfile & { bio?: string | null },
  user: { pronouns?: string | null; avatar_url?: string; permissions?: { can_update_name?: boolean; can_update_avatar?: boolean } },
): CanvasAccount {
  return {
    id: profile.id,
    name: profile.name,
    short_name: profile.short_name,
    bio: profile.bio ?? null,
    avatar_url: user.avatar_url ?? profile.avatar_url,
    pronouns: user.pronouns ?? null,
    pronounsEnabled: 'pronouns' in user,
    canUpdateName: user.permissions?.can_update_name === true,
    canUpdateAvatar: user.permissions?.can_update_avatar === true,
  };
}
