/**
 * What the history sync endpoint accepts. Pure functions (no request, database
 * or env) so they can be tested on their own: backend/tests/sync-rules.test.ts.
 *
 * Each signed-in account keeps up to MAX_SYNC_TRANSLATIONS translations and up
 * to MAX_SYNC_DELETED deletion markers. A deletion marker is the key of a
 * translation the person removed plus when, so another device does not bring
 * it back. Clients key a translation by SHA-256 of "<target>::<trimmed
 * lowercased source>", which is 64 hex characters.
 */

export const MAX_SYNC_TRANSLATIONS = 200;
export const MAX_SYNC_DELETED = 500;
export const MAX_SYNC_TEXT = 5000;
const MAX_KEY = 64;

export interface SyncTranslation {
  key: string;
  sourceText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
  confidence: number;
  model: string | null;
  createdAt: number;
  updatedAt: number;
  isFavorite: boolean;
}

export interface SyncDeletion {
  key: string;
  deletedAt: number;
}

export interface SyncPush {
  /** null means "leave the saved glossary as it is". */
  glossary: unknown[] | null;
  translations: SyncTranslation[];
  /** null means "leave the saved deletion markers as they are". */
  deleted: SyncDeletion[] | null;
}

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function time(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
}

export function syncLanguageCode(v: unknown): string {
  if (typeof v !== "string") return "english";
  const t = v.trim().toLowerCase().slice(0, 32);
  return /^[a-z][a-z_]*$/.test(t) ? t : "english";
}

export function sanitizeSyncGlossary(input: unknown): unknown[] | null {
  if (input === undefined || input === null) return null;
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 200)
    .map((item: Record<string, unknown>) => ({
      id: str(item?.id, 64) || `g_${Math.random().toString(36).slice(2)}`,
      term: str(item?.term, 200),
      meaning: str(item?.meaning, 400),
      createdAt: time(item?.createdAt),
    }))
    .filter((t) => t.term && t.meaning);
}

export function sanitizeSyncTranslations(input: unknown): SyncTranslation[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: SyncTranslation[] = [];
  for (const raw of input.slice(0, MAX_SYNC_TRANSLATIONS)) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const key = str(item.key, MAX_KEY);
    const sourceText = str(item.sourceText, MAX_SYNC_TEXT);
    const translatedText = str(item.translatedText, MAX_SYNC_TEXT);
    if (!key || !sourceText.trim() || !translatedText.trim() || seen.has(key)) continue;
    seen.add(key);
    const createdAt = time(item.createdAt);
    out.push({
      key,
      sourceText,
      translatedText,
      sourceLanguage: syncLanguageCode(item.sourceLanguage),
      targetLanguage: syncLanguageCode(item.targetLanguage),
      confidence: typeof item.confidence === "number" && Number.isFinite(item.confidence)
        ? Math.max(0, Math.min(100, Math.round(item.confidence)))
        : 0,
      model: str(item.model, 64) || null,
      createdAt,
      updatedAt: time(item.updatedAt) || createdAt,
      isFavorite: item.isFavorite === true,
    });
  }
  return out;
}

export function sanitizeSyncDeleted(input: unknown): SyncDeletion[] | null {
  if (input === undefined || input === null) return null;
  if (!Array.isArray(input)) return [];
  const latest = new Map<string, number>();
  for (const raw of input.slice(0, MAX_SYNC_DELETED * 2)) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const key = str(item.key, MAX_KEY);
    const deletedAt = time(item.deletedAt);
    if (!key || !deletedAt) continue;
    latest.set(key, Math.max(latest.get(key) ?? 0, deletedAt));
  }
  return [...latest.entries()]
    .map(([key, deletedAt]) => ({ key, deletedAt }))
    .sort((a, b) => b.deletedAt - a.deletedAt)
    .slice(0, MAX_SYNC_DELETED);
}

/** Reads a push body. Returns an error code when the body is not an object. */
export function parseSyncPush(body: unknown): SyncPush | { error: "invalid_body" } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "invalid_body" };
  const b = body as Record<string, unknown>;
  return {
    glossary: sanitizeSyncGlossary(b.glossary),
    translations: sanitizeSyncTranslations(b.translations),
    deleted: sanitizeSyncDeleted(b.deleted),
  };
}
