import createContextHook from '@nkzw/create-context-hook';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  emptyLearnProgress,
  localDay,
  mergeLearnProgress,
  reviewCard,
  sanitizeLearnProgress,
  streakFrom,
  type LearnProgress,
} from '@/backend/learnRules';
import { useAuth } from '@/contexts/AuthContext';
import { learnPool } from '@/lib/learnWords';

const STORAGE_KEY = '@zomi_learn_v1';
export const DAILY_GOAL_XP = 20;
export const NEW_CARDS_PER_DAY = 10;

const API_BASE = (() => {
  const url =
    process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL ||
    process.env.EXPO_PUBLIC_RORK_API_BASE_URL ||
    'https://zomilanguage-backend.rork.app';
  return url.endsWith('/') ? url.slice(0, -1) : url;
})();

async function remote(
  method: 'GET' | 'PUT',
  token: string,
  progress?: LearnProgress
): Promise<LearnProgress | null> {
  try {
    const res = await fetch(`${API_BASE}/api/learn/progress`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: method === 'PUT' ? JSON.stringify({ progress }) : undefined,
    });
    if (!res.ok) {
      if (__DEV__) console.log('learn_sync_failed status=', res.status, 'method=', method);
      return null;
    }
    const body = (await res.json()) as { progress?: unknown };
    return sanitizeLearnProgress(body.progress);
  } catch (err) {
    if (__DEV__) console.log('learn_sync_error', err);
    return null;
  }
}

function addXp(p: LearnProgress, xp: number): LearnProgress {
  const day = localDay();
  return { ...p, xp: p.xp + xp, days: { ...p.days, [day]: (p.days[day] ?? 0) + xp } };
}

export const [LearnProvider, useLearn] = createContextHook(() => {
  const { user, getAccessToken } = useAuth();
  const [progress, setProgress] = useState<LearnProgress>(emptyLearnProgress);
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [today, setToday] = useState<string>(() => localDay());
  const progressRef = useRef<LearnProgress>(progress);
  const pushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulledFor = useRef<string | null>(null);
  const dirty = useRef<boolean>(false);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  // Load from the phone.
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        try {
          setProgress((cur) => mergeLearnProgress(cur, sanitizeLearnProgress(JSON.parse(raw))));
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

  // Keep "today" right if the app stays open past midnight.
  useEffect(() => {
    const id = setInterval(() => {
      const d = localDay();
      setToday((cur) => (cur === d ? cur : d));
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  const schedulePush = useCallback(() => {
    if (!user) return;
    if (pushTimer.current) clearTimeout(pushTimer.current);
    pushTimer.current = setTimeout(async () => {
      const token = await getAccessToken();
      if (!token) return;
      const merged = await remote('PUT', token, progressRef.current);
      if (merged) {
        dirty.current = false;
        setProgress((cur) => mergeLearnProgress(cur, merged));
      }
    }, 2500);
  }, [user, getAccessToken]);

  // Save locally on every change; push to the account when signed in.
  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(progress)).catch(() => undefined);
    if (dirty.current) schedulePush();
  }, [progress, hydrated, schedulePush]);

  // Pull once per sign-in and merge both ways.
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
      if (__DEV__) console.log('learn_pull cards=', Object.keys(saved.cards).length);
      dirty.current = true;
      setProgress((cur) => mergeLearnProgress(cur, saved));
    })();
  }, [hydrated, user, getAccessToken]);

  useEffect(
    () => () => {
      if (pushTimer.current) clearTimeout(pushTimer.current);
    },
    []
  );

  const update = useCallback(
    (fn: (p: LearnProgress) => LearnProgress) => {
      dirty.current = true;
      setProgress((cur) => {
        const next = fn(cur);
        const s = streakFrom(next.days, localDay());
        return s > next.best ? { ...next, best: s } : next;
      });
    },
    []
  );

  /** One flashcard answer: moves the card and earns a point (2 when known). */
  const recordReview = useCallback(
    (wordId: string, correct: boolean) => {
      update((p) =>
        addXp(
          { ...p, cards: { ...p.cards, [wordId]: reviewCard(p.cards[wordId], correct, Date.now()) } },
          correct ? 2 : 1
        )
      );
    },
    [update]
  );

  /** A finished quiz: 1 point per right answer plus 5 for finishing. */
  const recordQuiz = useCallback(
    (correctIds: string[], wrongIds: string[], total: number) => {
      const score = correctIds.length;
      update((p) => {
        const now = Date.now();
        const cards = { ...p.cards };
        // A wrong quiz answer sends the word back to learning; a right one
        // only introduces it, so the quiz never skips spaced review.
        for (const id of wrongIds) cards[id] = reviewCard(cards[id], false, now);
        for (const id of correctIds) if (!cards[id]) cards[id] = reviewCard(undefined, true, now);
        const pct = total > 0 ? Math.round((score / total) * 100) : 0;
        return addXp({ ...p, cards, quizBest: Math.max(p.quizBest, pct) }, score + 5);
      });
    },
    [update]
  );

  const streak = useMemo(() => streakFrom(progress.days, today), [progress.days, today]);
  const todayXp = progress.days[today] ?? 0;

  /** Cards to review now plus today's remaining new words. */
  const dueCount = useMemo(() => {
    const now = Date.now();
    let due = 0;
    let fresh = 0;
    for (const w of learnPool()) {
      const c = progress.cards[w.id];
      if (c && c.seen > 0) {
        if (c.due <= now) due += 1;
      } else fresh += 1;
    }
    return due + Math.min(fresh, NEW_CARDS_PER_DAY);
    // `today` and `todayXp` refresh the count as time passes and cards move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.cards, today, todayXp]);

  const learnedCount = useMemo(
    () => Object.values(progress.cards).filter((c) => c.box >= 2).length,
    [progress.cards]
  );

  /** Which of the last 7 days (ending today) had practice, oldest first. */
  const week = useMemo(() => {
    const base = Date.parse(`${today}T00:00:00Z`);
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(base - (6 - i) * 86_400_000).toISOString().slice(0, 10);
      return { day, done: (progress.days[day] ?? 0) > 0 };
    });
  }, [progress.days, today]);

  return {
    progress,
    hydrated,
    today,
    streak,
    todayXp,
    dailyGoal: DAILY_GOAL_XP,
    dueCount,
    learnedCount,
    week,
    synced: !!user,
    recordReview,
    recordQuiz,
  };
});
