/**
 * Adds Zomi drafts for the labels the native iPhone app gained in 2.0
 * (source badges, coverage, report and suggest), then copies every label the
 * native app uses from constants/uiStrings.json into the iPhone app's
 * ui-strings.json and content/ui-strings.json (kept identical).
 *
 * New drafts are marked pending in constants/uiStringsPending.json for a
 * fluent reviewer. Existing keys are never overwritten.
 *
 * Run from expo/: bun scripts/sync-native-ui-strings.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Run from expo/.
const root = join(process.cwd(), "..");
const expoStringsPath = join(root, "expo/constants/uiStrings.json");
const pendingPath = join(root, "expo/constants/uiStringsPending.json");
const iosPath = join(root, "ios/ZomiTranslator/ui-strings.json");
const contentPath = join(root, "content/ui-strings.json");
const watchPath = join(root, "ios/ZomiWatch/ui-strings.json");
const androidPath = join(root, "android/app/src/main/assets/ui-strings.json");

/** Drafts for labels the Expo app doesn't have yet. */
const drafts: Record<string, string> = {
  // Android conversation mode entry (draft, needs review).
  "Conversation": "Kikum",
  // Documents, voice, camera and conversation (iPhone 2.0, part B).
  "%d of %d documents left this week": "Ni 7 sung ah laimai %d thei, na vekpi %d",
  "%d of %d parts done": "Hun %d zo, a vekpi %d",
  "%d%% of this document is verified": "Hih laimai ah %d%% kipsak",
  "Add a document": "Laimai beh in",
  "Add a letter, form or photo of a page. You check the text before anything is sent.": "Siksa, form ahih kei leh lim a beh in. Paih nak dingun text na en thei hi.",
  "Add to my library": "Ka laimai bu ah beh in",
  "Choose a file": "File khat teel in",
  "Choose photos": "Limte teel in",
  "Document title": "Laimai min",
  "Documents show which parts are verified and which are AI.": "Laimai ah bang kipsak a, bang AI hiam cih kilang hi.",
  "Documents translate letters, forms and pages up to 7,000 words.": "Laimai in siksa, form leh lim, kammal 7,000 zem thei, let thei hi.",
  "Hold the page flat and fill the frame.": "Lim hoih tak in koih in, frame sungah dim in.",
  "Microphone access is off. Turn it on in Settings.": "Microphone thehpaih a khak hi. Settings ah hong in.",
  "New document": "Laimai thak",
  "No text was found. Move closer and try again.": "Text hong muh nai lo hi. Kha deuh in thak in sin in.",
  "Nothing was heard. Try again, a little closer to the phone.": "Pau na ngaih theilo hi. Phone khen deuh in thak in sin in.",
  "Open Settings": "Settings hong in",
  "Part %d of %d": "Hun %d, a vekpi %d",
  "Reading the photo…": "Lim en lai…",
  "Reading…": "En lai…",
  "Recognised on your phone. Nothing is uploaded.": "Na phone ah ngai thei hi. A dang mun ah paih lo hi.",
  "Retake": "Lim thak la in",
  "Sign in to use documents — 3 a week, kept in your library.": "Laimai zat nadingin lut in — ni 7 sung ah 3, na laimai bu ah kikoih ding.",
  "Some parts couldn't be added. Check your library and try the rest again.": "Hun tawm khat beh thei lo hi. Na laimai bu en in, a dangte thak in sin in.",
  "Some parts couldn't be translated. Tap Translate to try them again.": "Hun tawm khat let thei lo hi. Translate nek in thak in sin in.",
  "Speak in English": "English in pau in",
  "Speak in Zomi": "Zomi in pau in",
  "Speech recognition is off. Turn it on in Settings.": "Pau ngaihna a khak hi. Settings ah hong in.",
  "Stop": "Khak in",
  "That didn't work. Please try again.": "Hih a hoih lo hi. Thak in sin kik in.",
  "That file couldn't be read. Try a PDF or a text file.": "Hih file en thei lo hi. PDF ahih kei leh text file dawng in.",
  "That photo couldn't be read. Try another one.": "Hih lim en thei lo hi. A dang khat dawng in.",
  "The document and its translation are removed from your library on every device.": "Laimai leh a letna te na laimai bu pan in na phone khempeuh ah kiphiat ding hi.",
  "Their words appear here in your language.": "A piak kammalte hong kipan ding hi, na pauhna in.",
  "This device can't use translation right now.": "Tu-in hih phone panin letna theih lo hi.",
  "This document has no text.": "Hih laimai sungah text om hi.",
  "This document is %d words — over the %d-word limit. It can go as %d parts, each with its own document in your library.": "Hih laimai kammal %d — %d a tawp a deuh hi. Hun %d ah paih thei hi, khat in khat in na laimai bu ah om ding.",
  "Translate %d parts": "Hun %d let in",
  "Translate in parts?": "Hun ah let ding hiam?",
  "Translate the document first, then export it.": "Laimai kiher in, ciah in khahkhiat in.",
  "Translate the rest": "A dang te let in",
  "Up to %d words each": "Khat in kammal %d zem thei",
  "Up to 7,000 words": "Kammal 7,000 zem thei",
  "You check the text before anything is sent. Nothing is translated until you tap Translate.": "Paih nak dingun text na en thei hi. Translate na nek nak hang a dang letna om lo hi.",
  "You've tried a lot just now. Please wait a minute.": "Tu-in tampi na sin zo hi. Minute khat zawh in thak in.",
  "Zomi speech is new": "Zomi pau hi thakpi hi",
  "Could not send. Please try again.": "Khak thei lo hi. Thak in khak kik in.",
  "You've sent a lot just now. Please try again in a few minutes.": "Tu-in tampi na khak zo hi. Minute tawm khat zawh ciangin khak kik in.",
  "Sending isn't available on this device right now.": "Tu-in hih phone panin khak theih lo hi.",
  "Example (optional)": "Entekna (deih leh)",
  "Verified words: %d of %d": "Kipsak kammal: %d, a vekpi %d",
  "Not in the dictionary yet. Tap to suggest:": "Kammal Bu sungah om nai lo. Genkhiat nadingin nek in:",
  AI: "AI",
  "Verified by the dictionary": "Kammal Bu in kipsak",
  "Written by AI": "AI in a gelh",
  "Saved on this phone": "Hih phone ah kikoih",
  // Learn, phrasebook, word lists and export (iPhone 2.0, part A).
  "%d due": "%d sin ding",
  "%d of %d learned": "%d sin zo, a vekpi %d",
  "%d of %d phrases verified": "Kammal tom %d kipsak, a vekpi %d",
  "%d of %d points today": "Tuni point %d, a deihna %d",
  "%d topics": "Thulu %d",
  "%d words": "Kammal %d",
  "%d-day streak": "Ni %d zom",
  "+%d points. Words you missed come back in your flashcards.": "+%d point. Na khial kammalte na kammal kaat ah hong kik ding hi.",
  "10 questions": "Dotna 10",
  "A few minutes a day builds your Zomi.": "Ni khat in minute tawm khat sin in na Zomi pau hong hoih semsem ding hi.",
  "AI translation is off": "AI letna khak hi",
  Again: "Kik in",
  "Already in this list.": "Hih list sungah om khin hi.",
  "Card %d of %d": "Kaat %d, a vekpi %d",
  "Choose a list": "List khat teel in",
  Colour: "Meel",
  "Couldn't make the file. Please try again.": "File bawl thei lo hi. Thak in sin kik in.",
  "Delete this list?": "Hih list phiat ding hiam?",
  "Everyday phrases for church, the clinic, school and more.": "Biakinn, damdawi inn, sang leh a dang a zat ding nitak kammal tomte.",
  "Excellent!": "Hoih mahmah hi!",
  "Exports show which parts are verified and which are AI.": "Khahkhiatna ah bang kipsak a, bang AI hiam cih kilang hi.",
  "Good practice!": "Hoih takin na sin hi!",
  "Hear English": "English in ngai in",
  "How do you say this in Zomi?": "Zomi in bang ci na hiam?",
  More: "A dang",
  "My word lists": "Ka kammal list",
  "No cards are due right now. Come back later, or take a quiz.": "Tu-in sin ding kaat om lo hi. Nungsang ciangin hong ciah kik in, ahih kei leh dotna dawng in.",
  "No word lists yet": "Kammal list om nai lo",
  OK: "OK",
  "Phrasebook topics": "Kammal laibu thulu",
  "Practise by topic": "Thulu tawh sin in",
  "Practised %d of the last 7 days": "Ni 7 sung ah ni %d sin",
  "Question %d of %d": "Dotna %d, a vekpi %d",
  "Save to a list": "List ah kem in",
  "Save to “My words”": "“Ka kammalte” ah kem in",
  "Saved on this phone. Sign in to keep them on all your devices.": "Hih phone ah kikoih hi. Na phone dang khempeuh ah om nadingin lut in.",
  "Tap Save on any translation or dictionary word to add it here.": "Hih mun ah behlap nadingin letna ahih kei leh Kammal Bu kammal khat ah Kem in nek in.",
  "Tap Save on any translation or dictionary word to start a list.": "List kipat nadingin letna ahih kei leh Kammal Bu kammal khat ah Kem in nek in.",
  "This list is full. Make a new list or remove some words.": "Hih list dim khin hi. List thak bawl in, ahih kei leh kammal pawlkhat paikhia in.",
  "This phrase isn't in the dictionary yet. Open Translate once and agree to AI translation to see it in Zomi.": "Hih kammal tom Kammal Bu sungah om nai lo hi. Zomi in et nadingin Letna khat vei hong in AI letna pom in.",
  "Well done!": "Hoih hi!",
  "You knew %d, and %d will come back soon.": "%d na thei a, %d hong kik pah ding hi.",
  "Your lists sync to every device you sign in on.": "Na lutna phone khempeuh ah na list hong kibang ding hi.",
  "“%@” and its %d words will be removed from all your devices.": "“%@” leh a kammal %d te na phone khempeuh panin kiphiat ding hi.",
  // Apple Watch app.
  "Also in the dictionary": "Kammal Bu ah om dangte",
  "Clear recent": "A naite phiat",
  "Did you mean": "Hih na ci hiam",
  "English → Zomi": "Mangkam → Zomi",
  "Zomi → English": "Zomi → Mangkam",
  "Free today: you've used your words. Sign in for unlimited translation.": "Tuni a man lo kammalte na zang khin zo hi. Ciangtan omlo letkhiatna adingin lut in.",
  "Loading the dictionary…": "Kammal Bu hong lut lai…",
  "Look up": "Zong in",
  "No connection. Dictionary words still work offline.": "Internet om lo. Kammal Bu kammalte kizang thei lai hi.",
  "Recent": "A nai",
  "Swap direction": "Lam khek in",
  "That's too long for the watch. Use the iPhone app.": "Hih nai-ek atu-in sau lua hi. iPhone app zang in.",
  "Translator": "Letkhiatna",
  "Type, speak or scribble": "Khet in, pau in ahih keileh gelh in",
  // Android 2.0 step 1: quick panel, tile and widget.
  Replace: "Khek in",
  "Open app": "App hong in",
  Also: "A dang",
  "Connecting…": "Kizom lai…",
  "Tap Translate for sentences. Single words appear as you type.": "Kammal tom adingin Translate nek in. Kammal khat na khet ciangin hong kilang pah hi.",
  "Open Zomi Translator to load today's word.": "Tuni kammal et nadingin Zomi Translator hong in.",
};

