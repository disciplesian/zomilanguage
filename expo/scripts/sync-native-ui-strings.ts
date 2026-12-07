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
