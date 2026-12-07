import rawPhrasebook from '@/content/phrasebook.json';
import rawLearnWords from '@/content/learn-words.json';

/** Phrasebook and word-of-the-day data, shared with the mobile apps. */
export interface Phrase {
  id: string;
  english: string;
  /** Present only where it comes from the trusted glossary. */
  zomi: string | null;
}

export interface PhraseTopic {
  id: string;
  name: string;
  blurb: string;
  color: string;
  phrases: Phrase[];
}

export interface LearnWord {
  id: string;
  english: string;
  zomi: string;
  pos?: string | null;
  topic?: string | null;
}

export const PHRASEBOOK: PhraseTopic[] = (rawPhrasebook as { topics: PhraseTopic[] }).topics.map((topic) => ({
  ...topic,
  phrases: topic.phrases.map((p) => ({ ...p, zomi: p.zomi ?? null })),
}));
const LEARN_POOL: { stride: number; words: LearnWord[] } = {
  stride: (rawLearnWords as { stride?: number }).stride ?? 37,
  words: (rawLearnWords as { words?: LearnWord[] }).words ?? [],
};

/** December 1 to January 6, matching the apps. */
export function isChristmasSeason(now: Date = new Date()): boolean {
  const m = now.getMonth();
  return m === 11 || (m === 0 && now.getDate() <= 6);
}

/** The seasonal Christmas pack shows only in season. */
export function visibleTopics(): PhraseTopic[] {
  return PHRASEBOOK.filter((t) => t.id !== 'christmas' || isChristmasSeason());
}

/** Words practised on this device (revealed or heard), by phrase id. */
const SEEN_KEY = 'zomi.phrasebook-seen';

function seenSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function seenCount(topic: PhraseTopic): number {
  let n = 0;
  for (const id of seenSet()) if (id.startsWith(`${topic.id}-`)) n++;
  return n;
}

export function markSeen(phraseId: string): void {
  const set = seenSet();
  set.add(phraseId);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...set]));
  } catch {
    // Private mode: progress is not kept.
  }
}

/**
 * Word of the day, the same pick as the mobile apps:
 * pool[(days since 2024-01-01 × stride) % count] on the local calendar date.
 */
export function wordOfDay(now: Date = new Date()): LearnWord | null {
  const words = LEARN_POOL.words;
  if (words.length === 0) return null;
  const local = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const utc = Date.UTC(local[0], local[1] - 1, local[2]);
  const epoch = Date.UTC(2024, 0, 1);
  const days = Math.floor((utc - epoch) / 86_400_000);
  return words[(days * LEARN_POOL.stride) % words.length] ?? null;
}

/** Reads English text aloud with the browser's speech synthesis, if available. */
export function speakEnglish(text: string): void {
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    synth.speak(utterance);
  } catch {
    // Speech synthesis unavailable: stay quiet.
  }
}
