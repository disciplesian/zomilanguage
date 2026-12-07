import { DICTIONARY_ENTRIES, type DictionaryEntry } from '@/constants/dictionaryData';

/**
 * The Learn word pool. Every Zomi meaning comes from the verified dictionary:
 * the curated list only picks which English words to teach, and optionally
 * which of the dictionary's own senses to show (`english:sense`). A pinned
 * sense that is not in the dictionary is ignored and the first clean sense is
 * used instead, so nothing here can invent a translation.
 */

export interface LearnWord {
  /** Stable id, used as the progress key. */
  id: string;
  english: string;
  zomi: string;
  pos: string;
  topic: LearnTopicId;
}

export type LearnTopicId =
  | 'everyday'
  | 'family'
  | 'food'
  | 'church'
  | 'body'
  | 'feelings'
  | 'nature'
  | 'numbers'
  | 'time'
  | 'actions'
  | 'places'
  | 'describe';

export interface LearnTopic {
  id: LearnTopicId;
  label: string;
  color: string;
}

export const LEARN_TOPICS: LearnTopic[] = [
  { id: 'everyday', label: 'Everyday', color: '#00F0FF' },
  { id: 'family', label: 'Family', color: '#FF7AA8' },
  { id: 'food', label: 'Food', color: '#FFB547' },
  { id: 'church', label: 'Church', color: '#B9A6FF' },
  { id: 'body', label: 'Body & health', color: '#FF5E5E' },
  { id: 'feelings', label: 'Feelings', color: '#FFF200' },
  { id: 'nature', label: 'Nature', color: '#4DE8C2' },
  { id: 'numbers', label: 'Numbers', color: '#7FB7FF' },
  { id: 'time', label: 'Time', color: '#9BE15D' },
  { id: 'actions', label: 'Actions', color: '#00F0FF' },
  { id: 'places', label: 'Places', color: '#FF9F6E' },
  { id: 'describe', label: 'Describing', color: '#E3A6FF' },
];

const CURATED: Record<LearnTopicId, string[]> = {
  everyday: ['thank:lungdam', 'yes:hi', 'no', 'name', 'friend:lawm', 'people', 'word', 'book:laibu', 'money', 'work', 'letter', 'question', 'answer', 'help', 'peace:lungmuanna'],
  family: ['mother:nu', 'father:pa', 'child:naupang', 'son', 'daughter', 'brother', 'sister', 'husband', 'wife', 'grandmother', 'grandfather', 'family', 'baby', 'man:pasal', 'woman'],
  food: ['water:tui', 'food:an', 'rice:buh', 'eat:ne', 'drink:dawn', 'meat', 'fish', 'egg', 'salt', 'milk', 'fruit', 'banana', 'chicken', 'tea', 'cook:an huan:v'],
  church: ['church:biakinn', 'god:pasian', 'pray:thungeen', 'sing:la sa', 'song', 'bible', 'prayer', 'love:itna', 'faith', 'heaven:vantung gam', 'grace', 'blessing', 'pastor:thuhilh sia', 'sunday', 'hope'],
  body: ['heart:lungtang', 'head', 'hand', 'eye', 'ear', 'mouth', 'nose', 'foot', 'blood', 'medicine', 'pain:natna', 'sick', 'doctor:siavuan', 'tooth', 'body:pumpi'],
  feelings: ['happy:lungdam', 'sad:dah', 'angry', 'afraid', 'tired', 'hungry', 'thirsty', 'proud', 'lonely:lungzuang', 'joy', 'sorrow', 'shame', 'glad', 'worry', 'kind:mi nuam'],
  nature: ['sun:ni', 'moon:khapi', 'star', 'rain', 'wind', 'river', 'mountain', 'tree', 'flower', 'fire', 'stone', 'sky', 'bird', 'dog:ui', 'cow'],
  numbers: ['one:khat', 'two:nih', 'three:thum', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'hundred', 'thousand', 'first', 'many', 'few'],
  time: ['today:tuni', 'tomorrow', 'yesterday', 'morning', 'night', 'day', 'year', 'month', 'week', 'now', 'always', 'early', 'late', 'hour'],
  actions: ['go:pai', 'sleep:ihmu', 'see', 'hear', 'speak', 'read', 'write:gelh:v', 'walk', 'run', 'give', 'take', 'know', 'learn', 'sit', 'wash'],
  places: ['house:inn', 'road:lampi', 'school:sanginn', 'village:khua', 'market', 'country', 'field', 'garden', 'hospital:zato inn', 'office:zum', 'door:kongkhaak', 'room', 'bridge', 'well'],
  describe: ['good:hoih', 'bad', 'big:lian', 'small:neu', 'new', 'old', 'hot', 'cold', 'beautiful:etlawm', 'strong', 'long', 'short', 'clean:siang', 'sweet'],
};

