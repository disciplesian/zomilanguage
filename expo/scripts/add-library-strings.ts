/**
 * Adds Zomi drafts for the phrasebook, collections and profile dashboard to
 * uiStrings.json and lists them as pending review. Existing keys are never
 * overwritten.
 * Run: bun scripts/add-library-strings.ts (from expo/)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DRAFTS: Record<string, string> = {
  Phrasebook: 'Kammal laibu',
  Collections: 'Kammal kemna',
  'My words': 'Ka kammalte',
  'New list': 'List thak',
  'List name': 'List min',
  Create: 'Bawl in',
  Rename: 'Min khek in',
  'Delete list': 'List phiat in',
  'Empty list': 'List awng',
  'No lists yet': 'List om nai lo hi',
  lists: 'listte',
  word: 'kammal',
  phrases: 'kammal zangte',
  translations: 'letnate',
  verified: 'kiciamteh',
  Save: 'Kem in',
  Saved: 'Kikem khin',
  'Save to list': 'List ah kem in',
  'Already in this list': 'Hih list ah om khin',
  'This list is full': 'Hih list dim khin hi',
  'You have reached the most lists': 'List na neih theih tawp na tung khin hi',
  Remove: 'Paikhia in',
  'Show in Zomi': 'Zomi in en in',
  Practise: 'Sinsak in',
  'Practise again': 'Sinsak kik in',
  'Still learning': 'Sin lai lai',
  'I knew it': 'Ka thei hi',
  'Words you knew': 'Na theih kammalte',
  'Tap to turn the card': 'Kat lehheina dingin hong nek in',
  'This list was deleted.': 'Hih list kiphiat khin hi.',
  'This topic was not found.': 'Hih thulu kimu lo hi.',
  'This removes the list and its words from all your devices.':
    'Hih in list leh a sung kammalte na device khempeuh panin phiat ding hi.',
  'Tap the bookmark on any word, phrase or translation to save it here.':
    'Kammal, kammal zang ahih kei leh letna khat peuhpeuh a bookmark hong nek inla hiah kem in.',
  'Save words to your own lists.': 'Na list ah kammalte kem in.',
  'Saved on this phone. Sign in to sync your lists.': 'Hih phone ah kikem hi. Na listte zat zawh nading lut in.',
  'Saved on this device. Sign in to keep it on every device.':
    'Hih device ah kikem hi. Device khempeuh ah kem nadingin lut in.',
  'Synced to all your devices': 'Na device khempeuh ah kikem hi',
  'Ready phrases for everyday moments. Tap a topic.': 'Ni teng zat ding kammal zangte. Thulu khat teel in.',
  'Verified phrases show Zomi right away. Others translate when you tap Show in Zomi.':
    'Kiciamteh kammal zangte Zomi in pai pai kilang hi. A dangte "Zomi in en in" na nek ciangin kilet ding hi.',
  'Phrases marked AI are not verified yet. Report or suggest a better wording from any translation.':
    'AI kici kammal zangte kiciamteh nai lo hi. Letna khat peuhpeuh panin a hoih zaw genkhiat thei hi.',
  'My progress': 'Ka khantohna',
  'Words translated': 'Kilet kammalte',
  'Day streak': 'Ni zom',
  'Words learned': 'Kisin kammalte',
  'Saved words': 'Kikem kammalte',
  'This week': 'Hih kalsung',
  'Learning days': 'Sinna niteng',
  'My contributions': 'Ka panpihnate',
  'Suggestions and reports you send appear here with their status.':
    'Na thak genkhiatna leh report te a dinmun tawh hiah kilang ding hi.',
  'Could not load right now.': 'Tu in hong lut thei lo hi.',
  'Loading…': 'Hong lut lai…',
  'Translate long texts and files.': 'Laimal sau leh file te let in.',
  'left this week': 'hih kalsung a om lai',
  'Sign in for documents and sync': 'Laimai leh kemna dingin lut in',
  Greetings: 'Kibiakna',
  'Hello, how are you, thank you': 'Na dam hiam, ka lungdam hi',
  'Worship, prayer and blessings': 'Biakna, thungetna leh thupha',
  'Parents, children and relatives': 'Nu le pa, tate leh sanggamte',
  Travel: 'Khualzinna',
  'Directions, tickets and getting around': 'Lampi, ticket leh vakna',
  'Meals, the market and the table': 'Ann, dawl leh dohkan',
  Health: 'Cidamna',
  'Feeling unwell and getting help': 'Cina leh panpihna ngetna',
  'Counting, prices and age': 'Simna, man leh kum',
  Doctor: 'Siavuan',
  'Clinic visits and appointments': 'Damdawi inn pai leh hun khensatna',
  School: 'Sangkah',
  'Teachers, classes and letters home': 'Sia, sangkah leh inn lam laikhak',
  'Government office': 'Kumpi zumpi',
  'Forms, letters and appointments': 'Form, laikhak leh hun khensatna',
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