/** Labels the Android app reads with tr(), on top of the ones it already has. */
const androidKeys = [
  "AI",
  "Offline",
  "Verified",
  "Verified words: %d of %d",
  "Paste",
  "Close",
  "Copy",
  "Copied",
  "Clear",
  "Replace",
  "Open app",
  "Also",
  "Connecting…",
  "Translating…",
  "Translate",
  "Type or paste text",
  "Tap Translate for sentences. Single words appear as you type.",
  "Word of the day",
  "Open Zomi Translator to load today's word.",
  "Swap languages",
  "Zomi Translator",
  // Android Learn tab: labels the iPhone app already has.
  "%d due",
  "%d of %d learned",
  "%d of %d phrases verified",
  "%d of %d points today",
  "%d topics",
  "%d words",
  "%d-day streak",
  "+%d points. Words you missed come back in your flashcards.",
  "10 questions",
  "A few minutes a day builds your Zomi.",
  "Again",
  "All caught up",
  "Card %d of %d",
  "Done",
  "English",
  "Everyday phrases for church, the clinic, school and more.",
  "Excellent!",
  "Flashcards",
  "Good practice!",
  "Hear English",
  "How do you say this in Zomi?",
  "Knew it",
  "Learn",
  "New quiz",
  "Next",
  "No cards are due right now. Come back later, or take a quiz.",
  "Phrasebook",
  "Practise",
  "Practise again",
  "Practise by topic",
  "Practised %d of the last 7 days",
  "Question %d of %d",
  "Quiz",
  "See results",
  "Show in Zomi",
  "Show meaning",
  "Swap languages",
  "Tap to see the meaning",
  "That didn't work. Please try again.",
  "Translating…",
  "Try again",
  "Well done!",
  "What does this mean in English?",
  "Word of the day",
  "You knew %d, and %d will come back soon.",
  "Zomi",
  // Android voice input.
  "Speak",
  "Speak in English",
  "Speak in Zomi",
  "Zomi speech is new",
  "Tap the microphone and speak",
  "Microphone access is off. Turn it on in Settings.",
  "Nothing was heard. Try again, a little closer to the phone.",
  "You've tried a lot just now. Please wait a minute.",
  "This device can't use translation right now.",
  "Open Settings",
  "Stop",
  // Android conversation mode.
  "Conversation",
  "Their words appear here in your language.",
  "Save to history",
  "Saved to history",
  "Free today: you've used your words. Sign in for unlimited translation.",
];