const MAX_SENSE = 28;

/** Split a raw dictionary meaning into clean, short senses. */
export function sensesOf(raw: string): string[] {
  return raw
    .replace(/\([^)]*\)?/g, ' ')
    .split(/[,;:]|\s\d+\.\s?|\bn\.\s|\bv\.\s/)
    .map((s) => s.replace(/^\s*\d+[.)]?\s*/, '').replace(/[.\s]+$/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 1 && s.length <= MAX_SENSE && !/[0-9=]/.test(s) && !/^(a|n|v|adj|adv)$/i.test(s));
}

let indexCache: Map<string, DictionaryEntry[]> | null = null;
function entryIndex(): Map<string, DictionaryEntry[]> {
  if (indexCache) return indexCache;
  const map = new Map<string, DictionaryEntry[]>();
  for (const e of DICTIONARY_ENTRIES) {
    const k = e.english.trim().toLowerCase();
    const list = map.get(k);
    if (list) list.push(e);
    else map.set(k, [e]);
  }
  indexCache = map;
  return map;
}

/**
 * Only entries with a real part of speech are trusted. A few dictionary rows
 * carry a stray gloss in that column ("body" → "khah", pos "louse"), which
 * means the row is misaligned and its Zomi belongs to another word.
 */
const VALID_POS = /^(n|v|a|adj|adv|pron|prep|conj|int|interj|num|part)\b[\s.&a-z]*$/i;

function lookup(english: string, pinned: string | null, wantPos: string | null): { zomi: string; pos: string } | null {
  const all = entryIndex().get(english.toLowerCase());
  if (!all || all.length === 0) return null;
  const clean = all.filter((e) => VALID_POS.test(e.pos.trim()));
  const entries = wantPos
    ? [...clean.filter((e) => e.pos.trim().toLowerCase().startsWith(wantPos)), ...clean.filter((e) => !e.pos.trim().toLowerCase().startsWith(wantPos))]
    : clean;
  if (entries.length === 0) return null;
  if (pinned) {
    const want = pinned.toLowerCase();
    for (const e of entries) {
      const hit = sensesOf(e.zomi).find((s) => s.toLowerCase() === want);
      if (hit) return { zomi: hit, pos: e.pos };
    }
  }
  for (const e of entries) {
    const first = sensesOf(e.zomi)[0];
    if (first) return { zomi: first, pos: e.pos };
  }
  return null;
}

let poolCache: LearnWord[] | null = null;

/** Every learnable word, in curated order. Built once from the dictionary. */
export function learnPool(): LearnWord[] {
  if (poolCache) return poolCache;
  const out: LearnWord[] = [];
  const seen = new Set<string>();
  (Object.keys(CURATED) as LearnTopicId[]).forEach((topic) => {
    for (const item of CURATED[topic]) {
      const [english, pinned, wantPos] = item.split(':');
      if (seen.has(english)) continue;
      const found = lookup(english, pinned ?? null, wantPos ?? null);
      if (!found) continue;
      seen.add(english);
      out.push({ id: `w:${english}`, english, zomi: found.zomi, pos: found.pos, topic });
    }
  });
  poolCache = out;
  return out;
}

