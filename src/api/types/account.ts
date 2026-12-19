// The student's Canvas account: profile, notification preferences, help links, ePortfolios, Smart Search.

import type { CanvasId } from './core';

// --- account-search: Canvas profile, notification preferences, ePortfolios, course search ---

/**
 * The student's Canvas profile as Settings shows it: GET /users/self/profile with what only GET /users/self says
 * (whether the school lets them change their name or picture, and pronouns when the school turned pronouns on).
 */
export interface CanvasAccount {
  id: CanvasId;
  name: string;
  short_name?: string;
  /** Needs profiles turned on at the school; null or missing otherwise. */
  bio?: string | null;
  avatar_url?: string;
  /** Present (maybe null) only when the school has pronouns turned on. */
  pronouns?: string | null;
  pronounsEnabled: boolean;
  canUpdateName: boolean;
  canUpdateAvatar: boolean;
}

/** The profile fields a student may try to change (PUT /users/self, `user[…]`). */
export interface CanvasProfileChange {
  name?: string;
  short_name?: string;
  bio?: string;
  pronouns?: string;
}

/** One picture Canvas offers as the student's avatar (GET /users/self/avatars). */
export interface AvatarOption {
  type: 'gravatar' | 'attachment' | 'no_pic' | string;
  url: string;
  token: string;
  display_name: string;
  /** Attachments only: the file's id. */
  id?: CanvasId;
}

export interface CommunicationChannel {
  id: CanvasId;
  type: 'email' | 'push' | 'sms' | string;
  address: string;
  workflow_state: 'active' | 'unconfirmed' | string;
  position?: number;
}

export type NotificationFrequency = 'immediately' | 'daily' | 'weekly' | 'never';

export interface NotificationPreference {
  notification: string;
  /** The category as Canvas names it ("Due Date" or "due_date"). */
  category: string;
  frequency: NotificationFrequency;
}

/** One entry of the school's Help menu in Canvas (`GET /accounts/self/help_links`). */
export interface HelpLink {
  id?: string;
  text: string;
  subtext?: string | null;
  /** A web address, an address inside Canvas, or a `#…` action of Canvas's own page (`#teacher_feedback`, `#create_ticket`). */
  url: string;
  type?: 'default' | 'custom' | string;
  /** Who sees it: `user` (everyone signed in), `student`, `teacher`, `observer`, `admin`, `unenrolled`. */
  available_to?: string[];
}

export interface EPortfolio {
  id: CanvasId;
  user_id: CanvasId;
  name: string;
  public?: boolean;
  workflow_state: 'active' | 'deleted' | string;
  updated_at?: string;
}

/** A Smart Search (beta) match: GET /courses/:id/smartsearch. */
export interface SmartSearchResult {
  content_id: CanvasId;
  content_type: string;
  title: string;
  body?: string;
  html_url: string;
  distance?: number;
}

// --- Settings kept in the student's Canvas account (api/canvas/accountSettings.ts) ---

/** The time zone Canvas shows dates in and the language of its pages and emails. */
export interface CanvasRegion {
  /** An IANA name ("Europe/Madrid"); null when Canvas did not say. */
  timeZone: string | null;
  /** The language the student chose; null: the school's. */
  locale: string | null;
  /** The one Canvas uses now. */
  effectiveLocale: string | null;
}

/** An access token the student made (GET /users/self/user_generated_tokens). The token itself is never sent again. */
export interface CanvasToken {
  id: CanvasId;
  purpose?: string | null;
  /** Its first characters and "...". */
  visible_token?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  last_used_at?: string | null;
  workflow_state?: string;
}

/** Canvas's inbox settings: the signature and the automatic reply while away. */
export interface InboxSettings {
  useSignature: boolean;
  signature: string | null;
  useOutOfOffice: boolean;
  /** ISO date-times: the start of the first day and the end of the last. */
  outOfOfficeFirstDate: string | null;
  outOfOfficeLastDate: string | null;
  outOfOfficeSubject: string | null;
  outOfOfficeMessage: string | null;
}
