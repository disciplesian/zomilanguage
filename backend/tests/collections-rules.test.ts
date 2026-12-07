// Collections (named word lists): what the server keeps, how two devices
// merge, and deletions that must not come back. `bun test collections-rules`.
import { expect, test } from "bun:test";

import {
  COLLECTIONS_MAX,
  COLLECTION_MAX_ITEMS,
  COLLECTIONS_TOTAL_ITEMS,
  TOMBSTONE_DAYS,
  emptyCollections,
  mergeCollections,
  sanitizeCollections,
} from "../../expo/backend/collectionsRules";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 7);

function item(id: string, updatedAt: number, extra: Record<string, unknown> = {}) {
  return { id, front: `front ${id}`, back: `back ${id}`, from: "english", to: "zomi", source: "verified", addedAt: updatedAt, updatedAt, ...extra };
}

function collection(id: string, updatedAt: number, items: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return { id, name: `List ${id}`, color: "#00F0FF", createdAt: 1, updatedAt, items, ...extra };
}

test("junk and missing fields are cleaned to a safe shape", () => {
  expect(sanitizeCollections(null, NOW)).toEqual(emptyCollections());
  expect(sanitizeCollections("nope", NOW)).toEqual(emptyCollections());
  expect(sanitizeCollections({ collections: [] }, NOW)).toEqual(emptyCollections());

  const clean = sanitizeCollections(
    {
      collections: {
        a: collection("a", NOW, { i1: item("i1", NOW, { front: "x".repeat(2000), from: "klingon", source: "magic" }) }, { name: "  ", color: "red" }),
        "bad id with spaces": collection("bad id with spaces", NOW),
        b: { id: "different", name: "Mismatched id", updatedAt: NOW, items: {} },
      },
    },
    NOW
  );
  expect(Object.keys(clean.collections)).toEqual(["a"]);
  const a = clean.collections.a;
  expect(a.name).toBe("My words");
  expect(a.color).toBe("#00F0FF");
  expect(a.items.i1.front.length).toBeLessThanOrEqual(400);
  expect(a.items.i1.from).toBe("english");
  expect(a.items.i1.source).toBe("ai");
});

test("an item with empty text is dropped", () => {
  const clean = sanitizeCollections({ collections: { a: collection("a", NOW, { i1: item("i1", NOW, { front: "  " }) }) } }, NOW);
  expect(clean.collections.a.items).toEqual({});
});

test("the number of lists and the items in each are capped, keeping the newest", () => {
  const collections: Record<string, unknown> = {};
  for (let i = 0; i < COLLECTIONS_MAX + 10; i++) collections[`c${i}`] = collection(`c${i}`, NOW - i);
  const items: Record<string, unknown> = {};
  for (let i = 0; i < COLLECTION_MAX_ITEMS + 25; i++) items[`i${i}`] = item(`i${i}`, NOW - i);
  collections.c0 = collection("c0", NOW, items);

  const clean = sanitizeCollections({ collections }, NOW);
  expect(Object.keys(clean.collections).length).toBe(COLLECTIONS_MAX);
  expect(clean.collections[`c${COLLECTIONS_MAX + 5}`]).toBeUndefined();
  expect(Object.keys(clean.collections.c0.items).length).toBe(COLLECTION_MAX_ITEMS);
  expect(clean.collections.c0.items.i0).toBeDefined();
  expect(clean.collections.c0.items[`i${COLLECTION_MAX_ITEMS + 10}`]).toBeUndefined();
});

test("all lists together keep at most the total word limit, dropping the oldest words", () => {
  const collections: Record<string, unknown> = {};
  for (let c = 0; c < 8; c++) {
    const items: Record<string, unknown> = {};
    for (let i = 0; i < COLLECTION_MAX_ITEMS; i++) items[`i${c}_${i}`] = item(`i${c}_${i}`, NOW - c * 1000 - i);
    collections[`c${c}`] = collection(`c${c}`, NOW, items);
  }
  const clean = sanitizeCollections({ collections }, NOW);
  const total = Object.values(clean.collections).reduce((n, c) => n + Object.keys(c.items).length, 0);
  expect(total).toBe(COLLECTIONS_TOTAL_ITEMS);
  expect(clean.collections.c0.items.i0_0).toBeDefined();
  expect(Object.keys(clean.collections.c7.items).length).toBeLessThan(COLLECTION_MAX_ITEMS);
});

test("two devices merge item by item, newest change winning, in either order", () => {
  const phone = sanitizeCollections(
    { collections: { a: collection("a", NOW - 100, { i1: item("i1", NOW - 50), i2: item("i2", NOW - 40, { back: "phone" }) }) } },
    NOW
  );
  const web = sanitizeCollections(
    { collections: { a: collection("a", NOW - 10, { i2: item("i2", NOW - 5, { back: "web" }), i3: item("i3", NOW - 1) }, { name: "Renamed" }) } },
    NOW
  );
  const one = mergeCollections(phone, web, NOW);
  const two = mergeCollections(web, phone, NOW);
  expect(one).toEqual(two);
  expect(one.collections.a.name).toBe("Renamed");
  expect(Object.keys(one.collections.a.items).sort()).toEqual(["i1", "i2", "i3"]);
  expect(one.collections.a.items.i2.back).toBe("web");
});

test("a deleted list or item stays deleted after merging with an older copy", () => {
  const old = sanitizeCollections({ collections: { a: collection("a", NOW - 100, { i1: item("i1", NOW - 100) }), b: collection("b", NOW - 100) } }, NOW);
  const newer = sanitizeCollections(
    {
      collections: {
        a: collection("a", NOW - 100, { i1: item("i1", NOW - 10, { deleted: true }) }),
        b: collection("b", NOW - 10, {}, { deleted: true }),
      },
    },
    NOW
  );
  const merged = mergeCollections(old, newer, NOW);
  expect(merged.collections.a.items.i1.deleted).toBe(true);
  expect(merged.collections.b.deleted).toBe(true);
  expect(mergeCollections(newer, old, NOW)).toEqual(merged);
});

test("old deletion markers are forgotten after the keep period", () => {
  const clean = sanitizeCollections(
    {
      collections: {
        gone: collection("gone", NOW - (TOMBSTONE_DAYS + 1) * DAY, {}, { deleted: true }),
        recent: collection("recent", NOW - DAY, { old: item("old", NOW - (TOMBSTONE_DAYS + 1) * DAY, { deleted: true }) }, { deleted: false }),
      },
    },
    NOW
  );
  expect(clean.collections.gone).toBeUndefined();
  expect(clean.collections.recent.items.old).toBeUndefined();
});

test("a deleted list keeps no word data", () => {
  const clean = sanitizeCollections({ collections: { a: collection("a", NOW, { i1: item("i1", NOW) }, { deleted: true }) } }, NOW);
  expect(clean.collections.a.deleted).toBe(true);
  expect(clean.collections.a.items).toEqual({});
});
