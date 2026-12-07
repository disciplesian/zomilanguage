/**
 * Adds Zomi drafts for the voice, camera and conversation screens to
 * uiStrings.json and lists them as pending review. Existing keys are never
 * overwritten.
 * Run: bun scripts/add-media-strings.ts (from expo/)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DRAFTS: Record<string, string> = {
  Speak: 'Pau in',
  Camera: 'Lim la',
  Conversation: 'Kikum',
  'Listening…': 'Ngai lai…',
  'Translating…': 'Let lai…',
  'Tap the microphone and speak': 'Microphone hong nek inla, pau in',
  'Tap to speak again': 'Pau kik nadingin hong nek in',
  'I speak': 'Ka pau',
  'Translate to': 'Let ding pau',
  'Swap languages': 'Pau lai in',
  'Read translations aloud': 'Letna aw khau in sim in',
  'Stop and translate': 'Khawl inla let in',
  'Start speaking': 'Pau kipan in',
  'Speak one or two sentences at a time. Words from the verified dictionary are used first.':
    'Vei khat in kammal zang khat ahih kei leh nih pau in. Dictionary kiciamteh a kammalte masa pen in kizang hi.',
  'You said': 'Na pau',
  Verified: 'Kiciamteh',
  Offline: 'Internet om lo',
  Listen: 'Ngai in',
  Copy: 'Copy in',
  Copied: 'Copy khin',
  'Copy all': 'Khempeuh copy in',
  'New photo': 'Lim thak',
  'Take photo': 'Lim la in',
  Light: 'Khuavak',
  'Choose a photo': 'Lim khat teel in',
  'Allow camera': 'Camera phal in',
  'Open settings': 'Settings hong in',
  'Reading the text…': 'Laimal sim lai…',
  'Fit the text inside the frame': 'Laimal pen kulh sungah koih in',
  'Translate signs, letters and notices': 'Ciamtehna, laikhak leh thuzaksakna let in',
  'Point your camera at printed text and each line appears with its translation.':
    'Na camera laimal tungah ngat inla, a kigial khat ciat a letna tawh hong kilang ding hi.',
  'Camera access is off for Zomi Translator.': 'Zomi Translator in camera zat theih lo hi.',
  'Microphone access is off. Turn it on in your phone settings to speak.':
    'Microphone zat theih lo hi. Pau nadingin na phone settings ah hong in.',
  'Could not translate this line.': 'Hih kigial let theih lo hi.',
  'Save to history': 'Tangthu ah kem in',
  'Saved to history': 'Tangthu ah kikem khin',
  Close: 'Khak in',
  message: 'thu',
  messages: 'thute',
  'Sign in': 'Lut in',
  'No text found in this photo. Try again closer, with good light.':
    'Hih lim sungah laimal kimu lo hi. Khuavak hoih takin a naibang in la kik in.',
  'That recording is too long. Keep it under a minute.': 'Aw kilakna sau lua hi. Minit khat sung bek pau in.',
  'That photo is too large. Please try another one.': 'Hih lim lian lua hi. A dang khat zang in.',
  'Please wait a moment and try again.': 'Tawmvei ngak inla sin kik in.',
  'Network error. Please check your internet connection.': 'Network buaina. Na internet en in.',
  'Something went wrong. Please try again.': 'Khat peuhpeuh buai hi. Sin kik in.',
  'Nothing to translate.': 'Let ding om lo hi.',
  'Your session expired. Please sign in again from Settings.': 'Na lutna bei khin hi. Settings panin lut kik in.',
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
