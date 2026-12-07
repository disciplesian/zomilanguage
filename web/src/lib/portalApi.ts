import { API_BASE_URL } from './config';

/** Client for the Zomi Translator backend (translation, account, admin). */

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

/** Retries a fetch on transient network errors with exponential backoff. */
async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  retries = 2,
  onRetry?: () => void
): Promise<Response> {
  let lastError: Error | undefined;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(input, init);
      // Retry on 5xx / 0-ish network errors, but not on 4xx (auth/bad request).
      if (res.status >= 500 && res.status < 600 && attempt < retries) {
        onRetry?.();
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
        continue;
      }
      return res;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      // Never retry an explicit abort — the caller already cancelled.
      if (lastError.name === 'AbortError' || (init?.signal?.aborted ?? false)) {
        throw lastError;
      }
      if (attempt < retries) {
        onRetry?.();
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
      }
    }
  }
  throw lastError ?? new Error('Network request failed');
}

const ERROR_MESSAGES: Record<string, string> = {
  reauth_required: 'For safety, sign out and sign in again before making this change.',
  superadmin_protected: 'The super admin account cannot be changed.',
  superadmin_only: 'Only the super admin can make or remove admins.',
  own_role: 'You cannot change your own role.',
  not_found: 'That item was not found. It may have been removed.',
  not_pending: 'Someone already decided on this suggestion.',
  not_open: 'Someone already handled this report.',
  invalid_dates: 'The end date must be after the start date.',
  invalid_platform: 'Pick who should see the announcement.',
  missing_value: 'Please fill in the required fields.',
  invalid_status: 'That status is not allowed.',
};

