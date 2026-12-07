/**
 * Adds Zomi drafts for the Documents (Laimai) screens to uiStrings.json and
 * lists them as pending review. Existing keys are never overwritten.
 * Run: bun scripts/add-document-strings.ts (from expo/)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DRAFTS: Record<string, string> = {
  Documents: 'Laimai',
  Document: 'Laimai',
  'Translate whole documents': 'Laimai buppi letkhiatna',
  'PDF, Word, photos of pages or pasted text, up to 7,000 words. 3 documents a week, free. Sign in to start.':
    'PDF, Word, laimai lim, ahih kei leh kammal 7,000 dong. Kal khat in laimai 3, a man om lo. Kipatna dingin lut in.',
  'Add a letter from school, a form or a notice above. You check it before anything is sent.':
    'Sangkah lai, form, ahih kei leh thuzakna a tung lamah guang in. Kuama kiang a kikhak ma-in na en masa ding hi.',
  'No documents yet': 'Laimai om nai lo',
  'Open a text file': 'Text file honin',
  'Opened documents stay readable offline · Download as PDF, Word or text':
    'Na hon laimaite internet om lo in zong sim thei · PDF, Word, ahih kei leh text in la in',
  'Opening...': 'Hong honkhia...',
  'Reading the text...': 'Kammalte sim lai...',
  'Photo of a page': 'Laimai lim',
  'Take a photo': 'Lim la in',
  'Choose from photos': 'Lim teelna panin teel in',
  'Could not open': 'Hon thei lo',
  'Could not delete': 'Phiat thei lo',
  'Could not rename': 'Min khek thei lo',
  'Could not export': 'Khah thei lo',
  'Delete this document?': 'Hih laimai phiat ding maw?',
  'This does not give back a document for this week.': 'Hih in tu kal a laimai khat hong pia kik lo hi.',
  'left this week': 'tu kal in a om lai',
  Resets: 'A kipat kikna',
  'up to': 'dong',
  words: 'kammal',
  of: 'sung panin',
  Section: 'Tawhkhat',
  Paused: 'Khawl',
  'Paused. Open to continue.': 'Khawl hi. Zom nawn dingin honin.',
  'Continue translating': 'Letkhiat zom in',
  Translating: 'Letkhiat lai',
  'Translating...': 'Letkhiat lai...',
  Waiting: 'Ngak lai',
  'Translation done': 'Letkhiatna zo',
  'verified words': 'kammal kisiansuah',
  'words came from the verified dictionary. The rest is AI.':
    'kammalte kisiansuah Kammal Bu panin hong pai hi. A dangte AI hi.',
  'You can leave this screen. Translation keeps going while the app is open.':
    'Hih screen na paisan thei hi. App a kihon sung letkhiatna kizom lai ding hi.',
  Translation: 'Letkhiatna',
  'Side by side': 'Kiang tuah',
  'Side by side PDF': 'Kiang tuah PDF',
  Export: 'Khahkhiat',
  'Only the finished sections are exported.': 'A zo tawhkhatte bek kikhahkhia hi.',
  Text: 'Text',
  Copy: 'Copy',
  Rename: 'Min khek',
  'Offline copy': 'Internet om lo a copy',
  Paste: 'Koih',
  Photo: 'Lim',
  'Tap to try again.': 'Sin nawn dingin nuai in.',
  'Check before translating': 'Letkhiat ma-in en masa in',
  'Document name': 'Laimai min',
  Direction: 'Lam',
  'Swap languages': 'Pau khek in',
  'Paste or type the text here': 'Kammalte hiah koih in ahih kei leh at in',
  'This is longer than one document. Tap Translate to split it into parts.':
    'Hih laimai khat sang in a sau zaw hi. Khen dingin Letkhiat nuai in.',
  'This uses one of your documents for this week.': 'Hih in tu kal a na laimai khat zang ding hi.',
  'Too long for one document. Pick a part:': 'Laimai khat a ding sau lua hi. A tawhkhat teel in:',
  'Translate document': 'Laimai letkhia in',
  Part: 'Tawhkhat',
  'Sign in to translate documents.': 'Laimai letkhiat dingin lut in.',
  'Something went wrong. Try again.': 'Khat peuh a khial hi. Sin nawn in.',
  'Please wait a moment and try again.': 'Sawtlo ngak in la sin nawn in.',
  'The translator is busy. Trying again shortly.': 'Letkhiatna a buai hi. Sawtlo-in sin nawn ding hi.',
  'Add some text first.': 'Kammal khenkhat guang masa in.',
  'This document is longer than the word limit.': 'Hih laimai kammal tawpna sang in a sau zaw hi.',
  'This document is too long.': 'Hih laimai a sau lua hi.',
  'Pick two different languages.': 'Pau tuam nih teel in.',
  'This file is too large. Use a file under 10 MB.': 'Hih file a lian lua hi. 10 MB nuai a file zang in.',
  'The file could not be opened.': 'File hon thei lo hi.',
  'No text was found in this file.': 'Hih file sungah kammal om lo hi.',
  'This document was not found.': 'Hih laimai mu lo hi.',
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
