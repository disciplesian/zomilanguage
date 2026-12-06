import { useSyncExternalStore } from 'react';

/** One saved translation shown in History (stored in this browser, synced when signed in). */
export interface HistoryItem {
  id: string;
  sourceText: string;
  translatedText: string;
  sourceLanguage: 'zomi' | 'english';
  targetLanguage: 'zomi' | 'english';
  createdAt: number;
  isFavorite: boolean;
  /** Last change (saved or favorite toggled); missing on items saved before sync. */
  updatedAt?: number;
  confidence?: number;
  model?: string | null;
}

const KEY = 'zomi_history_v1';
const DELETED_KEY = 'zomi_history_deleted_v1';
const MAX_ITEMS = 200;
export const MAX_DELETED = 500;

let items: HistoryItem[] = load();
/** Sync key -> when the user removed it (ms), so removals reach other devices. */
let deleted: Record<string, number> = loadDeleted();
const listeners = new Set<() => void>();
const changeListeners = new Set<() => void>();

function load(): HistoryItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as HistoryItem[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadDeleted(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(DELETED_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function trimDeleted(map: Record<string, number>): Record<string, number> {
  const entries = Object.entries(map);
  if (entries.length <= MAX_DELETED) return map;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_DELETED));
}

function commit(next: HistoryItem[], nextDeleted: Record<string, number> = deleted): void {
  items = next.slice(0, MAX_ITEMS);
  deleted = nextDeleted;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
    window.localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
  } catch {
    // storage full — in-memory history still works this session
  }
  listeners.forEach((l) => l());
}

/** A change the user made (not a sync result): history sync listens. */
function changed(): void {
  changeListeners.forEach((l) => l());
}

const keyOf = (text: string, target: string): string => `${target}::${text.trim().toLowerCase()}`;

/** SHA-256 of "target::trimmed lowercased source" as hex; the same on every device. */
export async function syncKeyOf(text: string, target: string): Promise<string> {
  const data = new TextEncoder().encode(keyOf(text, target));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Marks items removed. Their keys are hashed first, so this finishes a moment later. */
function markDeleted(removed: HistoryItem[]): void {
  if (removed.length === 0) return;
  const now = Date.now();
  void Promise.all(removed.map((i) => syncKeyOf(i.sourceText, i.targetLanguage))).then((keys) => {
    const next = { ...deleted };
    keys.forEach((k) => {
      next[k] = Math.max(next[k] ?? 0, now);
    });
    commit(items, trimDeleted(next));
    changed();
  });
}

export const history = {
  all: (): HistoryItem[] => items,
  deleted: (): Record<string, number> => deleted,
  save(entry: Omit<HistoryItem, 'id' | 'createdAt' | 'isFavorite' | 'updatedAt'>): void {
    const k = keyOf(entry.sourceText, entry.targetLanguage);
    const existing = items.find((i) => keyOf(i.sourceText, i.targetLanguage) === k);
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const now = Date.now();
    commit([
      { ...entry, id, createdAt: now, updatedAt: now, isFavorite: existing?.isFavorite ?? false },
      ...items.filter((i) => keyOf(i.sourceText, i.targetLanguage) !== k),
    ]);
    changed();
  },
  lookup(text: string, target: string): HistoryItem | undefined {
    const k = keyOf(text, target);
    return items.find((i) => keyOf(i.sourceText, i.targetLanguage) === k);
  },
  remove(id: string): void {
    const removed = items.filter((i) => i.id === id);
    commit(items.filter((i) => i.id !== id));
    markDeleted(removed);
  },
  toggleFavorite(id: string): void {
    const now = Date.now();
    commit(items.map((i) => (i.id === id ? { ...i, isFavorite: !i.isFavorite, updatedAt: now } : i)));
    changed();
  },
  clear(): void {
    const removed = items;
    commit([]);
    markDeleted(removed);
  },
  /** Replaces local history with the result of merging with the account. */
  applySynced(next: HistoryItem[], nextDeleted: Record<string, number>): void {
    commit(next, nextDeleted);
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  onLocalChange(listener: () => void): () => void {
    changeListeners.add(listener);
    return () => changeListeners.delete(listener);
  },
};

/** React hook returning the live history list. */
const NO_ITEMS: HistoryItem[] = [];

/** React hook returning the live history list (empty while rendering on the server and hydrating). */
export function useHistory(): HistoryItem[] {
  return useSyncExternalStore(history.subscribe, history.all, () => NO_ITEMS);
}
