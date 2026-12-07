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
