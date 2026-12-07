import { Platform } from 'react-native';

/**
 * Client for document translation (signed-in users): the weekly allowance,
 * the library, reading a PDF or photo into text, creating a document and
 * translating it section by section. Every call needs the access token.
 */

export type DocLanguage = 'zomi' | 'english';
export type DocumentStatus = 'translating' | 'done' | 'failed';
export type SectionKind = 'correction' | 'verified' | 'memory' | 'ai';

export interface DocumentAllowance {
  limit: number;
  used: number;
  remaining: number;
  maxWords: number;
  resetAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  source: DocLanguage;
  target: DocLanguage;
  wordCount: number;
  sectionCount: number;
  sectionsDone: number;
  status: DocumentStatus;
  wordsTotal: number;
  wordsVerified: number;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentSection {
  text: string;
  translation?: string | null;
  kind?: SectionKind;
  wordsTotal?: number;
  wordsVerified?: number;
}

export interface StoredDocument extends DocumentSummary {
  sections: DocumentSection[];
}

export interface DocumentPart {
  index: number;
  start: number;
  end: number;
  words: number;
  preview: string;
}

/** A failed call, with the server's code so screens can react to it. */
export class DocumentError extends Error {
  code: string;
  status: number;
  body: Record<string, unknown>;
  constructor(code: string, message: string, status: number, body: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.body = body;
  }
}

const MESSAGES: Record<string, string> = {
  unauthorized: 'Sign in to translate documents.',
  limit_reached: 'You have used this week\'s documents.',
  rate_limited: 'Please wait a moment and try again.',
  busy: 'The translator is busy. Trying again shortly.',
  section_failed: 'This part couldn\'t be translated right now. Try again.',
  missing_text: 'Add some text first.',
  too_long: 'This document is longer than the word limit.',
  text_too_long: 'This document is too long.',
  invalid_text: 'This text repeats the same letters over and over.',
  same_language: 'Pick two different languages.',
  unsupported_file: 'This kind of file can\'t be read. Use a PDF, Word, text file or photo.',
  file_too_large: 'This file is too large. Use a file under 10 MB.',
  missing_file: 'The file could not be opened.',
  no_text: 'No text was found in this file.',
  read_failed: 'The file couldn\'t be read right now. Try again.',
  not_found: 'This document was not found.',
};

const getBaseUrl = (): string => {
  const url = process.env.EXPO_PUBLIC_RORK_FUNCTIONS_URL || process.env.EXPO_PUBLIC_RORK_API_BASE_URL;
  if (url && url.length > 0) return url.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    return window.location.origin;
  }
  return 'https://zomilanguage-backend.rork.app';
};

async function call<T = Record<string, unknown>>(path: string, token: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getBaseUrl()}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
    });
  } catch {
    throw new DocumentError('offline', 'No internet connection. Try again when you are online.', 0, {});
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(body.error ?? `http_${res.status}`);
    const message = MESSAGES[code] ?? (typeof body.message === 'string' ? body.message : 'Something went wrong. Try again.');
    throw new DocumentError(code, message, res.status, body);
  }
  return body as T;
}

export async function fetchDocuments(token: string): Promise<{ documents: DocumentSummary[]; allowance: DocumentAllowance | null }> {
  const body = await call<{ documents?: DocumentSummary[]; allowance?: DocumentAllowance }>('/documents', token);
  return { documents: Array.isArray(body.documents) ? body.documents : [], allowance: body.allowance ?? null };
}

export async function fetchDocument(token: string, id: string): Promise<StoredDocument> {
  const body = await call<{ document: StoredDocument }>(`/documents/${encodeURIComponent(id)}`, token);
  return { ...body.document, sections: Array.isArray(body.document.sections) ? body.document.sections : [] };
}

/** Reads a PDF or photo (base64, no data: prefix needed) into text. */
export async function readFileToText(token: string, mimeType: string, data: string): Promise<string> {
  const body = await call<{ text: string }>('/documents/extract', token, {
    method: 'POST',
    body: JSON.stringify({ mimeType, data }),
  });
  return body.text ?? '';
}

export interface CreatedDocument {
  id: string;
  title: string;
  words: number;
  sectionCount: number;
  allowance: DocumentAllowance;
}

export async function createDocument(
  token: string,
  input: { title: string; text: string; sourceLanguage: DocLanguage; targetLanguage: DocLanguage }
): Promise<CreatedDocument> {
  return call<CreatedDocument>('/documents', token, { method: 'POST', body: JSON.stringify(input) });
}

export interface SectionResult {
  index: number | null;
  translation?: string;
  kind?: SectionKind;
  status?: DocumentStatus;
  sectionsDone?: number;
  sectionCount?: number;
  wordsTotal?: number;
  wordsVerified?: number;
}

/** Translates the next section not yet done (or the given one). */
export async function translateNextSection(token: string, id: string, index?: number): Promise<SectionResult> {
  return call<SectionResult>(`/documents/${encodeURIComponent(id)}/translate`, token, {
    method: 'POST',
    body: JSON.stringify(typeof index === 'number' ? { index } : {}),
  });
}

export async function renameDocument(token: string, id: string, title: string): Promise<void> {
  await call(`/documents/${encodeURIComponent(id)}`, token, { method: 'PATCH', body: JSON.stringify({ title }) });
}

export async function deleteDocument(token: string, id: string): Promise<void> {
  await call(`/documents/${encodeURIComponent(id)}`, token, { method: 'DELETE' });
}

/** Same word count as the server, so the preview matches what is charged. */
export function countDocumentWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** The same cleanup the server does, so part offsets line up. */
export function normalizeDocumentText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** "Resets Monday" style label for the allowance. */
export function resetLabel(resetAt: string | undefined, locale = 'en'): string {
  if (!resetAt) return '';
  const d = new Date(resetAt);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString(locale === 'zomi' ? 'en' : locale, { weekday: 'long', month: 'short', day: 'numeric' });
  } catch {
    return d.toDateString();
  }
}
