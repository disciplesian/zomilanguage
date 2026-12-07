import { Platform } from 'react-native';

/**
 * Client for the Zomi Language Portal backend routes (roles, verification,
 * admin dashboard). All calls require the signed-in user's access token.
 */

export type PortalRole = 'user' | 'viewer' | 'moderator' | 'editor' | 'admin' | 'superadmin';
export type Capability = 'view' | 'content' | 'moderate' | 'manage' | 'super';
/** Roles that can be given from the console (never superadmin). */
export type AssignableRole = Exclude<PortalRole, 'superadmin'>;

const ROLE_CAPS: Record<PortalRole, Capability[]> = {
  user: [],
  viewer: ['view'],
  moderator: ['view', 'moderate'],
  editor: ['view', 'content'],
  admin: ['view', 'content', 'moderate', 'manage'],
  superadmin: ['view', 'content', 'moderate', 'manage', 'super'],
};

export function capabilitiesFor(role: string): Capability[] {
  return ROLE_CAPS[role as PortalRole] ?? [];
}

export function roleCan(role: string | undefined, cap: Capability): boolean {
  return capabilitiesFor(role ?? 'user').includes(cap);
}

const ERROR_MESSAGES: Record<string, string> = {
  reauth_required: 'For safety, sign out and sign in again before making this change.',
  superadmin_protected: 'The super admin account cannot be changed.',
  superadmin_only: 'Only the super admin can make or remove admins.',
  own_role: 'You cannot change your own role.',
  not_found: 'That account was not found.',
  missing_value: 'Fill in both fields first.',
  same_language: 'Pick two different languages.',
  invalid_weekly_limit: 'Weekly limit must be a whole number from 0 to 1000.',
  invalid_max_words: 'Word limit must be a whole number from 100 to 100,000.',
  daily_limit: 'Daily limit reached. Please try again tomorrow.',
  rate_limited: 'Too many at once. Please wait a moment.',
  not_pending: 'Someone already decided this one.',
  not_open: 'This report was already handled.',
  invalid_dates: 'The end date must be after the start date.',
  blocked: 'This device cannot send right now.',
};
export type VerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface PortalProfile {
  userId: string;
  email: string;
  name: string | null;
  role: PortalRole;
  capabilities: Capability[];
  verified: boolean;
  verificationStatus: VerificationStatus;
  translationCount: number;
  joinedAt: string;
}

export interface PortalUserRecord {
  userId: string;
  email: string;
  name: string | null;
  role: PortalRole;
  verified: boolean;
  verificationStatus: VerificationStatus;
  verificationReason: string;
  requestedAt: string | null;
  translationCount: number;
  joinedAt: string;
}

export interface AdminOverview {
  totalUsers: number;
  totalTranslations: number;
  translationsToday: number;
  verifiedUsers: number;
  pendingVerifications: number;
  topUsers: { userId: string; email: string; name: string | null; total: number }[];
  recentTranslations: {
    userId: string;
    email: string;
    name: string | null;
    sourceText: string;
    translatedText: string;
    targetLanguage: string;
    model: string | null;
    confidence: number;
    wordCount: number;
    createdAt: string;
  }[];
}

const getBaseUrl = (): string => {
  const url = process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL || process.env.EXPO_PUBLIC_RORK_API_BASE_URL;
  if (url && url.length > 0) return url.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    return window.location.origin;
  }
  return 'https://zomilanguage-backend.rork.app';
};

