import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { API_BASE_URL } from '@/lib/config';
import { history, syncKeyOf, trimDeleted, type HistoryItem } from '@/lib/history';

const MAX_ITEMS = 200;

interface WireTranslation {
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

interface WireDeletion {
  key: string;
  deletedAt: number;
}

const lastChanged = (i: HistoryItem): number => i.updatedAt || i.createdAt;
const lang = (v: unknown): 'zomi' | 'english' => (v === 'zomi' ? 'zomi' : 'english');

/** Same merge as the iPhone and Android apps: newest change wins, removals stick. */
export async function mergeHistory(
  local: HistoryItem[],
  localDeleted: Record<string, number>,
  remote: HistoryItem[],
  remoteDeleted: Record<string, number>
): Promise<{ items: HistoryItem[]; deleted: Record<string, number> }> {
  const deleted: Record<string, number> = { ...localDeleted };
  for (const [k, at] of Object.entries(remoteDeleted)) {
    if ((deleted[k] ?? 0) < at) deleted[k] = at;
  }
  const byKey = new Map<string, HistoryItem>();
  for (const item of [...local, ...remote]) {
    const k = await syncKeyOf(item.sourceText, item.targetLanguage);
    const existing = byKey.get(k);
    if (existing && lastChanged(existing) >= lastChanged(item)) continue;
    byKey.set(k, item);
  }
  const items = [...byKey.entries()]
    .filter(([k, item]) => deleted[k] === undefined || deleted[k] < lastChanged(item))
    .map(([, item]) => item)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_ITEMS);
  return { items, deleted: trimDeleted(deleted) };
}

function fromWire(raw: unknown): HistoryItem | null {
  const t = (raw ?? {}) as Partial<WireTranslation>;
  if (typeof t.key !== 'string' || typeof t.sourceText !== 'string' || typeof t.translatedText !== 'string') return null;
  if (!t.sourceText.trim() || !t.translatedText.trim() || typeof t.createdAt !== 'number') return null;
  return {
    id: t.key,
    sourceText: t.sourceText,
    translatedText: t.translatedText,
    sourceLanguage: lang(t.sourceLanguage),
    targetLanguage: lang(t.targetLanguage),
    createdAt: t.createdAt,
    updatedAt: typeof t.updatedAt === 'number' && t.updatedAt > 0 ? t.updatedAt : t.createdAt,
    isFavorite: t.isFavorite === true,
    confidence: typeof t.confidence === 'number' ? t.confidence : 0,
    model: typeof t.model === 'string' ? t.model : null,
  };
}

let running = false;
let again = false;

async function syncOnce(getToken: () => Promise<string | null>): Promise<void> {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    const token = await getToken();
    if (!token) return;
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const pullRes = await fetch(`${API_BASE_URL}/api/sync/pull`, { method: 'POST', headers, body: '{}' });
    if (!pullRes.ok) throw new Error(`pull ${pullRes.status}`);
    const remote = (await pullRes.json()) as { translations?: unknown[]; deleted?: unknown[] };

    const remoteItems = (Array.isArray(remote.translations) ? remote.translations : [])
      .map(fromWire)
      .filter((i): i is HistoryItem => i !== null);
    const remoteDeleted: Record<string, number> = {};
    for (const raw of Array.isArray(remote.deleted) ? remote.deleted : []) {
      const d = (raw ?? {}) as Partial<WireDeletion>;
      if (typeof d.key === 'string' && typeof d.deletedAt === 'number' && d.deletedAt > 0) {
        remoteDeleted[d.key] = Math.max(remoteDeleted[d.key] ?? 0, d.deletedAt);
      }
    }

    const merged = await mergeHistory(history.all(), history.deleted(), remoteItems, remoteDeleted);
    history.applySynced(merged.items, merged.deleted);

    const translations: WireTranslation[] = await Promise.all(
      merged.items.map(async (i) => ({
        key: await syncKeyOf(i.sourceText, i.targetLanguage),
        sourceText: i.sourceText,
        translatedText: i.translatedText,
        sourceLanguage: i.sourceLanguage,
        targetLanguage: i.targetLanguage,
        confidence: i.confidence ?? 0,
        model: i.model ?? null,
        createdAt: i.createdAt,
        updatedAt: lastChanged(i),
        isFavorite: i.isFavorite,
      }))
    );
    const deleted: WireDeletion[] = Object.entries(merged.deleted).map(([key, deletedAt]) => ({ key, deletedAt }));
    const pushRes = await fetch(`${API_BASE_URL}/api/sync/push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ translations, deleted }),
    });
    if (!pushRes.ok) throw new Error(`push ${pushRes.status}`);
  } catch (err) {
    // Offline or server busy: the next change, sign-in or tab focus retries.
    if (import.meta.env.DEV) console.warn('history_sync failed', err);
  } finally {
    running = false;
    if (again) {
      again = false;
      void syncOnce(getToken);
    }
  }
}

/**
 * Keeps a signed-in user's history the same as on their phone: syncs on
 * sign-in, when the tab comes back into view, and shortly after each change.
 */
export function HistorySyncer(): null {
  const { user, getAccessToken } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    void syncOnce(getAccessToken);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = history.onLocalChange(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void syncOnce(getAccessToken), 1500);
    });
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void syncOnce(getAccessToken);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, getAccessToken]);

  return null;
}
