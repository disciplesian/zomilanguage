/**
 * Collections: a person's own named word lists, synced to every device.
 * Pure functions shared by the app and the server, tested in
 * backend/tests/collections-rules.test.ts.
 *
 * Lists and their words merge one by one; the newest change wins and a
 * deletion is kept as a marker for TOMBSTONE_DAYS so an older device can't
 * bring it back.
 */

export const COLLECTIONS_MAX = 30;
export const COLLECTION_MAX_ITEMS = 300;
/** Words across all lists, so a whole account stays well under the storage cap. */
export const COLLECTIONS_TOTAL_ITEMS = 1500;
export const TOMBSTONE_DAYS = 60;
const MAX_TEXT = 400;
const MAX_NAME = 40;
const DAY = 86_400_000;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const COLLECTION_COLORS = ['#00F0FF', '#4DE8C2', '#FFB547', '#FF8FB1', '#B9A6FF', '#FFF200'] as const;
export const DEFAULT_COLLECTION_NAME = 'My words';

export type ItemLanguage = 'english' | 'zomi';
export type ItemSource = 'verified' | 'ai' | 'offline';

export interface CollectionItem {
  id: string;
  /** The word or phrase as it was looked up. */
  front: string;
  /** Its translation or meaning. */
  back: string;
  from: ItemLanguage;
  to: ItemLanguage;
  source: ItemSource;
  addedAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface Collection {
  id: string;
  name: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
  items: Record<string, CollectionItem>;
}

export interface CollectionsData {
  collections: Record<string, Collection>;
}

export function emptyCollections(): CollectionsData {
  return { collections: {} };
}

function int(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 0;
  return Math.min(Number.MAX_SAFE_INTEGER, Math.round(v));
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function lang(v: unknown, fallback: ItemLanguage): ItemLanguage {
  return v === 'english' || v === 'zomi' ? v : fallback;
}

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function cleanItem(key: string, value: unknown, now: number): CollectionItem | null {
  const raw = obj(value);
  if (!raw || !ID_RE.test(key) || (raw.id !== undefined && raw.id !== key)) return null;
  const updatedAt = int(raw.updatedAt);
  if (raw.deleted === true) {
    if (now - updatedAt > TOMBSTONE_DAYS * DAY) return null;
    return { id: key, front: '', back: '', from: 'english', to: 'zomi', source: 'ai', addedAt: int(raw.addedAt), updatedAt, deleted: true };
  }
  const front = text(raw.front, MAX_TEXT);
  const back = text(raw.back, MAX_TEXT);
  if (!front || !back) return null;
  const from = lang(raw.from, 'english');
  const to = lang(raw.to, from === 'english' ? 'zomi' : 'english');
  const source: ItemSource = raw.source === 'verified' || raw.source === 'offline' ? raw.source : 'ai';
  return { id: key, front, back, from, to, source, addedAt: int(raw.addedAt) || updatedAt, updatedAt };
}

function cleanCollection(key: string, value: unknown, now: number): Collection | null {
  const raw = obj(value);
  if (!raw || !ID_RE.test(key) || (raw.id !== undefined && raw.id !== key)) return null;
  const updatedAt = int(raw.updatedAt);
  const name = text(raw.name, MAX_NAME) || DEFAULT_COLLECTION_NAME;
  const color = typeof raw.color === 'string' && COLOR_RE.test(raw.color) ? raw.color.toUpperCase() : COLLECTION_COLORS[0];
  const createdAt = int(raw.createdAt) || updatedAt;
  if (raw.deleted === true) {
    if (now - updatedAt > TOMBSTONE_DAYS * DAY) return null;
    return { id: key, name, color, createdAt, updatedAt, deleted: true, items: {} };
  }
  const list: CollectionItem[] = [];
  const rawItems = obj(raw.items);
  if (rawItems) {
    for (const [k, v] of Object.entries(rawItems)) {
      const it = cleanItem(k, v, now);
      if (it) list.push(it);
    }
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
  const items: Record<string, CollectionItem> = {};
  for (const it of list.slice(0, COLLECTION_MAX_ITEMS)) items[it.id] = it;
  return { id: key, name, color, createdAt, updatedAt, items };
}

export function sanitizeCollections(input: unknown, now = Date.now()): CollectionsData {
  const raw = obj(input);
  const rawCollections = raw ? obj(raw.collections) : null;
  if (!rawCollections) return emptyCollections();
  const list: Collection[] = [];
  for (const [k, v] of Object.entries(rawCollections)) {
    const c = cleanCollection(k, v, now);
    if (c) list.push(c);
  }
  list.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
  const kept = list.slice(0, COLLECTIONS_MAX);

  // Overall word limit: keep the newest words across every list.
  const all = kept.flatMap((c) => Object.values(c.items).map((it) => ({ c: c.id, it })));
  if (all.length > COLLECTIONS_TOTAL_ITEMS) {
    all.sort((m, n) => n.it.updatedAt - m.it.updatedAt || (m.it.id < n.it.id ? -1 : 1));
    const keep = new Set(all.slice(0, COLLECTIONS_TOTAL_ITEMS).map((e) => `${e.c}/${e.it.id}`));
    for (const c of kept) {
      for (const iid of Object.keys(c.items)) if (!keep.has(`${c.id}/${iid}`)) delete c.items[iid];
    }
  }

  const collections: Record<string, Collection> = {};
  for (const c of kept) collections[c.id] = c;
  return { collections };
}

function newer<T extends { updatedAt: number; deleted?: boolean }>(a: T, b: T, tie: (a: T, b: T) => boolean): T {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  // Same time: a deletion wins, then a fixed order so both sides agree.
  if (!!a.deleted !== !!b.deleted) return a.deleted ? a : b;
  return tie(a, b) ? a : b;
}

function itemKey(i: CollectionItem): string {
  return `${i.front}\u0000${i.back}\u0000${i.from}\u0000${i.source}`;
}

/** Joins two copies (phone and server). Same result either way round. */
export function mergeCollections(a: CollectionsData, b: CollectionsData, now = Date.now()): CollectionsData {
  const out: Record<string, Collection> = {};
  const ids = new Set([...Object.keys(a.collections), ...Object.keys(b.collections)]);
  for (const id of ids) {
    const x = a.collections[id];
    const y = b.collections[id];
    if (!x || !y) {
      out[id] = (x ?? y) as Collection;
      continue;
    }
    const meta = newer(x, y, (p, q) => `${p.name}${p.color}` >= `${q.name}${q.color}`);
    if (meta.deleted) {
      out[id] = { ...meta, items: {} };
      continue;
    }
    const items: Record<string, CollectionItem> = {};
    const itemIds = new Set([...Object.keys(x.items), ...Object.keys(y.items)]);
    for (const iid of itemIds) {
      const p = x.items[iid];
      const q = y.items[iid];
      items[iid] = p && q ? newer(p, q, (m, n) => itemKey(m) >= itemKey(n)) : ((p ?? q) as CollectionItem);
    }
    out[id] = { ...meta, createdAt: Math.min(x.createdAt || meta.createdAt, y.createdAt || meta.createdAt), items };
  }
  return sanitizeCollections({ collections: out }, now);
}

/** Live (not deleted) lists, newest first, each with its live words newest first. */
export function liveCollections(data: CollectionsData): (Collection & { list: CollectionItem[] })[] {
  return Object.values(data.collections)
    .filter((c) => !c.deleted)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((c) => ({
      ...c,
      list: Object.values(c.items)
        .filter((i) => !i.deleted)
        .sort((m, n) => n.addedAt - m.addedAt),
    }));
}

export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
