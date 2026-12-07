import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { createTRPCRouter, publicProcedure } from '../../create-context';
import { chatCompletion, aiProxyConfigured, type ChatMessage, type ChatRequest } from '../../../aiProxy';
import { chatCompletionDirect, geminiConfigured, translationModelChain } from '../../../geminiDirect';
import { authFromRequest, logTranslation, FREE_WORD_LIMIT, anonymousWordsUsed, countWords, recordAnonymousWords } from '../../../portal';
import { GUEST_MAX_CHARS, isBlocked, isRateLimited } from '../../../guard';
import { getDB } from '../../../db/client';
import {
  ZOMI_SYSTEM_INSTRUCTION,
  ZOMI_GLOSSARY,
  ZOMI_EXAMPLES,
  promptLanguageName,
  buildSystemInstruction,
  buildUserPrompt,
} from '../../../../constants/zomiPrompt';
import { lookupVerifiedFor, type VerifiedMatch } from '../../../verifiedDictionary';
import {
  coverageFor,
  ensureCorrectionsLoaded,
  findCorrection,
  groundingWithRoots,
  normalizeKey,
  publicCoverage,
  recordSignals,
  renderingsFor,
  rootFor,
  tokenize,
  type AnswerSource,
  type Coverage,
  type Side,
} from '../../../verifiedEngine';

/**
 * Model chain: auto-discovered hourly from the Gemini ListModels endpoint
 * (newest capable models first, so new releases are picked up automatically)
 * with a static fallback. Called directly with the project's GEMINI_API_KEY
 * when configured, with the Rork Toolkit proxy (Vercel AI Gateway) as
 * fallback.
 */

/** One provider attempt: a model id plus a completion function. */
type Attempt = { model: string; run: (req: ChatRequest) => Promise<string> };

async function buildAttempts(): Promise<Attempt[]> {
  const attempts: Attempt[] = [];
  // Fast-first chain capped to a short list (matching /api/translate/stream)
  // so a failing request never churns through every candidate model.
  const modelNames = (await translationModelChain()).slice(0, 3);
  if (geminiConfigured()) {
    for (const m of modelNames) attempts.push({ model: m, run: chatCompletionDirect });
  }
  if (aiProxyConfigured()) {
    for (const m of modelNames.slice(0, 2)) attempts.push({ model: `google/${m}`, run: chatCompletion });
  }
  return attempts;
}