async function portalFetch(
  path: string,
  token: string,
  init?: RequestInit
): Promise<Record<string, unknown>> {
  const res = await fetch(`${getBaseUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(body.error ?? `HTTP ${res.status}`);
    if (code === 'unauthorized') {
      throw new Error('Your session expired. Please sign in again.');
    }
    if (code === 'forbidden') {
      throw new Error('You do not have permission to do this.');
    }
    const friendly = ERROR_MESSAGES[code];
    if (friendly) throw new Error(friendly);
    throw new Error(code);
  }
  return body;
}

export async function fetchPortalProfile(token: string): Promise<PortalProfile> {
  const body = await portalFetch('/api/portal/me', token);
  return {
    userId: String(body.userId ?? ''),
    email: String(body.email ?? ''),
    name: (body.name as string | null) || null,
    role: (body.role as PortalRole) ?? 'user',
    capabilities: capabilitiesFor(String(body.role ?? 'user')),
    verified: body.verified === true,
    verificationStatus: (body.verificationStatus as VerificationStatus) ?? 'none',
    translationCount: Number(body.translationCount ?? 0),
    joinedAt: String(body.joinedAt ?? ''),
  };
}

export async function requestVerification(token: string, reason: string): Promise<void> {
  await portalFetch('/api/portal/verification/request', token, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function fetchAdminOverview(token: string): Promise<AdminOverview> {
  const body = await portalFetch('/api/admin/overview', token);
  return {
    totalUsers: Number(body.totalUsers ?? 0),
    totalTranslations: Number(body.totalTranslations ?? 0),
    translationsToday: Number(body.translationsToday ?? 0),
    verifiedUsers: Number(body.verifiedUsers ?? 0),
    pendingVerifications: Number(body.pendingVerifications ?? 0),
    topUsers: Array.isArray(body.topUsers) ? (body.topUsers as AdminOverview['topUsers']) : [],
    recentTranslations: Array.isArray(body.recentTranslations)
      ? (body.recentTranslations as AdminOverview['recentTranslations'])
      : [],
  };
}

export async function fetchAdminUsers(token: string): Promise<PortalUserRecord[]> {
  const body = await portalFetch('/api/admin/users', token);
  return Array.isArray(body.users) ? (body.users as PortalUserRecord[]) : [];
}

export async function setAdminUserRole(
  token: string,
  userId: string,
  role: AssignableRole,
  note = ''
): Promise<void> {
  await portalFetch('/api/admin/role', token, {
    method: 'POST',
    body: JSON.stringify({ userId, role, note }),
  });
}

export async function decideAdminVerification(
  token: string,
  userId: string,
  decision: 'approve' | 'reject'
): Promise<void> {
  await portalFetch('/api/admin/verification', token, {
    method: 'POST',
    body: JSON.stringify({ userId, decision }),
  });
}

export interface MissingWordRow {
  word: string;
  source: 'english' | 'zomi';
  hits: number;
  firstSeen: string;
  lastSeen: string;
}

export interface VerifiedSummary {
  /** Answers in the window, split by where they came from. */
  answers: { correction: number; verified: number; memory: number; ai: number };
  missing: MissingWordRow[];
  corrections: number;
}

/** Staff: answer sources over the last `days` days and the missing-word queue. */
export async function fetchVerifiedSummary(token: string, days = 7): Promise<VerifiedSummary> {
  const body = await portalFetch(`/api/admin/verified?days=${days}`, token);
  const answers = { correction: 0, verified: 0, memory: 0, ai: 0 };
  if (Array.isArray(body.days)) {
    for (const row of body.days as { kind?: string; count?: number }[]) {
      const k = row.kind as keyof typeof answers;
      if (k in answers) answers[k] += Number(row.count ?? 0);
    }
  }
  return {
    answers,
    missing: Array.isArray(body.missing) ? (body.missing as MissingWordRow[]) : [],
    corrections: Number(body.corrections ?? 0),
  };
}

/**
 * Editor: saves an exact answer that wins over the dictionary and the AI on
 * every app within a minute. Used by "Add to dictionary" for missing words.
 */
export async function saveCorrection(
  token: string,
  input: { text: string; source: 'english' | 'zomi'; target: 'english' | 'zomi'; translation: string; note?: string }
): Promise<void> {
  await portalFetch('/api/admin/corrections', token, { method: 'POST', body: JSON.stringify(input) });
}

export async function dismissMissingWord(token: string, word: string, source: string): Promise<void> {
  await portalFetch('/api/admin/missing-words/dismiss', token, {
    method: 'POST',
    body: JSON.stringify({ word, source }),
  });
}

export interface DocumentOverview {
  settings: { weeklyLimit: number; maxWords: number; updatedAt: string } | null;
  week: { start: string; documents: number; words: number; people: number };
  totals: { documents: number; done: number; translating: number; failed: number; wordsTotal: number; wordsVerified: number };
  userLimits: { userId: string; weeklyLimit: number; email: string | null; updatedAt: string }[];
}

export async function fetchDocumentOverview(token: string): Promise<DocumentOverview> {
  const body = await portalFetch('/api/admin/documents', token);
  return {
    settings: (body.settings as DocumentOverview['settings']) ?? null,
    week: (body.week as DocumentOverview['week']) ?? { start: '', documents: 0, words: 0, people: 0 },
    totals: (body.totals as DocumentOverview['totals']) ?? {
      documents: 0, done: 0, translating: 0, failed: 0, wordsTotal: 0, wordsVerified: 0,
    },
    userLimits: Array.isArray(body.userLimits) ? (body.userLimits as DocumentOverview['userLimits']) : [],
  };
}

export async function saveDocumentSettings(token: string, weeklyLimit: number, maxWords: number): Promise<void> {
  await portalFetch('/api/admin/documents/settings', token, {
    method: 'POST',
    body: JSON.stringify({ weeklyLimit, maxWords }),
  });
}

export async function setUserDocumentLimit(token: string, userId: string, weeklyLimit: number | null): Promise<void> {
  await portalFetch('/api/admin/documents/user-limit', token, {
    method: 'POST',
    body: JSON.stringify({ userId, weeklyLimit }),
  });
}

export interface BlockEntry {
  value: string;
  kind: 'device' | 'network';
  note: string;
  createdAt: string;
}

export interface GuardStatus {
  blocks: BlockEntry[];
  guestCallsLast10Min: number;
  brakeThreshold: number;
  brakeEngaged: boolean;
}

/** Moderator: the block list and the guest safety brake. */
export async function fetchGuardStatus(token: string): Promise<GuardStatus> {
  const body = await portalFetch('/api/admin/guard', token);
  return {
    blocks: Array.isArray(body.blocks) ? (body.blocks as BlockEntry[]) : [],
    guestCallsLast10Min: Number(body.guestCallsLast10Min ?? 0),
    brakeThreshold: Number(body.brakeThreshold ?? 0),
    brakeEngaged: body.brakeEngaged === true,
  };
}

export async function blockClient(token: string, value: string, kind: 'device' | 'network', note: string): Promise<void> {
  await portalFetch('/api/admin/block', token, { method: 'POST', body: JSON.stringify({ value, kind, note }) });
}

export async function unblockClient(token: string, value: string): Promise<void> {
  await portalFetch('/api/admin/block', token, { method: 'DELETE', body: JSON.stringify({ value }) });
}

// ---- Review queue, feedback inbox, reports and announcements ----

export interface SuggestionRow {
  id: string;
  zomi: string;
  english: string;
  example: string | null;
  partOfSpeech: string | null;
  by: string;
  createdAt: string;
}

export type FeedbackStatus = 'new' | 'in_progress' | 'resolved' | 'closed';

export interface FeedbackRow {
  id: string;
  type: 'bug' | 'feature' | 'translation' | 'general';
  title: string;
  content: string;
  status: FeedbackStatus;
  staffNote: string;
  appVersion: string | null;
  deviceInfo: string | null;
  email: string;
  name: string | null;
  createdAt: string;
  reply?: string | null;
  repliedAt?: string | null;
  emailed?: boolean;
}

export interface ReportRow {
  id: string;
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  reason: string;
  signedIn: boolean;
  createdAt: string;
}

export interface ModerationData {
  counts: { suggestions: number; feedback: number; reports: number };
  suggestions: SuggestionRow[];
  feedback: FeedbackRow[];
  reports: ReportRow[];
}

export async function fetchModeration(token: string): Promise<ModerationData> {
  const body = await portalFetch('/api/admin/moderation', token);
  const counts = (body.counts ?? {}) as Partial<ModerationData['counts']>;
  return {
    counts: {
      suggestions: Number(counts.suggestions ?? 0),
      feedback: Number(counts.feedback ?? 0),
      reports: Number(counts.reports ?? 0),
    },
    suggestions: Array.isArray(body.suggestions) ? (body.suggestions as SuggestionRow[]) : [],
    feedback: Array.isArray(body.feedback) ? (body.feedback as FeedbackRow[]) : [],
    reports: Array.isArray(body.reports) ? (body.reports as ReportRow[]) : [],
  };
}

export async function decideSuggestion(
  token: string,
  input: { id: string; decision: 'approved' | 'rejected'; zomi?: string; english?: string; note?: string }
): Promise<void> {
  await portalFetch('/api/admin/suggestions/decide', token, { method: 'POST', body: JSON.stringify(input) });
}

export async function updateFeedback(token: string, id: string, status: FeedbackStatus, note?: string): Promise<void> {
  await portalFetch('/api/admin/feedback/update', token, { method: 'POST', body: JSON.stringify({ id, status, note }) });
}

/** Staff: a reply the sender sees under My messages. Marks the message resolved. */
export async function replyFeedback(token: string, id: string, reply: string): Promise<void> {
  await portalFetch('/api/admin/feedback/reply', token, { method: 'POST', body: JSON.stringify({ id, reply }) });
}

export async function resolveReport(
  token: string,
  input:
    | { id: string; status: 'dismissed' }
    | { id: string; status: 'fixed'; sourceText: string; translation: string; sourceLang: string; targetLang: string }
): Promise<void> {
  await portalFetch('/api/admin/reports/resolve', token, { method: 'POST', body: JSON.stringify(input) });
}

export type AnnouncementPlatform = 'all' | 'ios' | 'android' | 'web';

export interface Announcement {
  id: string;
  title: string;
  body: string;
  platform: AnnouncementPlatform;
  startsAt: string;
  endsAt: string | null;
  createdAt?: string;
}

export async function fetchAdminAnnouncements(token: string): Promise<Announcement[]> {
  const body = await portalFetch('/api/admin/announcements', token);
  return Array.isArray(body.announcements) ? (body.announcements as Announcement[]) : [];
}

export async function saveAnnouncement(
  token: string,
  input: { id?: string; title: string; body: string; platform: AnnouncementPlatform; startsAt?: string | null; endsAt?: string | null }
): Promise<void> {
  await portalFetch('/api/admin/announcements', token, { method: 'POST', body: JSON.stringify(input) });
}

export async function deleteAnnouncement(token: string, id: string): Promise<void> {
  await portalFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, token, { method: 'DELETE' });
}

/** Public: live announcements for this platform. Never throws. */
export async function fetchAnnouncements(): Promise<Announcement[]> {
  try {
    const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
    const res = await fetch(`${getBaseUrl()}/api/announcements?platform=${platform}`);
    if (!res.ok) return [];
    const body = (await res.json()) as { announcements?: Announcement[] };
    return Array.isArray(body.announcements) ? body.announcements : [];
  } catch {
    return [];
  }
}

async function publicPost(
  path: string,
  payload: Record<string, unknown>,
  opts: { authToken?: string | null; anonymousId?: string | null }
): Promise<void> {
  const res = await fetch(`${getBaseUrl()}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.authToken ? { Authorization: `Bearer ${opts.authToken}` } : {}),
      ...(opts.anonymousId ? { 'X-Anonymous-Id': opts.anonymousId } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    const code = String(body.error ?? `HTTP ${res.status}`);
    throw new Error(ERROR_MESSAGES[code] ?? 'Could not send. Please try again.');
  }
}

