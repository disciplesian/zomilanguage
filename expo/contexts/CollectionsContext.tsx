import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  COLLECTION_COLORS,
  COLLECTION_MAX_ITEMS,
  COLLECTIONS_MAX,
  DEFAULT_COLLECTION_NAME,
  emptyCollections,
  liveCollections,
  mergeCollections,
  newId,
  sanitizeCollections,
  type CollectionItem,
  type CollectionsData,
  type ItemLanguage,
  type ItemSource,
} from '@/backend/collectionsRules';
import { useAuth } from '@/contexts/AuthContext';

const STORAGE_KEY = '@zomi_collections_v1';

const API_BASE = (() => {
  const url =
    process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL ||
    process.env.EXPO_PUBLIC_RORK_API_BASE_URL ||
    'https://zomilanguage-backend.rork.app';
  return url.endsWith('/') ? url.slice(0, -1) : url;
})();

async function remote(method: 'GET' | 'PUT', token: string, data?: CollectionsData): Promise<CollectionsData | null> {
  try {
    const res = await fetch(`${API_BASE}/api/collections`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: method === 'PUT' ? JSON.stringify({ data }) : undefined,
    });
    if (!res.ok) {
      if (__DEV__) console.log('collections_sync_failed status=', res.status, 'method=', method);
      return null;
    }
    const body = (await res.json()) as { data?: unknown };
    return sanitizeCollections(body.data);
  } catch (err) {
    if (__DEV__) console.log('collections_sync_error', err);
    return null;
  }
}

export interface NewItem {
  front: string;
  back: string;
  from: ItemLanguage;
  to: ItemLanguage;
  source: ItemSource;
}

export type AddResult = 'added' | 'exists' | 'full';

function sameItem(a: CollectionItem, b: NewItem): boolean {
  return a.front.trim().toLowerCase() === b.front.trim().toLowerCase() && a.from === b.from;
}

