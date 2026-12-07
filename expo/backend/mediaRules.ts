// Voice and camera upload rules. Pure functions, tested in backend/tests/media-rules.test.ts.

/** About 60 seconds of phone audio (AAC ~ 32 KB/s is well under this). */
export const AUDIO_MAX_BYTES = 3 * 1024 * 1024;
/** Photos are resized on the phone; 6 MB leaves room for a sharp page. */
export const PHOTO_MAX_BYTES = 6 * 1024 * 1024;
export const PHOTO_MAX_LINES = 24;
const LINE_MAX_CHARS = 400;

export const MEDIA_GUEST_PER_MINUTE = 6;
export const MEDIA_MEMBER_PER_MINUTE = 20;

const AUDIO_TYPES: Record<string, string> = {
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "audio/mp4": "audio/mp4",
  "audio/aac": "audio/aac",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/webm": "audio/webm",
  "audio/ogg": "audio/ogg",
  "audio/mpeg": "audio/mpeg",
  "audio/mp3": "audio/mpeg",
  "audio/3gpp": "audio/3gpp",
};

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export type MediaLanguage = "english" | "zomi";

function cleanBase64(raw: unknown): string {
  let data = typeof raw === "string" ? raw.trim() : "";
  const comma = data.startsWith("data:") ? data.indexOf(",") : -1;
  if (comma !== -1) data = data.slice(comma + 1);
  return data.replace(/\s+/g, "");
}

function byteLength(data: string): number {
  return Math.floor((data.length * 3) / 4);
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export type AudioUpload =
  | { ok: true; mimeType: string; data: string; language: MediaLanguage }
  | { ok: false; error: "unsupported_audio" | "missing_audio" | "audio_too_large" | "invalid_language" };

export function checkAudioUpload(body: { mimeType?: unknown; data?: unknown; language?: unknown }): AudioUpload {
  const rawType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase().split(";")[0].trim() : "";
  const mimeType = AUDIO_TYPES[rawType];
  if (!mimeType) return { ok: false, error: "unsupported_audio" };
  const data = cleanBase64(body.data);
  if (!data || !BASE64.test(data)) return { ok: false, error: "missing_audio" };
  if (byteLength(data) > AUDIO_MAX_BYTES) return { ok: false, error: "audio_too_large" };
  const language = body.language === "english" || body.language === "zomi" ? body.language : null;
  if (!language) return { ok: false, error: "invalid_language" };
  return { ok: true, mimeType, data, language };
}

export type PhotoUpload =
  | { ok: true; mimeType: string; data: string }
  | { ok: false; error: "unsupported_photo" | "missing_photo" | "photo_too_large" };

export function checkPhotoUpload(body: { mimeType?: unknown; data?: unknown }): PhotoUpload {
  const raw = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  const mimeType = raw === "image/jpg" ? "image/jpeg" : raw;
  if (!PHOTO_TYPES.has(mimeType)) return { ok: false, error: "unsupported_photo" };
  const data = cleanBase64(body.data);
  if (!data || !BASE64.test(data)) return { ok: false, error: "missing_photo" };
  if (byteLength(data) > PHOTO_MAX_BYTES) return { ok: false, error: "photo_too_large" };
  return { ok: true, mimeType, data };
}

/** Rate-limit keys: members by account; guests by device and by network together. */
export function mediaRateLimit(who: { userId: string | null; anonymousId: string; networkId: string }): {
  keys: string[];
  limit: number;
} {
  if (who.userId) return { keys: [`media:user:${who.userId}`], limit: MEDIA_MEMBER_PER_MINUTE };
  const keys: string[] = [];
  if (who.anonymousId) keys.push(`media:anon:${who.anonymousId}`);
  keys.push(`media:net:${who.networkId || "unknown"}`);
  return { keys, limit: MEDIA_GUEST_PER_MINUTE };
}

/** Splits text read from a photo into trimmed, non-empty lines, each at most 400 characters. */
export function splitPhotoLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/\s+/g, " ").trim();
    while (line.length > LINE_MAX_CHARS) {
      const cut = line.lastIndexOf(" ", LINE_MAX_CHARS);
      const at = cut > 0 ? cut : LINE_MAX_CHARS;
      out.push(line.slice(0, at).trim());
      line = line.slice(at).trim();
    }
    if (line) out.push(line);
    if (out.length >= PHOTO_MAX_LINES) break;
  }
  return out.slice(0, PHOTO_MAX_LINES);
}