async function portalFetch(
  path: string,
  token: string,
  init?: RequestInit
): Promise<Record<string, unknown>> {
  const res = await fetchWithRetry(`${API_BASE_URL}${path}`, {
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
    if (code === 'unauthorized' || code === 'sign_in_required') {
      throw new Error('Your session expired. Please sign in again.');
    }
    if (code === 'forbidden') throw new Error('You do not have permission to do this.');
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

export interface AdminUsageModelRow {
  model: string;
  requests: number;
  errors: number;
  promptTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
}

export interface AdminUsageDayRow {
  day: string;
  requests: number;
  errors: number;
  promptTokens: number;
  outputTokens: number;
}

export type UsageAlertLevel = 'ok' | 'warning' | 'critical';

export interface AdminUsage {
  today: {
    date: string;
    requests: number;
    errors: number;
    promptTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
  byModel: AdminUsageModelRow[];
  rate: {
    requestsPerMinute: number;
    errorsPerMinute: number;
    tokensPerMinute: number;
    level: UsageAlertLevel;
    reasons: string[];
    thresholds: { rpmWarn: number; rpmCritical: number; errorsWarn: number; errorsCritical: number };
  };
  pricing: { inputUsdPerMillion: number; outputUsdPerMillion: number };
  lastFlushError: string;
  history: AdminUsageDayRow[];
  persistAvailable: boolean;
}

export async function fetchAdminUsage(token: string): Promise<AdminUsage> {
  const body = (await portalFetch('/api/admin/usage', token)) as {
    today?: Partial<AdminUsage['today']>;
    byModel?: unknown;
    rate?: Partial<AdminUsage['rate']>;
    pricing?: Partial<AdminUsage['pricing']>;
    lastFlushError?: unknown;
    history?: unknown;
    persistAvailable?: unknown;
  };
  return {
    today: {
      date: String(body.today?.date ?? ''),
      requests: Number(body.today?.requests ?? 0),
      errors: Number(body.today?.errors ?? 0),
      promptTokens: Number(body.today?.promptTokens ?? 0),
      outputTokens: Number(body.today?.outputTokens ?? 0),
      estimatedCostUsd: Number(body.today?.estimatedCostUsd ?? 0),
    },
    byModel: Array.isArray(body.byModel)
      ? (body.byModel as AdminUsageModelRow[]).map((row) => ({
          model: String(row.model ?? 'unknown'),
          requests: Number(row.requests ?? 0),
          errors: Number(row.errors ?? 0),
          promptTokens: Number(row.promptTokens ?? 0),
          outputTokens: Number(row.outputTokens ?? 0),
          estimatedCostUsd: Number(row.estimatedCostUsd ?? 0),
        }))
      : [],
    rate: {
      requestsPerMinute: Number(body.rate?.requestsPerMinute ?? 0),
      errorsPerMinute: Number(body.rate?.errorsPerMinute ?? 0),
      tokensPerMinute: Number(body.rate?.tokensPerMinute ?? 0),
      level: (body.rate?.level as UsageAlertLevel) ?? 'ok',
      reasons: Array.isArray(body.rate?.reasons) ? (body.rate.reasons as string[]) : [],
      thresholds: {
        rpmWarn: Number(body.rate?.thresholds?.rpmWarn ?? 8),
        rpmCritical: Number(body.rate?.thresholds?.rpmCritical ?? 12),
        errorsWarn: Number(body.rate?.thresholds?.errorsWarn ?? 3),
        errorsCritical: Number(body.rate?.thresholds?.errorsCritical ?? 6),
      },
    },
    pricing: {
      inputUsdPerMillion: Number(body.pricing?.inputUsdPerMillion ?? 0.3),
      outputUsdPerMillion: Number(body.pricing?.outputUsdPerMillion ?? 2.5),
    },
    lastFlushError: String(body.lastFlushError ?? ''),
    history: Array.isArray(body.history) ? (body.history as AdminUsageDayRow[]) : [],
    persistAvailable: body.persistAvailable === true,
  };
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

export interface DictionaryDatasetStatus {
  available: boolean;
  version: number;
  count: number;
  updatedAt: string;
  updatedBy: string;
  note: string | null;
  fileName: string | null;
}

/** Admin: status of the published dictionary dataset (version, count, updated). */
export async function fetchAdminDictionary(token: string): Promise<DictionaryDatasetStatus> {
  const body = await portalFetch('/api/admin/dictionary', token);
  if (body.available !== true) {
    return { available: false, version: 0, count: 0, updatedAt: '', updatedBy: '', note: null, fileName: null };
  }
  return {
    available: true,
    version: Number(body.version ?? 0),
    count: Number(body.count ?? 0),
    updatedAt: String(body.updatedAt ?? ''),
    updatedBy: String(body.updatedBy ?? ''),
    note: (body.note as string | null) || null,
    fileName: (body.fileName as string | null) || null,
  };
}

/** Admin: publish a new dictionary dataset version (payload is the normalized
 *  dictionary JSON built from the uploaded file). */
export async function importAdminDictionary(
  token: string,
  payload: string,
  fileName: string,
  note: string
): Promise<{ version: number; count: number }> {
  const body = await portalFetch('/api/admin/dictionary/import', token, {
    method: 'POST',
    body: JSON.stringify({ payload, fileName, note }),
  });
  return { version: Number(body.version ?? 0), count: Number(body.count ?? 0) };
}

/** Admin: record that a dataset export was downloaded (CSV or JSON bundle). */
export async function logDictionaryExport(
  token: string,
  format: 'csv' | 'json',
  count: number,
  scope: 'bundled' | 'import'
): Promise<void> {
  await portalFetch('/api/admin/dictionary/export', token, {
    method: 'POST',
    body: JSON.stringify({ format, count, scope }),
  });
}

export interface AuditEvent {
  id: string;
  action: string;
  userId: string;
  email: string;
  details: Record<string, unknown>;
  createdAt: string;
}

/** Admin: the central audit trail — recent admin actions with the acting
 *  user's ID, the specific action and its details. */
export async function fetchAuditLog(token: string): Promise<AuditEvent[]> {
  const body = await portalFetch('/api/admin/audit-log', token);
  return Array.isArray(body.events) ? (body.events as AuditEvent[]) : [];
}

export interface DictionaryVersion {
  version: number;
  kind: string;
  fileName: string;
  note: string;
  totalRows: number;
  createdBy: string;
  createdAt: string;
}

/** Admin: version history — every upload and entry mutation, newest first. */
/** One aggregated problem report (crash, error, or slow screen). No personal data. */
export interface ProblemRow {
  platform: string;
  appVersion: string;
  kind: 'crash' | 'error' | 'slow';
  signature: string;
  screen: string;
  total: number;
  firstSeen: string;
  lastSeen: string;
}

export async function fetchAdminProblems(token: string, days = 7): Promise<ProblemRow[]> {
  const body = await portalFetch(`/api/admin/problems?days=${days}`, token);
  return Array.isArray(body.problems) ? (body.problems as ProblemRow[]) : [];
}

export type AnswerSourceKind = 'correction' | 'verified' | 'memory' | 'ai';

export interface VerifiedDayRow {
  day: string;
  kind: AnswerSourceKind;
  count: number;
  wordsTotal: number;
  wordsVerified: number;
}

export interface MissingWordRow {
  word: string;
  source: 'english' | 'zomi';
  hits: number;
  firstSeen: string;
  lastSeen: string;
}

export interface CorrectionRow {
  id: number;
  source: string;
  target: string;
  text: string;
  translation: string;
  note: string;
  updatedAt: string;
}

export interface VerifiedCoverageData {
  days: VerifiedDayRow[];
  missing: MissingWordRow[];
  corrections: number;
  correctionList: CorrectionRow[];
}

/** Admin/editor: answer sources per day, the missing-word queue and corrections. */
export async function fetchVerifiedCoverage(token: string, days = 30): Promise<VerifiedCoverageData> {
  const body = await portalFetch(`/api/admin/verified?days=${days}`, token);
  return {
    days: Array.isArray(body.days) ? (body.days as VerifiedDayRow[]) : [],
    missing: Array.isArray(body.missing) ? (body.missing as MissingWordRow[]) : [],
    corrections: Number(body.corrections ?? 0),
    correctionList: Array.isArray(body.correctionList) ? (body.correctionList as CorrectionRow[]) : [],
  };
}

/** Saves an exact answer that wins over the dictionary and the AI on every app. */
export async function saveCorrection(
  token: string,
  input: { text: string; source: string; target: string; translation: string; note?: string }
): Promise<void> {
  await portalFetch('/api/admin/corrections', token, { method: 'POST', body: JSON.stringify(input) });
}

export async function deleteCorrection(token: string, id: number): Promise<void> {
  await portalFetch(`/api/admin/corrections/${id}`, token, { method: 'DELETE' });
}

// ---- Review queue, feedback inbox, reported translations, announcements ----
// Same server routes as the phone console, so both share one audit log.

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

/** Saves a reply the sender sees under My messages, and marks the message resolved. */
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
  input: {
    id?: string;
    title: string;
    body: string;
    platform: AnnouncementPlatform;
    startsAt?: string | null;
    endsAt?: string | null;
  }
): Promise<void> {
  await portalFetch('/api/admin/announcements', token, { method: 'POST', body: JSON.stringify(input) });
}

export async function deleteAnnouncement(token: string, id: string): Promise<void> {
  await portalFetch(`/api/admin/announcements/${encodeURIComponent(id)}`, token, { method: 'DELETE' });
}

/** Public: live announcements for the website. Never throws. */
export async function fetchAnnouncements(): Promise<Announcement[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/announcements?platform=web`);
    if (!res.ok) return [];
    const body = (await res.json()) as { announcements?: Announcement[] };
    return Array.isArray(body.announcements) ? body.announcements : [];
  } catch {
    return [];
  }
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
  totals: {
    documents: number;
    done: number;
    translating: number;
    failed: number;
    wordsTotal: number;
    wordsVerified: number;
  };
  userLimits: { userId: string; weeklyLimit: number; email: string | null; updatedAt: string }[];
}

export async function fetchDocumentOverview(token: string): Promise<DocumentOverview> {
  const body = await portalFetch('/api/admin/documents', token);
  return body as unknown as DocumentOverview;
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

export async function fetchDictionaryHistory(token: string): Promise<DictionaryVersion[]> {
  const body = await portalFetch('/api/admin/dictionary/history', token);
  return Array.isArray(body.versions) ? (body.versions as DictionaryVersion[]) : [];
}

export interface PublishedDictionary {
  available: boolean;
  version: number;
  count: number;
  entries: string[][];
}

/** Admin: the full published dataset (source of truth for entry editing). */
export async function fetchAdminDictionaryEntries(token: string): Promise<PublishedDictionary> {
  const body = await portalFetch('/api/admin/dictionary/entries', token);
  if (body.available !== true) {
    return { available: false, version: 0, count: 0, entries: [] };
  }
  return {
    available: true,
    version: Number(body.version ?? 0),
    count: Number(body.count ?? 0),
    entries: Array.isArray(body.entries) ? (body.entries as string[][]) : [],
  };
}

/** Admin: add one entry to the published dataset. */
export async function addDictionaryEntry(token: string, entry: string[]): Promise<void> {
  await portalFetch('/api/admin/dictionary/entry', token, {
    method: 'POST',
    body: JSON.stringify({ entry }),
  });
}

/** Admin: edit one entry (original identifies the row to replace). */
export async function editDictionaryEntry(
  token: string,
  original: string[],
  entry: string[]
): Promise<void> {
  await portalFetch('/api/admin/dictionary/entry', token, {
    method: 'PUT',
    body: JSON.stringify({ original, entry }),
  });
}

/** Admin: delete one entry from the published dataset. */
export async function deleteDictionaryEntry(token: string, original: string[]): Promise<void> {
  await portalFetch('/api/admin/dictionary/entry', token, {
    method: 'DELETE',
    body: JSON.stringify({ original }),
  });
}

export interface LatestDictionary {
  version: number;
  count: number;
  entries: unknown;
}

/** Public: the latest published dictionary dataset (no auth). Used by the
 *  Dictionary page at startup to refresh the local dataset over the air. */
export async function fetchLatestDictionary(): Promise<LatestDictionary | null> {
  try {
    const res = await fetchWithRetry(`${API_BASE_URL}/api/dictionary/latest`);
    if (!res.ok) return null;
    const body = (await res.json()) as {
      available?: boolean;
      version?: number;
      count?: number;
      payload?: string;
    };
    if (body.available !== true || typeof body.payload !== 'string') return null;
    const parsed = JSON.parse(body.payload) as { entries?: unknown };
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) return null;
    return {
      version: Number(body.version ?? 0),
      count: Number(body.count ?? 0),
      entries: parsed.entries,
    };
  } catch {
    return null;
  }
}

export interface EntryExample {
  english: string;
  zomi: string;
}

/**
 * Fetches two AI-generated example sentences (English + Zomi) for a verified
 * dictionary entry. Public endpoint: guests are served while their anonymous
 * free-tier allowance lasts; viewing examples does not draw it down.
 */
export async function fetchEntryExamples(
  entry: { english: string; zomi: string; pos?: string },
  opts?: { token?: string | null; anonymousId?: string | null; signal?: AbortSignal }
): Promise<EntryExample[]> {
  let res: Response;
  try {
    res = await fetchWithRetry(`${API_BASE_URL}/api/dictionary/examples`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(opts?.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts?.anonymousId ? { 'X-Anonymous-Id': opts.anonymousId } : {}),
      },
      body: JSON.stringify({
        english: entry.english,
        zomi: entry.zomi,
        pos: entry.pos ?? '',
        anonymousId: opts?.anonymousId ?? '',
      }),
      signal: opts?.signal,
    });
  } catch (err) {
    if (opts?.signal?.aborted) throw err;
    throw new Error('offline');
  }
  if (!res.ok) {
    const failure = (await res.json().catch(() => ({}))) as { error?: unknown };
    throw new Error(String(failure.error ?? `HTTP ${res.status}`));
  }
  const body = (await res.json()) as { examples?: EntryExample[] };
  return Array.isArray(body.examples) ? body.examples : [];
}

export interface TranslationResult {
  text: string;
  model: string | null;
  confidence: number;
  alternatives: string[];
  /** verified | correction | memory | ai, when the server says. */
  source?: string;
  /** Verified words in the source text, for AI results. */
  coverage?: { total: number; verified: number; missing: string[] };
  /** The Zomi check could not confirm this answer. */
  needsReview?: boolean;
  usage?: UsageInfo;
}

export interface UsageInfo {
  authed: boolean;
  wordsUsed: number;
  wordLimit: number;
}

/** Machine-readable marker thrown when the guest daily allowance is used up. */
export const WORD_LIMIT_ERROR = 'WORD_LIMIT_REACHED';

/** Short, kind messages for the server's fair-use answers. */
export function friendlyServiceMessage(code: string | undefined): string | null {
  switch (code) {
    case 'rate_limited':
    case 'TOO_MANY_REQUESTS':
      return 'Lots of translations at once. Please wait a moment and try again.';
    case 'text_too_long':
      return "That's a long text. Please translate up to 500 characters at a time, or sign in for longer texts.";
    case 'invalid_text':
      return 'This text repeats the same letters over and over. Please enter a real word or sentence.';
    case 'dictionary_only':
      return 'Sentence translation is busy right now. Dictionary words still work. Please try again shortly.';
    case 'blocked':
      return "Translation isn't available on this device right now. Contact support@zomitranslator.com if this seems wrong.";
    default:
      return null;
  }
}

/** Permanently deletes the signed-in account and its synced data. */
export async function deleteAccount(token: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/portal/me`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Couldn't delete your account right now. Please try again.");
}

/**
 * Streams a translation from the backend. Signed-in users translate without
 * limits; guests draw down a daily allowance via `anonymousId`.
 */
export async function streamTranslation(
  input: {
    text: string;
    sourceLanguage?: string;
    targetLanguage: string;
    token?: string | null;
    anonymousId?: string | null;
  },
  onDelta: (chunk: string) => void,
  signal?: AbortSignal,
  onRetry?: () => void
): Promise<TranslationResult> {
  let res: Response;
  try {
    // One quick retry rides out a transient blip without a long wait.
    res = await fetchWithRetry(
      `${API_BASE_URL}/api/translate/stream`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
          ...(input.anonymousId ? { 'X-Anonymous-Id': input.anonymousId } : {}),
        },
        body: JSON.stringify({
          text: input.text,
          sourceLanguage: input.sourceLanguage ?? 'auto',
          targetLanguage: input.targetLanguage,
          anonymousId: input.anonymousId ?? undefined,
        }),
        signal,
      },
      1,
      onRetry
    );
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("You're offline. Dictionary words still work. Reconnect for sentences.");
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const code = typeof body.error === 'string' ? body.error : undefined;
    if (code === 'word_limit_reached') throw new Error(WORD_LIMIT_ERROR);
    const friendly = friendlyServiceMessage(code);
    if (friendly) throw new Error(friendly);
    if (res.status === 401) throw new Error('Your session expired. Please sign in again.');
    throw new Error("Translation didn't come through. Please try again.");
  }
  if (!res.body) throw new Error("Translation didn't come through. Please try again.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let streamed = '';
  let result: TranslationResult = { text: '', model: null, confidence: 0, alternatives: [] };

  const handleEvent = (rawEvent: string): void => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of rawEvent.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
    } catch {
      return;
    }
    if (eventName === 'delta') {
      const piece = String(payload.text ?? '');
      streamed += piece;
      onDelta(piece);
    } else if (eventName === 'done') {
      const finalText = String(payload.text ?? '') || streamed;
      const alternatives = Array.isArray(payload.alternatives)
        ? payload.alternatives
            .map((a) => (typeof a === 'string' ? a.trim() : ''))
            .filter((a) => a.length > 0 && a !== finalText)
            .slice(0, 2)
        : [];
      result = {
        text: finalText,
        model: (payload.model as string | null) ?? null,
        confidence: Number(payload.confidence ?? 0),
        alternatives: [...new Set(alternatives)],
        source: typeof payload.source === 'string' ? payload.source : undefined,
        coverage: parseCoverage(payload.coverage),
        needsReview: payload.review === 'needs_review',
      };
    } else if (eventName === 'usage') {
      result = {
        ...result,
        usage: {
          authed: payload.authed === true,
          wordsUsed: Number(payload.wordsUsed ?? 0),
          wordLimit: Number(payload.wordLimit ?? 0),
        },
      };
    } else if (eventName === 'error') {
      const code = typeof payload.code === 'string' ? payload.code : undefined;
      throw new Error(friendlyServiceMessage(code) ?? "Translation didn't come through. Please try again.");
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      handleEvent(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');
    }
  }
  if (buffer.trim().length > 0) handleEvent(buffer);

  if (!result.text) result = { text: streamed, model: result.model, confidence: 90, alternatives: result.alternatives };
  if (!result.text) throw new Error('No translation was returned. Please try again.');
  return result;
}

// ---- Contact form ----

export type ContactTopic = 'translation_fix' | 'question' | 'bug' | 'partnership' | 'other';

export const CONTACT_TOPICS: { id: ContactTopic; label: string }[] = [
  { id: 'translation_fix', label: 'Translation fix' },
  { id: 'question', label: 'Question' },
  { id: 'bug', label: 'Bug' },
  { id: 'partnership', label: 'Church or school partnership' },
  { id: 'other', label: 'Other' },
];

const CONTACT_ERRORS: Record<string, string> = {
  missing_value: 'Please write a little more in your message.',
  invalid_email: 'Please enter a valid email address so we can reply.',
  too_many_links: 'Please include no more than two links.',
  duplicate: 'You already sent this message. We will reply soon.',
  rate_limited: 'You have sent several messages in a short time. Please try again in an hour.',
  blocked: 'Messages cannot be sent from this browser right now.',
};

/** Anyone: the built-in contact form. Saved first, then emailed to support. */
export async function sendContact(
  input: {
    topic: ContactTopic;
    message: string;
    name?: string;
    email: string;
    sourceText?: string;
    translatedText?: string;
    website?: string;
    deviceInfo?: string;
  },
  opts: { token?: string | null; anonymousId?: string | null }
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/contact`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.anonymousId ? { 'X-Anonymous-Id': opts.anonymousId } : {}),
      },
      body: JSON.stringify({ ...input, anonymousId: opts.anonymousId ?? '', appVersion: 'web' }),
    });
  } catch {
    throw new Error('Could not send your message. Check your connection and try again.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(CONTACT_ERRORS[String(body.error)] ?? 'Could not send your message. Please try again.');
  }
}

/** Reads the text in a photo: { mimeType, data (base64) } → its lines, in order. */
export async function readPhotoText(input: {
  mimeType: string;
  data: string;
  token?: string | null;
  anonymousId?: string | null;
}): Promise<string[]> {
  let res: Response;
  try {
    res = await fetchWithRetry(`${API_BASE_URL}/api/media/read-photo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
        ...(input.anonymousId ? { 'X-Anonymous-Id': input.anonymousId } : {}),
      },
      body: JSON.stringify({ mimeType: input.mimeType, data: input.data, anonymousId: input.anonymousId ?? undefined }),
    }, 1);
  } catch {
    throw new Error("You're offline. Reconnect to read a photo.");
  }
  const body = (await res.json().catch(() => ({}))) as { lines?: string[]; error?: string };
  if (res.ok && Array.isArray(body.lines)) return body.lines;
  if (body.error === 'no_text') throw new Error('No text found. Try a closer, sharper photo.');
  if (body.error === 'photo_too_large') throw new Error('That photo is too large. Try a smaller one.');
  if (body.error === 'unsupported_photo') throw new Error('Use a JPEG, PNG or WebP photo.');
  if (res.status === 429) throw new Error('Too many photos at once. Wait a minute and try again.');
  throw new Error("Couldn't read the photo right now. Please try again.");
}