export function wordsForTopic(topic: LearnTopicId): LearnWord[] {
  return learnPool().filter((w) => w.topic === topic);
}

/** Days since 2024-01-01 for a `YYYY-MM-DD` local day. */
function dayIndex(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  const t = Date.UTC(y || 2024, (m || 1) - 1, d || 1);
  return Math.floor((t - Date.UTC(2024, 0, 1)) / 86_400_000);
}

/** The same word for everyone on a given day; a stride spreads topics out. */
export function wordOfTheDay(day: string): LearnWord | null {
  const pool = learnPool();
  if (pool.length === 0) return null;
  const i = ((dayIndex(day) * 37) % pool.length + pool.length) % pool.length;
  return pool[i] ?? null;
}

/** Saved glossary terms as learn words (the user's own list). */
export function glossaryWords(terms: { id: string; term: string; meaning: string }[]): LearnWord[] {
  return terms
    .filter((t) => t.term.trim() && t.meaning.trim())
    .map((t) => ({
      id: `g:${t.term.trim().toLowerCase()}`,
      english: t.meaning.trim(),
      zomi: t.term.trim(),
      pos: '',
      topic: 'everyday' as LearnTopicId,
    }));
}

function shuffle<T>(list: T[]): T[] {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface CardState {
  box: number;
  due: number;
  seen: number;
}

/**
 * A flashcard session: cards that are due first (oldest due first), then up
 * to `newLimit` cards never seen, capped at `size`.
 */
export function buildCardSession(
  words: LearnWord[],
  cards: Record<string, CardState | undefined>,
  now: number,
  newLimit: number,
  size = 15
): LearnWord[] {
  const due = words
    .filter((w) => {
      const c = cards[w.id];
      return c && c.seen > 0 && c.due <= now;
    })
    .sort((a, b) => (cards[a.id]?.due ?? 0) - (cards[b.id]?.due ?? 0));
  const fresh = words.filter((w) => !cards[w.id] || (cards[w.id]?.seen ?? 0) === 0).slice(0, Math.max(0, newLimit));
  return [...due, ...fresh].slice(0, size);
}

export type QuizDirection = 'toEnglish' | 'toZomi';

export interface QuizQuestion {
  word: LearnWord;
  direction: QuizDirection;
  prompt: string;
  options: string[];
  answer: string;
}

/** 10 questions with 4 options each, mixed directions, no duplicate options. */
export function buildQuiz(words: LearnWord[], count = 10, distractorPool: LearnWord[] = learnPool()): QuizQuestion[] {
  const picks = shuffle(words).slice(0, count);
  return picks.map((word, i) => {
    const direction: QuizDirection = i % 2 === 0 ? 'toEnglish' : 'toZomi';
    const answer = direction === 'toEnglish' ? word.english : word.zomi;
    const prompt = direction === 'toEnglish' ? word.zomi : word.english;
    const used = new Set<string>([answer.toLowerCase()]);
    const sameTopic = shuffle(distractorPool.filter((w) => w.topic === word.topic && w.id !== word.id));
    const others = shuffle(distractorPool.filter((w) => w.topic !== word.topic));
    const options: string[] = [answer];
    for (const w of [...sameTopic, ...others]) {
      if (options.length >= 4) break;
      const v = direction === 'toEnglish' ? w.english : w.zomi;
      // A word sharing the prompt ("lungdam" is thank, happy and glad) would be a second right answer.
      const shared = direction === 'toEnglish' ? w.zomi : w.english;
      if (shared.toLowerCase() === prompt.toLowerCase()) continue;
      if (used.has(v.toLowerCase())) continue;
      used.add(v.toLowerCase());
      options.push(v);
    }
    return { word, direction, prompt, options: shuffle(options), answer };
  });
}
