// Learn tab progress rules: what the server keeps, how two devices merge,
// the daily streak and the flashcard schedule. `bun test learn-rules`.
import { expect, test } from "bun:test";

import {
  LEARN_MAX_CARDS,
  LEARN_MAX_DAYS,
  emptyLearnProgress,
  mergeLearnProgress,
  reviewCard,
  sanitizeLearnProgress,
  streakFrom,
} from "../../expo/backend/learnRules";

const DAY = 86_400_000;

test("junk, missing fields and oversized progress are cleaned to a safe shape", () => {
  expect(sanitizeLearnProgress(null)).toEqual(emptyLearnProgress());
  expect(sanitizeLearnProgress("nope")).toEqual(emptyLearnProgress());

  const cards: Record<string, unknown> = {};
  for (let i = 0; i < LEARN_MAX_CARDS + 50; i++) cards[`word${i}`] = { box: 2, due: 1000 + i, seen: 3, correct: 2, updatedAt: 1000 + i };
  cards["x".repeat(500)] = { box: 1, due: 1, seen: 1, correct: 1, updatedAt: 1 };
  const days: Record<string, unknown> = { "2026-12-01": 30, "not-a-day": 5, "2026-12-02": -4, "2026-12-03": 1e9 };
  for (let i = 0; i < LEARN_MAX_DAYS + 20; i++) days[new Date(Date.UTC(2025, 0, 1) + i * DAY).toISOString().slice(0, 10)] = 1;

  const clean = sanitizeLearnProgress({ cards, days, xp: -10, best: "7", quizBest: 12, extra: "dropped" });
  expect(Object.keys(clean.cards).length).toBeLessThanOrEqual(LEARN_MAX_CARDS);
  expect(sanitizeLearnProgress({ cards: { bad: { box: 99, due: -5, seen: "x" } } }).cards.bad).toEqual({
    box: 5, due: 0, seen: 0, correct: 0, updatedAt: 0,
  });
  expect(Object.keys(clean.cards).some((k) => k.length > 120)).toBe(false);
  // The newest cards are the ones kept.
  expect(clean.cards[`word${LEARN_MAX_CARDS + 49}`]).toBeDefined();
  expect(clean.days["not-a-day"]).toBeUndefined();
  expect(clean.days["2026-12-02"]).toBeUndefined();
  expect(clean.days["2026-12-03"]).toBe(10_000);
  expect(Object.keys(clean.days).length).toBeLessThanOrEqual(LEARN_MAX_DAYS);
  expect(clean.days["2026-12-01"]).toBe(30);
  expect(clean.xp).toBe(0);
  expect(clean.best).toBe(0);
  expect(clean.quizBest).toBe(12);
  expect("extra" in clean).toBe(false);
});

test("two devices merge: the newer card wins, days keep the higher score, totals never go down", () => {
  const phone = sanitizeLearnProgress({
    cards: { water: { box: 3, due: 500, seen: 5, correct: 4, updatedAt: 200 }, fire: { box: 1, due: 10, seen: 1, correct: 0, updatedAt: 50 } },
    days: { "2026-12-05": 20, "2026-12-06": 10 },
    xp: 300,
    best: 4,
    quizBest: 6,
  });
  const web = sanitizeLearnProgress({
    cards: { water: { box: 1, due: 100, seen: 6, correct: 4, updatedAt: 100 }, rice: { box: 2, due: 40, seen: 2, correct: 2, updatedAt: 70 } },
    days: { "2026-12-06": 25, "2026-12-07": 5 },
    xp: 250,
    best: 6,
    quizBest: 9,
  });
  const merged = mergeLearnProgress(phone, web);
  expect(merged.cards.water.box).toBe(3);
  expect(merged.cards.fire).toBeDefined();
  expect(merged.cards.rice).toBeDefined();
  expect(merged.days).toEqual({ "2026-12-05": 20, "2026-12-06": 25, "2026-12-07": 5 });
  expect(merged.xp).toBe(300);
  expect(merged.best).toBe(6);
  expect(merged.quizBest).toBe(9);
  expect(mergeLearnProgress(web, phone)).toEqual(merged);
});

test("the streak counts days in a row up to today, and survives until today ends", () => {
  const days = { "2026-12-03": 5, "2026-12-04": 5, "2026-12-05": 5, "2026-12-06": 5 };
  expect(streakFrom(days, "2026-12-06")).toBe(4);
  // Not practised yet today: yesterday's streak still counts.
  expect(streakFrom(days, "2026-12-07")).toBe(4);
  // A missed day breaks it.
  expect(streakFrom(days, "2026-12-08")).toBe(0);
  expect(streakFrom({ "2026-12-01": 5, "2026-12-03": 5 }, "2026-12-03")).toBe(1);
  expect(streakFrom({}, "2026-12-03")).toBe(0);
  // Across a month end.
  expect(streakFrom({ "2026-11-30": 1, "2026-12-01": 1 }, "2026-12-01")).toBe(2);
});

test("a right answer moves a card up and further out; a wrong one starts it again soon", () => {
  const now = 1_000 * DAY;
  let card = reviewCard(undefined, true, now);
  expect(card).toMatchObject({ box: 1, seen: 1, correct: 1, updatedAt: now });
  expect(card.due).toBe(now + 1 * DAY);
  card = reviewCard(card, true, now);
  expect(card.box).toBe(2);
  expect(card.due).toBe(now + 3 * DAY);
  card = reviewCard({ ...card, box: 5 }, true, now);
  expect(card.box).toBe(5);
  expect(card.due).toBe(now + 30 * DAY);
  const wrong = reviewCard(card, false, now);
  expect(wrong.box).toBe(0);
  expect(wrong.due).toBe(now + 10 * 60_000);
  expect(wrong.seen).toBe(card.seen + 1);
  expect(wrong.correct).toBe(card.correct);
});