function parseCoverage(raw: unknown): TranslationResult['coverage'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = raw as Record<string, unknown>;
  const total = Number(c.total);
  const verified = Number(c.verified);
  if (!Number.isFinite(total) || !Number.isFinite(verified)) return undefined;
  const missing = Array.isArray(c.missing) ? c.missing.filter((w): w is string => typeof w === 'string').slice(0, 8) : [];
  return { total, verified, missing };
}

/** "Suggest a better translation": goes to the same review queue as the phone apps. */
export async function sendTranslationSuggestion(input: {
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  better: string;
  note: string;
  token: string | null;
  anonymousId: string;
}): Promise<void> {
  const reason = [input.better.trim() ? `Better translation: ${input.better.trim()}` : '', input.note.trim()]
    .filter(Boolean)
    .join('\n')
    .slice(0, 500);
  const res = await fetch(`${API_BASE_URL}/api/reports`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Anonymous-Id': input.anonymousId,
      ...(input.token ? { Authorization: `Bearer ${input.token}` } : {}),
    },
    body: JSON.stringify({
      sourceText: input.sourceText.slice(0, 2000),
      translatedText: input.translatedText.slice(0, 2000),
      sourceLang: input.sourceLang,
      targetLang: input.targetLang,
      reason,
      anonymousId: input.anonymousId,
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (body.error === 'rate_limited') throw new Error("You've sent a lot just now. Please try again in a few minutes.");
    throw new Error("Couldn't send your suggestion. Please try again.");
  }
}
