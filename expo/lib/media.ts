import { Platform } from 'react-native';

import { getAnonymousId } from '@/lib/anonymousId';

/**
 * Voice and camera uploads: a recording becomes text, a photo becomes lines of
 * text. Both run on the app's own server; guests may use them (rate limited).
 * Translating the result goes through the normal translator afterwards.
 */

export type SpeechLanguage = 'english' | 'zomi';

export class MediaError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const getBaseUrl = (): string => {
  const url = process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL || process.env.EXPO_PUBLIC_RORK_API_BASE_URL;
  if (url && url.length > 0) return url.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) return window.location.origin;
  return 'https://zomilanguage-backend.rork.app';
};

async function post<T>(path: string, payload: Record<string, unknown>, token?: string | null): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${getBaseUrl()}/api${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, anonymousId: await getAnonymousId() }),
    });
  } catch {
    throw new MediaError('network', 0);
  }
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!res.ok) throw new MediaError(typeof body.error === 'string' ? body.error : `http_${res.status}`, res.status);
  return body as T;
}

/** Reads a local file (recording or photo) as base64 without a data: prefix. */
export async function fileToBase64(uri: string): Promise<string> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? '');
        resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
      };
      reader.onerror = () => reject(new Error('read_failed'));
      reader.readAsDataURL(blob);
    });
  }
  const { File } = await import('expo-file-system');
  return new File(uri).base64();
}

/** The audio type of a recording, from its file name. */
export function audioMimeFor(uri: string): string {
  const lower = uri.toLowerCase().split('?')[0];
  if (lower.endsWith('.webm')) return 'audio/webm';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.3gp')) return 'audio/3gpp';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (Platform.OS === 'web' && lower.startsWith('blob:')) return 'audio/webm';
  return 'audio/mp4';
}

export async function transcribeRecording(
  uri: string,
  language: SpeechLanguage,
  token?: string | null
): Promise<string> {
  const data = await fileToBase64(uri);
  const body = await post<{ text?: string }>('/media/transcribe', { mimeType: audioMimeFor(uri), data, language }, token);
  return (body.text ?? '').trim();
}

export async function readPhotoLines(
  mimeType: string,
  data: string,
  token?: string | null
): Promise<string[]> {
  const body = await post<{ lines?: string[] }>('/media/read-photo', { mimeType, data }, token);
  return Array.isArray(body.lines) ? body.lines.filter((l) => typeof l === 'string' && l.trim()) : [];
}

/** A short, friendly message for a failed upload, in English (screens pass it through t()). */
export function mediaErrorMessage(err: unknown): string {
  const code = err instanceof MediaError ? err.code : 'unknown';
  switch (code) {
    case 'no_speech':
      return "I didn't catch that. Hold the button and speak clearly.";
    case 'no_text':
      return 'No text found in this photo. Try again closer, with good light.';
    case 'audio_too_large':
      return 'That recording is too long. Keep it under a minute.';
    case 'photo_too_large':
      return 'That photo is too large. Please try another one.';
    case 'rate_limited':
      return 'Please wait a moment and try again.';
    case 'blocked':
      return "This device can't use translation right now.";
    case 'network':
      return 'Network error. Please check your internet connection.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
