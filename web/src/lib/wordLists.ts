import { useSyncExternalStore } from 'react';

import type { DictionaryEntry } from '@/lib/dictionary';

/**
 * Small lists kept only in this browser: recent dictionary searches and
 * favorite dictionary words. Nothing here is sent to a server.
 */
function createStore<T>(key: string, max: number, isValid: (v: unknown) => v is T) {
  let items: T[] | null = null;
  const listeners = new Set<() => void>();
  const EMPTY: T[] = [];

  function read(): T[] {
    if (items) return items;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      items = Array.isArray(parsed) ? parsed.filter(isValid).slice(0, max) : [];
    } catch {
      items = [];
    }
    return items;
  }

  function commit(next: T[]): void {
    items = next.slice(0, max);
    try {
      window.localStorage.setItem(key, JSON.stringify(items));
    } catch {
      // storage unavailable — the list still works for this visit
    }
    listeners.forEach((l) => l());
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key) return;
      items = null;
      listener();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  }

  return {
    read,
    commit,
    subscribe,
    /** Empty while rendering on the server and hydrating; the saved list after. */
    use: (): T[] => useSyncExternalStore(subscribe, read, () => EMPTY),
  };
}

const isString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isEntry = (v: unknown): v is DictionaryEntry =>
  !!v &&
  typeof v === 'object' &&
  typeof (v as DictionaryEntry).english === 'string' &&
  typeof (v as DictionaryEntry).zomi === 'string';

const recentStore = createStore<string>('zomi_recent_searches_v1', 12, isString);
const favoriteStore = createStore<DictionaryEntry>('zomi_favorite_words_v1', 500, isEntry);

export const recentSearches = {
  add(term: string): void {
    const clean = term.trim();
    if (clean.length < 2) return;
    const lower = clean.toLowerCase();
    recentStore.commit([clean, ...recentStore.read().filter((t) => t.toLowerCase() !== lower)]);
  },
  remove(term: string): void {
    recentStore.commit(recentStore.read().filter((t) => t !== term));
  },
  clear(): void {
    recentStore.commit([]);
  },
};
export const useRecentSearches = recentStore.use;

export const favoriteKey = (e: DictionaryEntry): string =>
  `${e.english.toLowerCase()}|${e.pos}|${e.zomi.toLowerCase()}`;

export const favorites = {
  toggle(entry: DictionaryEntry): boolean {
    const k = favoriteKey(entry);
    const list = favoriteStore.read();
    const exists = list.some((e) => favoriteKey(e) === k);
    favoriteStore.commit(
      exists
        ? list.filter((e) => favoriteKey(e) !== k)
        : [{ english: entry.english, pos: entry.pos, zomi: entry.zomi, category: entry.category }, ...list]
    );
    return !exists;
  },
};
export const useFavorites = favoriteStore.use;
