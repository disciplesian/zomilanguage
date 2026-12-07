/**
 * Writes the Learn word pool (verified dictionary senses only) as JSON for the
 * native iPhone, Watch and Android apps and their widgets, so the word of the day is the same on
 * every platform. Re-run after changing CURATED in lib/learnWords.ts.
 * Run: bun scripts/export-learn-words.ts (from expo/)
 */
import { writeFileSync } from 'node:fs';
import { learnPool, LEARN_TOPICS } from '@/lib/learnWords';

const pool = learnPool().map((w) => ({ id: w.id, english: w.english, zomi: w.zomi, pos: w.pos, topic: w.topic }));
const payload = JSON.stringify({ version: 1, epoch: '2024-01-01', stride: 37, topics: LEARN_TOPICS, words: pool });

for (const path of [
  '../ios/ZomiTranslator/learn-words.json',
  '../ios/ZomiWidget/learn-words.json',
  '../ios/ZomiWatch/learn-words.json',
  '../ios/ZomiWatchComplication/learn-words.json',
  '../android/app/src/main/assets/learn-words.json',
]) {
  writeFileSync(path, payload + '\n');
}
console.log(`wrote ${pool.length} learn words`);