/** Every label the native app's 2.0 screens read with L(). */
const nativeKeys = [
  // Documents, voice, camera and conversation (iPhone 2.0, part B).
  "%d words",
  "Cancel",
  "Choose a photo",
  "Close",
  "Copy",
  "Delete",
  "Delete this document?",
  "Documents",
  "Done",
  "Export",
  "Exports show which parts are verified and which are AI.",
  "Loading…",
  "More",
  "No documents yet",
  "Not in the dictionary yet. Tap to suggest:",
  "Offline: dictionary words still work.",
  "Rename",
  "Save to history",
  "Saved to history",
  "Share",
  "Speak",
  "Suggest a better translation",
  "Suggest a word",
  "Swap languages",
  "Take photo",
  "Tap the microphone and speak",
  "Tap to see the meaning",
  "Translate",
  "Translating…",
  "Translation appears here",
  "Type or paste text",
  "Verified words: %d of %d",
  ...Object.keys(drafts),
  "Better Zomi (optional)",
  "Better translation (optional)",
  "An editor checks every suggestion before anything changes.",
  "Suggest a better translation",
  "Suggest a word",
  "Close",
  "What is wrong?",
  "Type how you would say it",
  "You can also just tap Send to report it.",
  "English",
  "Send",
  "Thank you!",
  "You can follow it in My contributions.",
  "Verified",
  "Offline",
  // Learn, phrasebook, word lists and export: labels the Expo app already has.
  "Learn",
  "All caught up",
  "Delete list",
  "Export",
  "Flashcards",
  "Knew it",
  "List name",
  "New list",
  "New quiz",
  "Next",
  "Phrasebook",
  "Practise",
  "Practise again",
  "Quiz",
  "Remove",
  "Rename",
  "Save",
  "See results",
  "Show in Zomi",
  "Show meaning",
  "Tap to see the meaning",
  "This list was deleted.",
  "Translating…",
  "Translation history",
  "What does this mean in English?",
  "Word of the day",
  // Apple Watch app: labels that already exist elsewhere.
  "AI",
  "Hear English",
  "Interface language",
  "That didn't work. Please try again.",
  "This device can't use translation right now.",
  "Try again",
  "You've tried a lot just now. Please wait a minute.",
];

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const write = (p: string, v: unknown) => writeFileSync(p, JSON.stringify(v, null, 2) + "\n");

