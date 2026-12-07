/**
 * Learn tab progress: flashcard boxes, practice per day, the streak and
 * totals. Pure functions shared by the app and the server, tested in
 * backend/tests/learn-rules.test.ts.
 */

export const LEARN_MAX_CARDS = 1500;
export const LEARN_MAX_DAYS = 120;
const MAX_KEY = 120;
const MAX_DAY_XP = 10_000;
const MIN = 60_000;
const DAY = 86_400_000;

/** Days until a card in each box is shown again (box 0 = learning). */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30] as const;
export const MAX_BOX = BOX_DAYS.length - 1;

export interface LearnCard {
  box: number;
  due: number;
  seen: number;
  correct: number;
  updatedAt: number;
}

export interface LearnProgress {
  /** Keyed by the lowercased English word. */
  cards: Record<string, LearnCard>;
  /** "YYYY-MM-DD" (the person's local day) → points earned that day. */
  days: Record<string, number>;
  xp: number;
  best: number;
  quizBest: number;
}

export function emptyLearnProgress(): LearnProgress {
  return { cards: {}, days: {}, xp: 0, best: 0, quizBest: 0 };
}

function int(v: unknown, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, Math.round(v)));
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeLearnProgress(input: unknown): LearnProgress {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return emptyLearnProgress();
  const raw = input as Record<string, unknown>;

  const cardList: [string, LearnCard][] = [];
  if (raw.cards && typeof raw.cards === 'object' && !Array.isArray(raw.cards)) {
    for (const [key, value] of Object.entries(raw.cards as Record<string, unknown>)) {
      if (!key || key.length > MAX_KEY || !value || typeof value !== 'object') continue;
      const c = value as Record<string, unknown>;
      const seen = int(c.seen, 0, 100_000);
      cardList.push([
        key,
        {
          box: int(c.box, 0, MAX_BOX),
          due: int(c.due, 0, Number.MAX_SAFE_INTEGER),
          seen,
          correct: Math.min(seen, int(c.correct, 0, 100_000)),
          updatedAt: int(c.updatedAt, 0, Number.MAX_SAFE_INTEGER),
        },
      ]);
    }
  }
  cardList.sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  const cards = Object.fromEntries(cardList.slice(0, LEARN_MAX_CARDS));

  const dayList: [string, number][] = [];
  if (raw.days && typeof raw.days === 'object' && !Array.isArray(raw.days)) {
    for (const [day, value] of Object.entries(raw.days as Record<string, unknown>)) {
      if (!DAY_RE.test(day) || Number.isNaN(Date.parse(day))) continue;
      const xp = int(value, 0, MAX_DAY_XP);
      if (xp > 0) dayList.push([day, xp]);
    }
  }
  dayList.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const days = Object.fromEntries(dayList.slice(0, LEARN_MAX_DAYS));

  return {
    cards,
    days,
    xp: int(raw.xp, 0, 100_000_000),
    best: int(raw.best, 0, 100_000),
    quizBest: int(raw.quizBest, 0, 1000),
  };
}

/** Joins two copies of progress (phone and server). Same result either way round. */
export function mergeLearnProgress(a: LearnProgress, b: LearnProgress): LearnProgress {
  const cards: Record<string, LearnCard> = { ...a.cards };
  for (const [key, card] of Object.entries(b.cards)) {
    const mine = cards[key];
    if (
      !mine ||
      card.updatedAt > mine.updatedAt ||
      (card.updatedAt === mine.updatedAt && (card.seen > mine.seen || (card.seen === mine.seen && card.box > mine.box)))
    ) {
      cards[key] = card;
    }
  }
  const days: Record<string, number> = { ...a.days };
  for (const [day, xp] of Object.entries(b.days)) days[day] = Math.max(days[day] ?? 0, xp);
  return sanitizeLearnProgress({
    cards,
    days,
    xp: Math.max(a.xp, b.xp),
    best: Math.max(a.best, b.best),
    quizBest: Math.max(a.quizBest, b.quizBest),
  });
}

function shiftDay(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);
}

/** Days practised in a row, ending today (or yesterday, until today ends). */
export function streakFrom(days: Record<string, number>, today: string): number {
  let cursor = days[today] ? today : shiftDay(today, -1);
  let streak = 0;
  while (days[cursor]) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

/** Moves a flashcard after an answer (Leitner boxes). */
export function reviewCard(card: LearnCard | undefined, correct: boolean, now: number): LearnCard {
  const prev = card ?? { box: 0, due: 0, seen: 0, correct: 0, updatedAt: 0 };
  const box = correct ? Math.min(MAX_BOX, prev.box + 1) : 0;
  return {
    box,
    due: correct ? now + BOX_DAYS[box] * DAY : now + 10 * MIN,
    seen: prev.seen + 1,
    correct: prev.correct + (correct ? 1 : 0),
    updatedAt: now,
  };
}

/** The person's local calendar day, "YYYY-MM-DD". */
export function localDay(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
