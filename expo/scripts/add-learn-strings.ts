/**
 * Adds Zomi drafts for the Learn (Sinna) screens to uiStrings.json and lists
 * them as pending review. Existing keys are never overwritten.
 * Run: bun scripts/add-learn-strings.ts (from expo/)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DRAFTS: Record<string, string> = {
  Learn: 'Sinna',
  'Words from the verified dictionary, a few minutes a day.': 'Dictionary kiciamteh panin kammalte, ni khat in minit tawmno.',
  'Word of the day': 'Tuni kammal',
  'Hear the English word': 'English kammal ngai in',
  'Practise this topic': 'Hih thulu sin in',
  'day streak': 'ni zom',
  'days streak': 'ni zom',
  'Start your streak today': 'Tuni in na sinna kipan in',
  Best: 'A hoih pen',
  'Practise once a day': 'Ni khat in vei khat sin in',
  "Today's goal": 'Tuni ngimna',
  points: 'mark',
  Flashcards: 'Kammal kaat',
  due: 'sin ding',
  'All caught up': 'Khempeuh zo khin',
  Quiz: 'Dotna',
  questions: 'dotna',
  'My words': 'Ka kammalte',
  saved: 'kikem',
  'Save words to practise': 'Sin dingin kammalte kem in',
  Learned: 'Sin khin',
  Topics: 'Thulute',
  Everyday: 'Nitengin',
  Family: 'Innkuan',
  Food: 'An',
  Church: 'Biakinn',
  'Body & health': 'Pumpi leh cidamna',
  Feelings: 'Lungsim',
  Nature: 'Leitung piansak',
  Numbers: 'Nambat',
  Time: 'Hun',
  Actions: 'Gamtatna',
  Places: 'Munte',
  Describing: 'Genna',
  'Your progress is saved to your account.': 'Na sinna na account ah kikem hi.',
  'Sign in to keep your progress on all your devices.': 'Na phone khempeuh ah na sinna kem dingin lut in.',
  'Save words from the dictionary or a translation to practise them here.':
    'Dictionary ahih kei leh letkhiatna panin kammalte kem in, hih mun ah sin thei ding hi.',
  'No cards are due right now. Try a quiz or pick a topic.': 'Tu in sin ding om nai lo. Dotna khat sin in ahih kei leh thulu khat teel in.',
  'Take a quiz': 'Dotna dawng in',
  'Nicely done!': 'Hoih mahmah hi!',
  known: 'thei',
  'Day streak': 'Ni zom',
  'Practise more': 'Sin belap in',
  'Tap to flip': 'Khek dingin nek in',
  'Tap to see the meaning': 'A khiatna et dingin nek in',
  'New word': 'Kammal thak',
  'Still learning': 'Sin lai',
  'Knew it': 'Ka thei',
  'Show meaning': 'A khiatna en in',
  'Perfect score!': 'Khempeuh dik hi!',
  'Great work!': 'Hoih mahmah!',
  'Keep practising!': 'Sin zom in!',
  'New best': 'A hoih pen thak',
  'Words to review': 'Et kik ding kammalte',
  'These come back in your flashcards.': 'Hihte na kammal kaat ah hong kik ding hi.',
  'New quiz': 'Dotna thak',
  'What does this mean in English?': 'English in bang ci na hiam?',
  'Choose the Zomi word': 'Zomi kammal teel in',
  'See results': 'A tawpna en in',
  Next: 'A zom',
};

const stringsPath = 'constants/uiStrings.json';
const pendingPath = 'constants/uiStringsPending.json';
const strings = JSON.parse(readFileSync(stringsPath, 'utf8')) as Record<string, string>;
const pending = JSON.parse(readFileSync(pendingPath, 'utf8')) as { keys: Record<string, { zomi: string; status: string }> };

let added = 0;
for (const [en, zomi] of Object.entries(DRAFTS)) {
  if (strings[en]) continue;
  strings[en] = zomi;
  pending.keys[en] = { zomi, status: 'pending' };
  added += 1;
}
writeFileSync(stringsPath, JSON.stringify(strings, null, 2) + '\n');
writeFileSync(pendingPath, JSON.stringify(pending, null, 2) + '\n');
console.log(`added ${added} Zomi drafts`);
