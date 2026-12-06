import { describe, expect, test } from "bun:test";
import {
  MAX_SYNC_DELETED,
  MAX_SYNC_TRANSLATIONS,
  parseSyncPush,
} from "../../expo/backend/syncRules";

const item = (key: string, extra: Record<string, unknown> = {}) => ({
  key,
  sourceText: "water",
  translatedText: "tui",
  sourceLanguage: "english",
  targetLanguage: "zomi",
  createdAt: 1000,
  ...extra,
});

describe("history sync push", () => {
  test("a valid push keeps every field and fills updatedAt from createdAt", () => {
    const push = parseSyncPush({ translations: [item("a", { isFavorite: true, confidence: 92 })], deleted: [] });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.translations).toEqual([
      {
        key: "a",
        sourceText: "water",
        translatedText: "tui",
        sourceLanguage: "english",
        targetLanguage: "zomi",
        confidence: 92,
        model: null,
        createdAt: 1000,
        updatedAt: 1000,
        isFavorite: true,
      },
    ]);
    expect(push.deleted).toEqual([]);
  });

  test("a body that is not an object is refused", () => {
    expect(parseSyncPush(null)).toEqual({ error: "invalid_body" });
    expect(parseSyncPush([item("a")])).toEqual({ error: "invalid_body" });
    expect(parseSyncPush("hi")).toEqual({ error: "invalid_body" });
  });

  test("leaving out the glossary or deletions keeps what is saved (null)", () => {
    const push = parseSyncPush({ translations: [] });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.glossary).toBeNull();
    expect(push.deleted).toBeNull();
  });

  test("items without a key or text, and repeated keys, are dropped", () => {
    const push = parseSyncPush({
      translations: [item(""), item("b", { sourceText: "  " }), item("c", { translatedText: 5 }), item("d"), item("d")],
    });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.translations.map((t) => t.key)).toEqual(["d"]);
  });

  test("long text and keys are cut to their limits; bad languages fall back", () => {
    const push = parseSyncPush({
      translations: [item("k".repeat(100), { sourceText: "x".repeat(6000), targetLanguage: "<script>" })],
    });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.translations[0].key.length).toBe(64);
    expect(push.translations[0].sourceText.length).toBe(5000);
    expect(push.translations[0].targetLanguage).toBe("english");
  });

  test(`at most ${MAX_SYNC_TRANSLATIONS} translations are kept`, () => {
    const many = Array.from({ length: MAX_SYNC_TRANSLATIONS + 1 }, (_, i) => item(`k${i}`));
    const push = parseSyncPush({ translations: many });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.translations.length).toBe(MAX_SYNC_TRANSLATIONS);
  });

  test("deletions keep the latest time per key, newest first, capped", () => {
    const push = parseSyncPush({
      deleted: [{ key: "a", deletedAt: 5 }, { key: "a", deletedAt: 9 }, { key: "b", deletedAt: 7 }, { key: "c" }, { deletedAt: 3 }],
    });
    if ("error" in push) throw new Error("unexpected error");
    expect(push.deleted).toEqual([{ key: "a", deletedAt: 9 }, { key: "b", deletedAt: 7 }]);

    const many = Array.from({ length: MAX_SYNC_DELETED + 10 }, (_, i) => ({ key: `k${i}`, deletedAt: i + 1 }));
    const capped = parseSyncPush({ deleted: many });
    if ("error" in capped) throw new Error("unexpected error");
    expect(capped.deleted?.length).toBe(MAX_SYNC_DELETED);
    expect(capped.deleted?.[0].deletedAt).toBe(MAX_SYNC_DELETED + 10);
  });
});