/** Completes via the first provider that succeeds (direct Gemini → proxy). */
async function completeWithFallback(
  model: string,
  messages: ChatMessage[],
  opts: { maxTokens?: number } = {}
): Promise<string> {
  const attempts = await buildAttempts();
  const preferred = attempts.find((a) => a.model === model);
  const ordered = preferred ? [preferred, ...attempts.filter((a) => a !== preferred)] : attempts;
  let lastError: unknown = null;
  for (const attempt of ordered) {
    try {
      return await attempt.run({ model: attempt.model, messages, ...opts });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('No AI provider configured.');
}

const MAX_INPUT_CHARS = 10000;

/** Simple in-memory LRU cache by hash(source|target|text). */
const CACHE_SIZE = 256;
type CacheEntry = { translatedText: string; confidence: number; model: string; alternatives: string[] };
const cache = new Map<string, CacheEntry>();

function cacheKey(text: string, source: string, target: string): string {
  // Lightweight FNV-1a — good enough for a process-local cache key.
  let h = 0x811c9dc5;
  const s = `${source}>${target}::${text}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

function cacheGet(key: string): CacheEntry | undefined {
  const v = cache.get(key);
  if (!v) return undefined;
  // Refresh recency
  cache.delete(key);
  cache.set(key, v);
  return v;
}

function cacheSet(key: string, entry: CacheEntry): void {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, entry);
  if (cache.size > CACHE_SIZE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** Telemetry: which model in the chain answered, and timings. */
function logTelemetry(payload: Record<string, unknown>): void {
  try {
    console.log('[telemetry:translation]', JSON.stringify(payload));
  } catch {
    // best-effort
  }
}

/** Classify a Gemini SDK error so we can surface 429 / retry-after to the client. */
function classifyError(err: unknown): {
  code: 'TOO_MANY_REQUESTS' | 'SERVICE_UNAVAILABLE' | 'INTERNAL_SERVER_ERROR';
  retryAfterMs?: number;
  message: string;
} {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  // Try to extract status code
  let status: number | undefined;
  const statusMatch = raw.match(/\b(4\d{2}|5\d{2})\b/);
  if (statusMatch) status = Number(statusMatch[1]);
  // RetryAfter (in seconds) if present
  let retryAfterMs: number | undefined;
  const retryMatch = raw.match(/retry[-_ ]?after[^\d]*(\d+)/i);
  if (retryMatch) retryAfterMs = Number(retryMatch[1]) * 1000;

  if (status === 429 || lower.includes('quota') || lower.includes('rate limit')) {
    return {
      code: 'TOO_MANY_REQUESTS',
      retryAfterMs: retryAfterMs ?? 30_000,
      message: 'Translation quota exceeded. Please retry shortly.',
    };
  }
  if (status && status >= 500) {
    return { code: 'SERVICE_UNAVAILABLE', message: 'Translation service is temporarily unavailable.' };
  }
  return { code: 'INTERNAL_SERVER_ERROR', message: raw || 'Unknown translation error.' };
}

/** Maps a prompt language name back to its code ("Zomi (ISO 639-3: ctd)" → "zomi"). */
function codeFor(langName: string): string {
  if (langName === 'Auto') return 'auto';
  if (langName.startsWith('Zomi')) return 'zomi';
  return langName.toLowerCase().replace(/\s+/g, '_');
}

function buildMessages(
  text: string,
  sourceLang: string,
  targetLang: string,
  extraGlossary?: Record<string, string>,
  grounding?: VerifiedMatch[]
): ChatMessage[] {
  // Pair-aware: the Zomi specialist instruction + glossary are used only when
  // Zomi is part of the pair; the source language is always stated explicitly
  // so the model never has to guess (critical for low-resource languages).
  // Verified dictionary terms (words and roots) go in as required terms.
  const sourceCode = codeFor(sourceLang);
  const targetCode = codeFor(targetLang);
  return [
    { role: 'system', content: buildSystemInstruction(sourceCode, targetCode) },
    { role: 'user', content: buildUserPrompt(text, sourceCode, targetCode, extraGlossary, grounding) },
  ];
}

/** Parse the model's JSON response, recovering plain text if the schema is ignored. */
function parseTranslation(raw: string): { translation: string; confidence: number; alternatives: string[] } {
  const trimmed = raw.trim().replace(/```[a-z]*\s*/gi, '').replace(/```/g, '').trim();
  try {
    const parsed = JSON.parse(trimmed) as { translation?: string; confidence?: unknown; alternatives?: unknown };
    const primary = (parsed.translation ?? '').trim();
    const alternatives = Array.isArray(parsed.alternatives)
      ? parsed.alternatives
          .map((a) => (typeof a === 'string' ? a.trim() : ''))
          .filter((a) => a.length > 0 && a !== primary)
          .slice(0, 2)
      : [];
    return {
      translation: primary,
      confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence ?? 90)))),
      alternatives: [...new Set(alternatives)],
    };
  } catch {
    return { translation: trimmed, confidence: 90, alternatives: [] };
  }
}

/**
 * Second-pass accuracy pass (LLM-as-reviewer): when the first pass reports low
 * confidence, the model re-examines its own draft against the source and
 * returns a corrected translation. Failures keep the first-pass draft.
 */
const REFINE_CONFIDENCE_THRESHOLD = 85;
const REFINE_MIN_CHARS = 80;

async function refineTranslation(
  model: string,
  text: string,
  sourceLang: string,
  targetLang: string,
  draft: string
): Promise<{ translation: string; confidence: number; alternatives: string[] } | null> {
  const involvesZomi =
    sourceLang === 'Zomi (ISO 639-3: ctd)' || targetLang === 'Zomi (ISO 639-3: ctd)';
  const reviewerLine = involvesZomi
    ? `You are an expert Zomi (ISO 639-3: ctd) translation reviewer.`
    : `You are an expert ${sourceLang} to ${targetLang} translation reviewer.`;
  const dialectLine = involvesZomi
    ? ' Pay special attention to idioms, politeness particles, register, and dialect purity (standard Zomi only).'
    : ' Pay special attention to idioms, tone, and register.';
  const messages: ChatMessage[] = [
    ...(involvesZomi ? [{ role: 'system' as const, content: ZOMI_SYSTEM_INSTRUCTION }] : []),
    {
      role: 'user',
      content: `${reviewerLine}
A draft translation from ${sourceLang} into ${targetLang} is provided below. Compare it against the source and correct ANY error in meaning, grammar, or natural phrasing.${dialectLine}
If the draft is already correct, return it unchanged.
Return JSON {"translation": string, "confidence": number 0-100}.

SOURCE_TEXT:
"${text}"

DRAFT_TRANSLATION:
"${draft}"`,
    },
  ];
  const raw = await completeWithFallback(model, messages, { maxTokens: 8192 });
  const parsed = parseTranslation(raw);
  return parsed.translation ? parsed : null;
}

/** Run translation with structured output, model/provider fallback, and a refinement pass. */
export async function runTranslation(
  text: string,
  sourceLanguage: string | undefined,
  targetLanguage: string,
  extraGlossary?: Record<string, string>
): Promise<
  CacheEntry & { cached: boolean; refined: boolean; source: AnswerSource; coverage: Coverage | null }
> {
  const targetLang = promptLanguageName(targetLanguage);
  const sourceLang = sourceLanguage?.trim() ? promptLanguageName(sourceLanguage) : 'Auto';
  const sourceCode = codeFor(sourceLang);
  const targetCode = codeFor(targetLang);

  // Verified-first order, identical to /api/translate/stream:
  // admin correction → exact verified → word root → memory → grounded AI.
  const zomiPair =
    (targetCode === 'zomi' && (sourceCode === 'english' || sourceCode === 'auto')) ||
    (targetCode === 'english' && (sourceCode === 'zomi' || sourceCode === 'auto'));
  const sourceSide: Side | null = !zomiPair
    ? null
    : sourceCode === 'zomi' || (sourceCode === 'auto' && targetCode === 'english')
      ? 'zomi'
      : 'english';

  await ensureCorrectionsLoaded();
  const correction = findCorrection(text, sourceCode, targetCode);
  if (correction) {
    recordSignals('correction', null, null);
    return {
      translatedText: correction.translation,
      confidence: 100,
      model: 'admin-correction',
      alternatives: [],
      cached: false,
      refined: false,
      source: 'correction',
      coverage: null,
    };
  }

  if (sourceSide) {
    const verified = lookupVerifiedFor(text, sourceCode);
    const tokens = tokenize(text);
    const exact = verified && verified.side === sourceSide ? verified.matches : null;
    const root =
      !exact && tokens.length === 1 && normalizeKey(text) === tokens[0] ? rootFor(tokens[0], sourceSide) : null;
    const matches = exact ?? root?.matches ?? null;
    if (matches && matches.length > 0) {
      const renderings = renderingsFor(matches, sourceSide);
      const answer = renderings[0] ?? (sourceSide === 'english' ? matches[0].zomi : matches[0].english);
      const words = tokens.length || 1;
      const full: Coverage = { total: words, verified: words, words: [], missing: [] };
      recordSignals('verified', full, sourceSide);
      return {
        translatedText: answer,
        confidence: 100,
        model: 'verified-dictionary',
        alternatives: renderings.slice(1, 3),
        cached: false,
        refined: false,
        source: 'verified',
        coverage: full,
      };
    }
  }

  const coverage = sourceSide ? coverageFor(text, sourceSide) : null;

  const key = cacheKey(text, sourceLang === 'Auto' ? '' : sourceLang, targetLang);
  const cached = cacheGet(key);
  if (cached) {
    logTelemetry({ event: 'cache_hit', model: cached.model, key });
    recordSignals('memory', coverage, null);
    return { ...cached, cached: true, refined: false, source: 'memory', coverage: publicCoverage(coverage) };
  }

  const attempts = await buildAttempts();
  if (attempts.length === 0) {
    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'No AI provider configured.' });
  }

  const grounding = sourceSide ? groundingWithRoots(text, sourceSide) : undefined;
  const messages = buildMessages(text, sourceLang, targetLang, extraGlossary, grounding);

  let lastError: unknown = null;
  const startedAt = Date.now();

  for (const { model, run } of attempts) {
    const modelStart = Date.now();
    try {
      const raw = await run({ model, maxTokens: 8192, messages });
      const parsed = parseTranslation(raw);
      if (!parsed.translation) throw new Error('Empty translation from model');

      let translatedText = parsed.translation;
      let confidence = parsed.confidence;
      let alternatives = parsed.alternatives;
      let refined = false;

      // Second-pass expert review for low-confidence longer texts.
      if (confidence < REFINE_CONFIDENCE_THRESHOLD && text.length >= REFINE_MIN_CHARS) {
        try {
          const refineStart = Date.now();
          const reviewed = await refineTranslation(model, text, sourceLang, targetLang, translatedText);
          if (reviewed) {
            translatedText = reviewed.translation;
            confidence = Math.max(confidence, reviewed.confidence);
            refined = true;
          }
          logTelemetry({
            event: 'refined',
            model,
            latencyMs: Date.now() - refineStart,
            confidence,
          });
        } catch (refineError) {
          logTelemetry({
            event: 'refine_failed',
            model,
            message: refineError instanceof Error ? refineError.message : String(refineError),
          });
        }
      }

      const entry: CacheEntry = { translatedText, confidence, model, alternatives };
      cacheSet(key, entry);

      logTelemetry({
        event: 'success',
        model,
        refined,
        latencyMs: Date.now() - modelStart,
        totalMs: Date.now() - startedAt,
        confidence,
        chars: text.length,
      });

      recordSignals('ai', coverage, sourceSide);
      return { ...entry, cached: false, refined, source: 'ai', coverage: publicCoverage(coverage) };
    } catch (error) {
      lastError = error;
      const classified = classifyError(error);
      logTelemetry({
        event: 'model_failed',
        model,
        latencyMs: Date.now() - modelStart,
        code: classified.code,
        message: classified.message,
      });
      // On rate-limit, fail fast — falling through models burns more quota.
      if (classified.code === 'TOO_MANY_REQUESTS') {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: classified.message,
          cause: { retryAfterMs: classified.retryAfterMs },
        });
      }
    }
  }

  const classified = classifyError(lastError);
  throw new TRPCError({
    code: classified.code === 'TOO_MANY_REQUESTS' ? 'TOO_MANY_REQUESTS' : 'SERVICE_UNAVAILABLE',
    message: classified.message,
  });
}

export default createTRPCRouter({
  translate: publicProcedure
    .input(
      z.object({
        text: z.string().min(1).max(MAX_INPUT_CHARS),
        sourceLanguage: z.string().optional(),
        targetLanguage: z.string(),
        extraGlossary: z.record(z.string(), z.string()).optional(),
        anonymousId: z.string().max(128).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Free tier: guests get FREE_WORD_LIMIT AI words per device per day;
      // signed-in users are unlimited. Same rules as /translate/stream.
      const auth = await authFromRequest(ctx.req?.headers?.get('authorization') ?? undefined);
      const networkId = (ctx.req?.headers?.get('x-forwarded-for') ?? '').split(',')[0].trim();
      const anonymousId =
        (input.anonymousId ?? '').trim() ||
        (ctx.req?.headers?.get('x-anonymous-id') ?? '').trim() ||
        networkId ||
        'anonymous';
      let wordsUsed = 0;
      if (!auth) {
        if (isBlocked([anonymousId, networkId])) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'blocked' });
        }
        if (isRateLimited([`d:${anonymousId}`, networkId ? `n:${networkId}` : ''])) {
          throw new TRPCError({ code: 'TOO_MANY_REQUESTS', message: 'rate_limited' });
        }
        if (input.text.length > GUEST_MAX_CHARS) {
          throw new TRPCError({ code: 'PAYLOAD_TOO_LARGE', message: `text_too_long:${GUEST_MAX_CHARS}` });
        }
        try {
          const db = await getDB();
          wordsUsed = await anonymousWordsUsed(db, anonymousId);
        } catch {
          wordsUsed = 0;
        }
        if (wordsUsed >= FREE_WORD_LIMIT) {
          throw new TRPCError({
            code: 'UNAUTHORIZED',
            message: "word_limit_reached: You've used today's free words. Sign in for unlimited translation, or come back tomorrow.",
          });
        }
      }
      const { text, sourceLanguage, targetLanguage, extraGlossary } = input;
      const result = await runTranslation(text.trim(), sourceLanguage, targetLanguage, extraGlossary);
      // Usage accounting: per-user log for members, free-tier words for guests.
      let usage = auth
        ? { authed: true, wordsUsed: 0, wordLimit: 0 }
        : { authed: false, wordsUsed, wordLimit: FREE_WORD_LIMIT };
      try {
        const db = await getDB();
        if (auth) {
          await logTranslation(db, auth, {
            sourceText: text,
            translatedText: result.translatedText,
            targetLanguage,
            model: result.model,
            confidence: result.confidence,
          });
        } else if (anonymousId && (result.source === 'ai' || result.source === 'memory')) {
          // Verified dictionary answers and admin corrections are free for guests.
          wordsUsed = await recordAnonymousWords(db, anonymousId, countWords(text));
          usage = { authed: false, wordsUsed, wordLimit: FREE_WORD_LIMIT };
        }
      } catch {
        // ignore logging failures
      }
      return {
        translatedText: result.translatedText,
        confidence: result.confidence,
        alternatives: result.alternatives,
        detectedSource: sourceLanguage?.trim() || 'Auto',
        model: result.model,
        cached: result.cached,
        refined: result.refined,
        source: result.source,
        coverage: result.coverage,
        usage,
      };
    }),
});
