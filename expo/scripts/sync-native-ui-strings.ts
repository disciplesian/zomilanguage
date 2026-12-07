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

/** Drafts for labels the Expo app doesn't have yet. */
const drafts: Record<string, string> = {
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
};

/** Every label the native app's 2.0 screens read with L(). */
const nativeKeys = [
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

console.log(`Expo: +${addedExpo} drafts. Native and content: +${addedNative} labels (${Object.keys(native).length} total).`);
