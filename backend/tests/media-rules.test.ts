// Voice and camera upload rules: which recordings and photos the server reads,
// how big they may be, how many a guest or member may send, and how a photo's
// text is split into lines. `bun test media-rules`.
import { expect, test } from "bun:test";

import {
  AUDIO_MAX_BYTES,
  MEDIA_GUEST_PER_MINUTE,
  MEDIA_MEMBER_PER_MINUTE,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_LINES,
  checkAudioUpload,
  checkPhotoUpload,
  mediaRateLimit,
  splitPhotoLines,
} from "../../expo/backend/mediaRules";

const b64 = (bytes: number) => "A".repeat(Math.ceil((bytes * 4) / 3 / 4) * 4);

test("a normal phone recording is accepted, with a data: prefix stripped", () => {
  const r = checkAudioUpload({ mimeType: "audio/m4a", data: `data:audio/m4a;base64,${b64(30_000)}`, language: "english" });
  expect(r.ok).toBe(true);
  if (r.ok) {
    expect(r.mimeType).toBe("audio/mp4");
    expect(r.language).toBe("english");
    expect(r.data.startsWith("data:")).toBe(false);
  }
});

test("web recordings (webm with codecs) are accepted and normalised", () => {
  const r = checkAudioUpload({ mimeType: "audio/webm;codecs=opus", data: b64(10_000), language: "zomi" });
  expect(r).toMatchObject({ ok: true, mimeType: "audio/webm", language: "zomi" });
});

test("unknown types, junk data and missing languages are refused", () => {
  expect(checkAudioUpload({ mimeType: "video/mp4", data: b64(100), language: "english" })).toEqual({ ok: false, error: "unsupported_audio" });
  expect(checkAudioUpload({ mimeType: "audio/wav", data: "not base64!!", language: "english" })).toEqual({ ok: false, error: "missing_audio" });
  expect(checkAudioUpload({ mimeType: "audio/wav", data: "", language: "english" })).toEqual({ ok: false, error: "missing_audio" });
  expect(checkAudioUpload({ mimeType: "audio/wav", data: b64(100), language: "french" })).toEqual({ ok: false, error: "invalid_language" });
});

test("recordings over the size cap are refused", () => {
  expect(checkAudioUpload({ mimeType: "audio/aac", data: b64(AUDIO_MAX_BYTES + 4096), language: "english" })).toEqual({ ok: false, error: "audio_too_large" });
  expect(checkAudioUpload({ mimeType: "audio/aac", data: b64(AUDIO_MAX_BYTES - 4096), language: "english" }).ok).toBe(true);
});

test("photos: images only, jpg normalised, size capped", () => {
  expect(checkPhotoUpload({ mimeType: "image/jpg", data: b64(5000) })).toMatchObject({ ok: true, mimeType: "image/jpeg" });
  expect(checkPhotoUpload({ mimeType: "application/pdf", data: b64(5000) })).toEqual({ ok: false, error: "unsupported_photo" });
  expect(checkPhotoUpload({ mimeType: "image/png", data: b64(PHOTO_MAX_BYTES + 4096) })).toEqual({ ok: false, error: "photo_too_large" });
  expect(checkPhotoUpload({ mimeType: "image/png", data: "" })).toEqual({ ok: false, error: "missing_photo" });
});

test("members get a higher per-minute allowance than guests, keyed per person and network", () => {
  expect(MEDIA_MEMBER_PER_MINUTE).toBeGreaterThan(MEDIA_GUEST_PER_MINUTE);
  expect(mediaRateLimit({ userId: "u1", anonymousId: "a1", networkId: "1.2.3.4" })).toEqual({
    keys: ["media:user:u1"],
    limit: MEDIA_MEMBER_PER_MINUTE,
  });
  expect(mediaRateLimit({ userId: null, anonymousId: "a1", networkId: "1.2.3.4" })).toEqual({
    keys: ["media:anon:a1", "media:net:1.2.3.4"],
    limit: MEDIA_GUEST_PER_MINUTE,
  });
  expect(mediaRateLimit({ userId: null, anonymousId: "", networkId: "" }).keys).toEqual(["media:net:unknown"]);
});

test("photo text splits into short trimmed lines, capped", () => {
  expect(splitPhotoLines("  OPEN  \n\n Welcome to\nthe clinic \n")).toEqual(["OPEN", "Welcome to", "the clinic"]);
  const many = Array.from({ length: PHOTO_MAX_LINES + 10 }, (_, i) => `line ${i}`).join("\n");
  expect(splitPhotoLines(many)).toHaveLength(PHOTO_MAX_LINES);
  expect(splitPhotoLines("")).toEqual([]);
  const long = "word ".repeat(200).trim();
  for (const line of splitPhotoLines(long)) expect(line.length).toBeLessThanOrEqual(400);
});
