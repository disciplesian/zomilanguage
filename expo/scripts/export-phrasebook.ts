/**
 * Writes the starter phrasebook as JSON for the native iPhone and Android apps, so both
 * apps show the same topics and phrases. Zomi is only included where the
 * Expo phrasebook has it from the trusted glossary (shown as Verified); every
 * other phrase is translated on request through the verified-first engine.
 * Re-run after changing constants/phrasebook.ts.
 * Run: bun scripts/export-phrasebook.ts (from expo/)
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PHRASE_TOPICS } from '@/constants/phrasebook';

const topics = PHRASE_TOPICS.map((t) => ({
  id: t.id,
  name: t.name,
  blurb: t.blurb,
  color: t.color,
  phrases: t.phrases.map((p) => ({ id: p.id, english: p.english, ...(p.zomi ? { zomi: p.zomi } : {}) })),
}));

const payload = JSON.stringify({ version: 1, topics }) + '\n';
for (const target of ['../ios/ZomiTranslator/phrasebook.json', '../android/app/src/main/assets/phrasebook.json']) {
  writeFileSync(join(process.cwd(), target), payload);
}
console.log(`wrote ${topics.length} topics, ${topics.reduce((n, t) => n + t.phrases.length, 0)} phrases`);