/** Anyone: report a translation that looks wrong. Staff see it in Reports. */
export function reportTranslation(
  input: { sourceText: string; translatedText: string; sourceLang: string; targetLang: string; reason?: string },
  opts: { authToken?: string | null; anonymousId?: string | null }
): Promise<void> {
  return publicPost('/api/reports', input, opts);
}

/** Anyone: suggest a word. Editors approve it before it becomes verified. */
export function suggestWord(
  input: { zomi: string; english: string; example?: string; partOfSpeech?: string },
  opts: { authToken?: string | null; anonymousId?: string | null }
): Promise<void> {
  return publicPost('/api/suggestions', input, opts);
}

export type SubmissionKind = 'feedback' | 'report' | 'suggestion';
export type SubmissionStatus = 'new' | 'in_progress' | 'resolved' | 'closed';

export interface MySubmission {
  kind: SubmissionKind;
  id: string;
  title: string;
  detail: string | null;
  status: SubmissionStatus;
  createdAt: string;
  updatedAt: string;
  reply?: string | null;
  repliedAt?: string | null;
}

/** The caller's own suggestions, reports and feedback (signed in, or this device). */
export async function fetchMySubmissions(opts: {
  authToken?: string | null;
  anonymousId?: string | null;
}): Promise<MySubmission[]> {
  const res = await fetch(`${getBaseUrl()}/api/my-submissions`, {
    headers: {
      ...(opts.authToken ? { Authorization: `Bearer ${opts.authToken}` } : {}),
      ...(opts.anonymousId ? { 'X-Anonymous-Id': opts.anonymousId } : {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as { items?: MySubmission[]; error?: string };
  if (!res.ok) throw new Error(ERROR_MESSAGES[String(body.error)] ?? 'Could not load your reports.');
  return Array.isArray(body.items) ? body.items : [];
}

/** Staff: register this phone for alerts, or turn them on or off. Returns whether alerts are on. */
export async function registerStaffPushDevice(token: string, deviceToken: string, enabled?: boolean): Promise<boolean> {
  const body = await portalFetch('/api/admin/push-device', token, {
    method: 'POST',
    body: JSON.stringify({ deviceToken, ...(typeof enabled === 'boolean' ? { enabled } : {}) }),
  });
  return body.enabled !== false;
}

/** Signing out: this phone stops getting staff alerts. Never throws. */
export async function forgetPushDevice(deviceToken: string): Promise<void> {
  try {
    await fetch(`${getBaseUrl()}/api/push-device/forget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceToken }),
    });
  } catch {
    // Offline: the server still checks the role before each alert.
  }
}

/** Anyone: send feedback. A signed-in person's email comes from their account. */
export function sendFeedback(
  input: { type: string; title: string; content: string; email?: string; deviceInfo?: string; appVersion?: string },
  opts: { authToken?: string | null; anonymousId?: string | null }
): Promise<void> {
  return publicPost('/api/feedback', input, opts);
}

export interface EntryExample {
  english: string;
  zomi: string;
}

/**
 * Fetches two AI-generated example sentences (English + Zomi) for a verified
 * dictionary entry. Guests are served while their anonymous free-tier
 * allowance lasts; viewing examples does not draw it down.
 */
export async function fetchEntryExamples(
  entry: { english: string; zomi: string; pos?: string },
  opts?: { authToken?: string; anonymousId?: string }
): Promise<EntryExample[]> {
  const res = await fetch(`${getBaseUrl()}/api/dictionary/examples`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(opts?.authToken ? { Authorization: `Bearer ${opts.authToken}` } : {}),
      ...(opts?.anonymousId ? { 'X-Anonymous-Id': opts.anonymousId } : {}),
    },
    body: JSON.stringify({
      english: entry.english,
      zomi: entry.zomi,
      pos: entry.pos ?? '',
      anonymousId: opts?.anonymousId ?? '',
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? `HTTP ${res.status}`));
  return Array.isArray(body.examples) ? (body.examples as EntryExample[]) : [];
}
