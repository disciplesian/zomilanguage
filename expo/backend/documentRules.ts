/**
 * Pure rules for document translation: counting words, splitting a document
 * into sections the translator handles well, and offering a long document as
 * parts that each fit the word limit. No I/O, so they run in plain tests.
 */

/** Words per section: long enough for context, short enough for accuracy. */
export const SECTION_TARGET_WORDS = 220;
/** A section never grows past this many characters. */
export const SECTION_MAX_CHARS = 2400;
/** Characters accepted in one upload (about 7,000 words plus slack). */
export const DOCUMENT_MAX_CHARS = 120_000;

export function documentWordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Normalises line endings, trims trailing spaces and collapses blank runs. */
export function normalizeDocumentText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Splits a paragraph that is too long into sentence groups. */
function splitLongParagraph(paragraph: string): string[] {
  const sentences = paragraph.match(/[^.!?。]+[.!?。]+["')\]]*\s*|[^.!?。]+$/g) ?? [paragraph];
  const out: string[] = [];
  let current = "";
  for (const raw of sentences) {
    let sentence = raw;
    // A single run-on "sentence" longer than a section is cut at spaces.
    while (sentence.length > SECTION_MAX_CHARS) {
      const cut = sentence.lastIndexOf(" ", SECTION_MAX_CHARS);
      const at = cut > SECTION_MAX_CHARS / 2 ? cut : SECTION_MAX_CHARS;
      if (current.trim()) out.push(current.trim());
      current = "";
      out.push(sentence.slice(0, at).trim());
      sentence = sentence.slice(at);
    }
    const next = current + sentence;
    if (
      current &&
      (documentWordCount(next) > SECTION_TARGET_WORDS || next.length > SECTION_MAX_CHARS)
    ) {
      out.push(current.trim());
      current = sentence;
    } else {
      current = next;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/**
 * Splits a document into sections at paragraph breaks, keeping paragraphs
 * together until a section reaches about SECTION_TARGET_WORDS. Paragraph
 * breaks inside a section are kept as blank lines.
 */
export function splitIntoSections(text: string): string[] {
  const clean = normalizeDocumentText(text);
  if (!clean) return [];
  const pieces: string[] = [];
  for (const paragraph of clean.split(/\n\s*\n/)) {
    const p = paragraph.trim();
    if (!p) continue;
    if (documentWordCount(p) > SECTION_TARGET_WORDS || p.length > SECTION_MAX_CHARS) {
      pieces.push(...splitLongParagraph(p));
    } else {
      pieces.push(p);
    }
  }
  const sections: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const next = current ? `${current}\n\n${piece}` : piece;
    if (current && (documentWordCount(next) > SECTION_TARGET_WORDS || next.length > SECTION_MAX_CHARS)) {
      sections.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) sections.push(current);
  return sections;
}

export type DocumentPart = { index: number; start: number; end: number; words: number; preview: string };

/**
 * Offers a document longer than maxWords as parts that each fit, cut at
 * paragraph breaks where possible. start/end are offsets into the
 * normalised text (normalizeDocumentText), so a client can slice each part.
 */
export function splitIntoParts(text: string, maxWords: number): DocumentPart[] {
  const clean = normalizeDocumentText(text);
  const limit = Math.max(50, Math.floor(maxWords));
  const parts: DocumentPart[] = [];
  // Word boundaries with their offsets.
  const words = [...clean.matchAll(/\S+/g)].map((m) => ({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  let i = 0;
  while (i < words.length) {
    const lastAllowed = Math.min(words.length - 1, i + limit - 1);
    let endWord = lastAllowed;
    if (lastAllowed < words.length - 1) {
      // Prefer the last paragraph break in the second half of the window.
      const minEnd = i + Math.floor(limit / 2);
      for (let w = lastAllowed; w >= minEnd; w--) {
        const gap = clean.slice(words[w].end, words[w + 1].start);
        if (gap.includes("\n\n")) {
          endWord = w;
          break;
        }
      }
    }
    const start = words[i].start;
    const end = words[endWord].end;
    parts.push({
      index: parts.length,
      start,
      end,
      words: endWord - i + 1,
      preview: clean.slice(start, Math.min(end, start + 80)).replace(/\s+/g, " "),
    });
    i = endWord + 1;
  }
  return parts;
}

export function sanitizeDocumentTitle(raw: unknown, fallbackText: string): string {
  const t = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  if (t) return t;
  const firstLine = normalizeDocumentText(fallbackText).split("\n")[0] ?? "";
  const words = firstLine.split(/\s+/).filter(Boolean).slice(0, 6).join(" ");
  return words ? words.slice(0, 60) : "Document";
}

export type DocumentRequest =
  | { ok: true; title: string; text: string; words: number; sections: string[] }
  | { ok: false; error: "missing_text" | "text_too_long" | "too_long"; words?: number; parts?: DocumentPart[] };

/** Validates an upload and splits it into sections, or offers it as parts. */
export function prepareDocument(body: { title?: unknown; text?: unknown }, maxWords: number): DocumentRequest {
  const raw = typeof body.text === "string" ? body.text : "";
  if (raw.length > DOCUMENT_MAX_CHARS * 3) return { ok: false, error: "text_too_long" };
  const text = normalizeDocumentText(raw);
  if (!text) return { ok: false, error: "missing_text" };
  const words = documentWordCount(text);
  if (words > maxWords || text.length > DOCUMENT_MAX_CHARS) {
    return { ok: false, error: "too_long", words, parts: splitIntoParts(text, Math.min(maxWords, Math.floor(DOCUMENT_MAX_CHARS / 17))) };
  }
  return { ok: true, title: sanitizeDocumentTitle(body.title, text), text, words, sections: splitIntoSections(text) };
}

/** Largest PDF or photo that can be read into text (decoded bytes). */
export const EXTRACT_MAX_BYTES = 10 * 1024 * 1024;
const EXTRACT_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export type ExtractUpload =
  | { ok: true; mimeType: string; data: string }
  | { ok: false; error: "missing_file" | "unsupported_file" | "file_too_large" };

/** Validates a base64 PDF or photo sent to be read into text. */
export function checkExtractUpload(body: { mimeType?: unknown; data?: unknown }): ExtractUpload {
  const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
  let data = typeof body.data === "string" ? body.data.trim() : "";
  const comma = data.startsWith("data:") ? data.indexOf(",") : -1;
  if (comma !== -1) data = data.slice(comma + 1);
  data = data.replace(/\s+/g, "");
  if (!EXTRACT_TYPES.has(mimeType === "image/jpg" ? "image/jpeg" : mimeType)) return { ok: false, error: "unsupported_file" };
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { ok: false, error: "missing_file" };
  if (Math.floor((data.length * 3) / 4) > EXTRACT_MAX_BYTES) return { ok: false, error: "file_too_large" };
  return { ok: true, mimeType: mimeType === "image/jpg" ? "image/jpeg" : mimeType, data };
}