const expo: Record<string, string> = read(expoStringsPath);
const pending = read(pendingPath) as { keys: Record<string, { zomi: string; status: string }> };

let addedExpo = 0;
for (const [key, zomi] of Object.entries(drafts)) {
  if (key in expo) continue;
  expo[key] = zomi;
  pending.keys[key] = { zomi, status: "pending" };
  addedExpo++;
}
write(expoStringsPath, expo);
write(pendingPath, pending);

const native: Record<string, string> = read(iosPath);
let addedNative = 0;
for (const key of nativeKeys) {
  if (key in native) continue;
  native[key] = expo[key] ?? "";
  addedNative++;
}
write(iosPath, native);
write(contentPath, native);
write(watchPath, native);

// Android keeps its own key set; add its new labels without touching the rest.
const android: Record<string, string> = read(androidPath);
let addedAndroid = 0;
for (const key of androidKeys) {
  const value = expo[key] ?? native[key] ?? "";
  if (key in android && (android[key] || !value)) continue;
  android[key] = value;
  addedAndroid++;
}
write(androidPath, android);
console.log(`Android: +${addedAndroid} labels (${Object.keys(android).length} total).`);

console.log(`Expo: +${addedExpo} drafts. Native and content: +${addedNative} labels (${Object.keys(native).length} total).`);