export const [CollectionsProvider, useCollections] = createContextHook(() => {
  const { user, getAccessToken } = useAuth();
  const [data, setData] = useState<CollectionsData>(emptyCollections);
  const [hydrated, setHydrated] = useState<boolean>(false);
  const dataRef = useRef<CollectionsData>(data);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulledFor = useRef<string | null>(null);
  const dirty = useRef<boolean>(false);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        try {
          setData((cur) => mergeCollections(cur, sanitizeCollections(JSON.parse(raw))));
        } catch {
          // Corrupt local copy: start fresh.
        }
      })
      .catch(() => undefined)
      .finally(() => alive && setHydrated(true));
    return () => {
      alive = false;
    };
  }, []);

  const schedulePush = useCallback(() => {
    if (!user) return;
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(async () => {
      const token = await getAccessToken();
      if (!token) return;
      const merged = await remote('PUT', token, dataRef.current);
      if (merged) {
        dirty.current = false;
        setData((cur) => mergeCollections(cur, merged));
      }
    }, 2000);
  }, [user, getAccessToken]);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => undefined);
    if (dirty.current) schedulePush();
  }, [data, hydrated, schedulePush]);

  useEffect(() => {
    if (!hydrated || !user) {
      if (!user) pulledFor.current = null;
      return;
    }
    if (pulledFor.current === user.id) return;
    pulledFor.current = user.id;
    (async () => {
      const token = await getAccessToken();
      if (!token) return;
      const saved = await remote('GET', token);
      if (!saved) return;
      if (__DEV__) console.log('collections_pull lists=', Object.keys(saved.collections).length);
      dirty.current = true;
      setData((cur) => mergeCollections(cur, saved));
    })();
  }, [hydrated, user, getAccessToken]);

  useEffect(
    () => () => {
      if (pushTimer.current) clearTimeout(pushTimer.current);
    },
    []
  );

  const update = useCallback((fn: (d: CollectionsData) => CollectionsData) => {
    dirty.current = true;
    setData((cur) => sanitizeCollections(fn(cur)));
  }, []);

  const lists = useMemo(() => liveCollections(data), [data]);

  const createCollection = useCallback(
    (name: string, color?: string): string | null => {
      if (liveCollections(dataRef.current).length >= COLLECTIONS_MAX) return null;
      const id = newId();
      const now = Date.now();
      const used = liveCollections(dataRef.current).length;
      update((d) => ({
        collections: {
          ...d.collections,
          [id]: {
            id,
            name: name.trim() || DEFAULT_COLLECTION_NAME,
            color: color ?? COLLECTION_COLORS[used % COLLECTION_COLORS.length],
            createdAt: now,
            updatedAt: now,
            items: {},
          },
        },
      }));
      return id;
    },
    [update]
  );

  const renameCollection = useCallback(
    (id: string, name: string, color?: string) => {
      update((d) => {
        const c = d.collections[id];
        if (!c || c.deleted) return d;
        return {
          collections: {
            ...d.collections,
            [id]: { ...c, name: name.trim() || c.name, color: color ?? c.color, updatedAt: Date.now() },
          },
        };
      });
    },
    [update]
  );

  const deleteCollection = useCallback(
    (id: string) => {
      update((d) => {
        const c = d.collections[id];
        if (!c) return d;
        return { collections: { ...d.collections, [id]: { ...c, deleted: true, items: {}, updatedAt: Date.now() } } };
      });
    },
    [update]
  );

  /** Adds a word to a list; with no list given, to "My words" (made on first use). */
  const addItem = useCallback(
    (collectionId: string | null, item: NewItem): AddResult => {
      let targetId = collectionId;
      const live = liveCollections(dataRef.current);
      if (!targetId) {
        targetId = live.find((c) => c.name === DEFAULT_COLLECTION_NAME)?.id ?? live[live.length - 1]?.id ?? null;
        if (!targetId) targetId = createCollection(DEFAULT_COLLECTION_NAME);
        if (!targetId) return 'full';
      }
      const target = live.find((c) => c.id === targetId);
      if (target) {
        if (target.list.some((i) => sameItem(i, item))) return 'exists';
        if (target.list.length >= COLLECTION_MAX_ITEMS) return 'full';
      }
      const id = newId();
      const now = Date.now();
      const tid = targetId;
      update((d) => {
        const c = d.collections[tid];
        if (!c || c.deleted) return d;
        return {
          collections: {
            ...d.collections,
            [tid]: {
              ...c,
              updatedAt: now,
              items: { ...c.items, [id]: { id, ...item, addedAt: now, updatedAt: now } },
            },
          },
        };
      });
      if (__DEV__) console.log('collections_add list=', tid);
      return 'added';
    },
    [update, createCollection]
  );

  const removeItem = useCallback(
    (collectionId: string, itemId: string) => {
      update((d) => {
        const c = d.collections[collectionId];
        const it = c?.items[itemId];
        if (!c || !it) return d;
        const now = Date.now();
        return {
          collections: {
            ...d.collections,
            [collectionId]: {
              ...c,
              updatedAt: now,
              items: { ...c.items, [itemId]: { ...it, deleted: true, updatedAt: now } },
            },
          },
        };
      });
    },
    [update]
  );

  /** Lists that already hold this word, so the save sheet can tick them. */
  const listsContaining = useCallback(
    (front: string, from: ItemLanguage): string[] =>
      lists.filter((c) => c.list.some((i) => sameItem(i, { front, back: '', from, to: from, source: 'ai' }))).map((c) => c.id),
    [lists]
  );

  const totalItems = useMemo(() => lists.reduce((n, c) => n + c.list.length, 0), [lists]);

  return {
    hydrated,
    lists,
    totalItems,
    synced: !!user,
    createCollection,
    renameCollection,
    deleteCollection,
    addItem,
    removeItem,
    listsContaining,
  };
});
