// Replaces outside brand names in the user-facing legal pages and notices with plain descriptions.
// Run with: bun scripts/remove-brand-names.ts (safe to run again).
import { readFileSync, writeFileSync } from "node:fs";

const replacements: [string, string][] = [
  ["Signing in with Google or Apple is optional and gives you", "Signing in is optional and gives you"],
  ["If you sign in with Google or Apple we receive your user identifier", "If you sign in, we receive from your sign-in provider your user identifier"],
  ["Google (Gemini API) creates translations from the text you submit.", "A third-party AI translation provider creates translations from the text you submit."],
  ["Google and Apple provide optional sign-in.", "The sign-in provider you choose handles optional sign-in."],
  ["Signing in with Google or Apple is optional. If you create", "Signing in is optional. If you create"],
  ["Make sure you signed in with the same Google or Apple account.", "Make sure you signed in with the same account you used before."],
  ["service, which uses Google Gemini, with a secure backup AI service.", "service, which uses a third-party AI provider, with a secure backup AI service."],
  ["Zomi AI service, which uses Google Gemini, with a secure backup AI service.", "Zomi AI service, which uses a third-party AI provider, with a secure backup AI service."],
  ["Sign in with Google or Apple for unlimited translation", "Sign in for unlimited translation"],
];

const files = [
  "web/src/content/info-pages.json",
  "ios/ZomiTranslator/info-pages.json",
  "android/app/src/main/assets/info-pages.json",
  "expo/constants/infoPages.json",
  "web/src/pages/Translate.tsx",
  "web/src/pages/Settings.tsx",
  "web/src/components/SignInPanel.tsx",
  "ios/ZomiTranslator/Views/TranslatorView.swift",
  "ios/ZomiTranslator/Views/DictionaryView.swift",
  "ios/ZomiTranslator/Views/AccountCard.swift",
  "android/app/src/main/java/com/rork/zomilanguageportal/ui/screens/SettingsScreen.kt",
];

for (const file of files) {
  let text = readFileSync(file, "utf8");
  let count = 0;
  for (const [from, to] of replacements) {
    const parts = text.split(from);
    count += parts.length - 1;
    text = parts.join(to);
  }
  writeFileSync(file, text);
  console.log(`${file}: ${count} change(s)`);
}
