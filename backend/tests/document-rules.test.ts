// Document upload rules: sections, the word limit and the split into parts.
import { expect, test } from "bun:test";

import {
  SECTION_MAX_CHARS,
  SECTION_TARGET_WORDS,
  documentWordCount,
  normalizeDocumentText,
  prepareDocument,
  splitIntoParts,
  splitIntoSections,
} from "../../expo/backend/documentRules";

const para = (n: number, word = "word") => Array.from({ length: n }, (_, i) => `${word}${i}`).join(" ") + ".";

test("short paragraphs are kept together in one section", () => {
  const sections = splitIntoSections("Dear teacher,\n\nMy son is sick today.\n\nThank you.");
  expect(sections).toEqual(["Dear teacher,\n\nMy son is sick today.\n\nThank you."]);
});

test("sections stay near the target size and keep every word in order", () => {
  const text = Array.from({ length: 30 }, (_, i) => para(60, `p${i}w`)).join("\n\n");
  const sections = splitIntoSections(text);
  expect(sections.length).toBeGreaterThan(5);
  for (const s of sections) {
    expect(documentWordCount(s)).toBeLessThanOrEqual(SECTION_TARGET_WORDS);
    expect(s.length).toBeLessThanOrEqual(SECTION_MAX_CHARS);
  }
  expect(sections.join(" ").split(/\s+/)).toEqual(normalizeDocumentText(text).split(/\s+/));
});

test("one giant paragraph is cut into sentence groups, and a run-on into pieces", () => {
  const sentences = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} is here and it is fine.`).join(" ");
  const sections = splitIntoSections(sentences);
  expect(sections.length).toBeGreaterThan(1);
  expect(sections.every((s) => s.endsWith("."))).toBe(true);
  const runOn = "a".repeat(3000) + " " + "b ".repeat(2000);
  for (const s of splitIntoSections(runOn)) expect(s.length).toBeLessThanOrEqual(SECTION_MAX_CHARS);
});

test("a document within the limit is accepted with a title from its first line", () => {
  const res = prepareDocument({ text: "Health clinic notice\n\nPlease bring your card." }, 7000);
  expect(res.ok).toBe(true);
  if (res.ok) {
    expect(res.title).toBe("Health clinic notice");
    expect(res.words).toBe(7);
    expect(res.sections.length).toBe(1);
  }
  const named = prepareDocument({ title: "  My   letter ", text: "Hi" }, 7000);
  expect(named.ok && named.title).toBe("My letter");
});

test("empty text is refused", () => {
  expect(prepareDocument({ text: "  \n\n " }, 7000)).toEqual({ ok: false, error: "missing_text" });
  expect(prepareDocument({}, 7000)).toEqual({ ok: false, error: "missing_text" });
});

test("a document over the limit is offered as parts that each fit and cover it all", () => {
  const text = Array.from({ length: 50 }, (_, i) => para(200, `x${i}y`)).join("\n\n"); // 10,000 words
  const res = prepareDocument({ text }, 7000);
  expect(res.ok).toBe(false);
  if (res.ok) return;
  expect(res.error).toBe("too_long");
  expect(res.words).toBe(10000);
  const parts = res.parts ?? [];
  expect(parts.length).toBe(2);
  expect(parts.every((p) => p.words <= 7000)).toBe(true);
  expect(parts.reduce((n, p) => n + p.words, 0)).toBe(10000);
  // The cut lands on a paragraph break.
  const clean = normalizeDocumentText(text);
  expect(clean.slice(parts[0].end, parts[1].start)).toBe("\n\n");
});

test("parts without paragraph breaks are cut at the word limit", () => {
  const parts = splitIntoParts(para(250), 100);
  expect(parts.map((p) => p.words)).toEqual([100, 100, 50]);
});

test("only PDFs and photos of a sensible size can be read into text", async () => {
  const { checkExtractUpload, EXTRACT_MAX_BYTES } = await import("../../expo/backend/documentRules");
  const small = "QUJD"; // "ABC"
  expect(checkExtractUpload({ mimeType: "application/pdf", data: small })).toEqual({ ok: true, mimeType: "application/pdf", data: small });
  expect(checkExtractUpload({ mimeType: "image/JPEG", data: small })).toMatchObject({ ok: true, mimeType: "image/jpeg" });
  expect(checkExtractUpload({ mimeType: "image/svg+xml", data: small })).toEqual({ ok: false, error: "unsupported_file" });
  expect(checkExtractUpload({ mimeType: "application/pdf", data: "" })).toEqual({ ok: false, error: "missing_file" });
  expect(checkExtractUpload({ mimeType: "application/pdf", data: "not base64!" })).toEqual({ ok: false, error: "missing_file" });
  const big = "A".repeat(Math.ceil((EXTRACT_MAX_BYTES * 4) / 3) + 8);
  expect(checkExtractUpload({ mimeType: "application/pdf", data: big })).toEqual({ ok: false, error: "file_too_large" });
  // A data URL prefix is accepted and removed.
  expect(checkExtractUpload({ mimeType: "image/png", data: `data:image/png;base64,${small}` })).toMatchObject({ ok: true, data: small });
});
