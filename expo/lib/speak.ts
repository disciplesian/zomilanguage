import * as Speech from 'expo-speech';

/**
 * Reads text aloud. English uses the phone's English voice. Zomi has no voice
 * of its own on phones yet, so it is read by a pronunciation voice (labelled
 * Beta in the UI) until native-speaker recordings exist.
 */
export function speakText(
  text: string,
  language: 'english' | 'zomi',
  handlers?: { onStart?: () => void; onDone?: () => void }
): void {
  const clean = text.trim();
  if (!clean) return;
  Speech.stop();
  handlers?.onStart?.();
  Speech.speak(clean, {
    language: 'en-US',
    rate: language === 'zomi' ? 0.82 : 0.92,
    pitch: language === 'zomi' ? 1.02 : 1,
    onDone: handlers?.onDone,
    onStopped: handlers?.onDone,
    onError: handlers?.onDone,
  });
}

export function stopSpeaking(): void {
  Speech.stop();
}
