/**
 * Adds Zomi drafts for report/suggest sheets, the Export sheet and
 * "Download my data" to uiStrings.json and lists them as pending review.
 * Existing keys are never overwritten.
 * Run: bun scripts/add-community-export-strings.ts (from expo/)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DRAFTS: Record<string, string> = {
  'Suggest a better translation': 'Letna hoih zaw genkhia in',
  'Suggest a word': 'Kammal khat genkhia in',
  'Better Zomi (optional)': 'Zomi hoih zaw (deih leh)',
  'Better translation (optional)': 'Letna hoih zaw (deih leh)',
  'Type how you would say it': 'Na gen ding bang in at in',
  'You can also just tap Send to report it.': 'Genkhiat nadingin Khak in bek na nek thei hi.',
  'What is wrong?': 'Bang khial hiam?',
  'An editor checks every suggestion before anything changes.': 'Bangmah a kikhek ma-in editor in genkhiatna khempeuh en hi.',
  'You can follow it in My contributions.': 'Ka panpihnate ah na zui thei hi.',
  'Thank you!': 'Ka lungdam hi!',
  'Each item is marked Verified or AI in the file.': 'File sungah a khat ciat Kiciamteh ahih kei leh AI ci-in kilim hi.',
  'Nothing to export yet.': 'Khahkhiat ding om nai lo hi.',
  'Export failed. Please try again.': 'Khahkhiat theih lo hi. Kik sin in.',
  PDF: 'PDF',
  'With the logo, ready to share': 'Logo tawh, hawm dingin kiging',
  Spreadsheet: 'Spreadsheet',
  'Opens in Excel or Sheets': 'Excel ahih kei leh Sheets ah kihong hi',
  'Import into a flashcard app': 'Kammal kaat app ah koih in',
  'Plain text for any app': 'App khempeuh adingin text',
  Print: 'Print in',
  'Send to a printer': 'Printer ah khak in',
  'Data file': 'Data file',
  'Everything, as one file.': 'A vekpi, file khat in.',
  'Translation history': 'Letna tangthu',
  'What is shown': 'A kilangte',
  'Last 7 days': 'Ni 7 a beite',
  'Last 30 days': 'Ni 30 a beite',
  Favorites: 'Deihsakte',
  Share: 'Hawm in',
  'Download my data': 'Ka data la in',
  'History, collections, learning, documents and settings in one file.':
    'Tangthu, kemna, sinna, laimai leh setting, file khat in.',
  'Your data file is ready.': 'Na data file kiging khin hi.',
  'Person A': 'Mi A',
  'Person B': 'Mi B',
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
