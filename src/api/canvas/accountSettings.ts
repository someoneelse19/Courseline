// Settings kept in the student's Canvas account: time zone and language, email addresses and phones, access tokens, and
// the inbox's signature and automatic reply.

import { CanvasApiError, type CanvasClient } from '../client';
import type { CanvasRegion, CanvasToken, CommunicationChannel, InboxSettings } from '../types';
import { orHidden } from './shared';

const INBOX_FIELDS = 'useSignature signature useOutOfOffice outOfOfficeFirstDate outOfOfficeLastDate outOfOfficeSubject outOfOfficeMessage';
const INBOX_SETTINGS = `query CourselineInboxSettings { myInboxSettings { ${INBOX_FIELDS} } }`;
const SAVE_INBOX_SETTINGS = `mutation CourselineSaveInboxSettings($input: UpdateMyInboxSettingsInput!) {
  updateMyInboxSettings(input: $input) { myInboxSettings { ${INBOX_FIELDS} } errors { message } }
}`;

const NO_INBOX_SETTINGS: InboxSettings = {
  useSignature: false,
  signature: null,
  useOutOfOffice: false,
  outOfOfficeFirstDate: null,
  outOfOfficeLastDate: null,
  outOfOfficeSubject: null,
  outOfOfficeMessage: null,
};

export function accountSettingsApi(client: CanvasClient) {
  return {
    /** The profile says the time zone; only /users/self says the language. */
    getRegion: async (): Promise<CanvasRegion> => {
      const [profile, user] = await Promise.all([
        client.get<{ time_zone?: string | null }>('/users/self/profile'),
        client.get<{ locale?: string | null; effective_locale?: string | null }>('/users/self'),
      ]);
      return { timeZone: profile.time_zone ?? null, locale: user.locale || null, effectiveLocale: user.effective_locale ?? null };
    },
    /** Changes the time zone and/or the language (one of Canvas's own codes). */
    setRegion: (change: { time_zone?: string; locale?: string }) => client.send<unknown>('PUT', '/users/self', { user: change }),

    /** The student's email addresses and phones, confirmed or not (push devices are not contacts). */
    getContacts: async (): Promise<CommunicationChannel[]> =>
      (await client.getAll<CommunicationChannel>('/users/self/communication_channels')).filter((c) => (c.type === 'email' || c.type === 'sms') && c.workflow_state !== 'retired'),
    /** Canvas sends the new address or phone something to confirm; until then it is `unconfirmed` and gets nothing else. */
    addContact: (type: 'email' | 'sms', address: string) => client.send<CommunicationChannel>('POST', '/users/self/communication_channels', { communication_channel: { type, address } }),
    /** Canvas refuses the ones the school put there, unless it lets students change them. */
    removeContact: (id: number) => client.send<unknown>('DELETE', `/users/self/communication_channels/${id}`),

    /** The access tokens the student made, null where Canvas keeps the list to its own page. */
    getTokens: (): Promise<CanvasToken[] | null> => orHidden(() => client.getAll<CanvasToken>('/users/self/user_generated_tokens')),
    /** Deletes one: whatever uses it stops working at once. */
    deleteToken: (id: number) => client.send<unknown>('DELETE', `/users/self/tokens/${id}`),

    /**
     * The inbox's signature and automatic reply (GraphQL only), all off when never set. null when the school has not
     * turned these settings on: Canvas then answers with an error.
     */
    getInboxSettings: async (): Promise<InboxSettings | null> => {
      try {
        const { myInboxSettings } = await client.graphql<{ myInboxSettings: InboxSettings | null }>(INBOX_SETTINGS);
        return myInboxSettings ?? NO_INBOX_SETTINGS;
      } catch (err) {
        if (err instanceof CanvasApiError && /inbox settings/i.test(err.message)) return null;
        throw err;
      }
    },
    saveInboxSettings: async (settings: InboxSettings): Promise<InboxSettings> => {
      type Answer = { updateMyInboxSettings: { myInboxSettings: InboxSettings | null; errors: { message: string }[] | null } | null };
      const { updateMyInboxSettings: saved } = await client.graphql<Answer>(SAVE_INBOX_SETTINGS, { input: settings });
      if (saved?.errors?.length) throw new CanvasApiError(saved.errors[0].message, 400, 'unknown');
      return saved?.myInboxSettings ?? settings;
    },
  };
}
