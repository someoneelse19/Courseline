// The student's Canvas account (account-search): profile, picture, notification preferences, ePortfolios and
// Smart Search.

import { CanvasApiError, type CanvasClient } from '../client';
import type { UserProfile, AvatarOption, CanvasAccount, CanvasProfileChange, CommunicationChannel, EPortfolio, HistoryEntry, SmartSearchResult, NotificationFrequency, NotificationPreference } from '../types';
import { orHidden } from './shared';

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
      if (!option) throw new CanvasApiError('Canvas did not offer the uploaded picture as a profile picture.', 0, 'unknown');
      await client.send<unknown>('PUT', '/users/self', { user: { avatar: { token: option.token } } });
    },

    /** The student's email addresses in Canvas (the channels notifications are sent to), confirmed or not. */
    getEmailChannels: async (): Promise<CommunicationChannel[]> =>
      (await client.getAll<CommunicationChannel>('/users/self/communication_channels')).filter((c) => c.type === 'email'),

    getNotificationPreferences: async (channelId: number): Promise<NotificationPreference[]> =>
      (await client.get<{ notification_preferences: NotificationPreference[] }>(`/users/self/communication_channels/${channelId}/notification_preferences`))
        .notification_preferences ?? [],

    /** Every notification of one category (its parameterized name, lib/notifications.ts categoryKey) to one frequency. */
    setNotificationCategory: (channelId: number, category: string, frequency: NotificationFrequency) =>
      client.send<unknown>('PUT', `/users/self/communication_channels/${channelId}/notification_preference_categories/${encodeURIComponent(category)}`, {
        notification_preferences: { frequency },
      }),

    /**
     * What the student opened in Canvas lately, newest first: Canvas keeps three weeks and leaves out visits through
     * the API (so nothing opened in Courseline is in it). The first 50; [] when Canvas refuses.
     */
    getHistory: async (): Promise<HistoryEntry[]> => (await orHidden(() => client.getUpTo<HistoryEntry>('/users/self/history', { per_page: 50 }, 50, 1)))?.items ?? [],

    /** The student's own ePortfolios that are not deleted ([] when Canvas refuses: ePortfolios off at the school). */
    getEPortfolios: async (): Promise<EPortfolio[]> =>
      ((await orHidden(() => client.getAll<EPortfolio>('/users/self/eportfolios'))) ?? []).filter((e) => e.workflow_state !== 'deleted'),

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
