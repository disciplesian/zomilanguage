import { Hono } from "hono";
import type { Context } from "hono";
import { trpcServer } from "@hono/trpc-server";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { appRouter } from "./trpc/app-router";
import { createContext } from "./trpc/create-context";
import { getDB, type ZomiDB } from "./db/client";
import {
  streamChatCompletion,
  chatCompletion,
  aiProxyConfigured,
  type ChatRequest,
} from "./aiProxy";
import {
  streamChatCompletionDirect,
  chatCompletionDirect,
  geminiConfigured,
  translationModelChain,
  accurateTranslationModel,
  recordFirstTokenLatency,
  recordModelFailure,
  readFileText,
  transcribeAudio,
} from "./geminiDirect";
import { checkAudioUpload, checkPhotoUpload, mediaRateLimit, splitPhotoLines } from "./mediaRules";
import { lookupVerifiedFor } from "./verifiedDictionary";
import {
  buildFixPrompt,
  coverageFor,
  ensureCorrectionsLoaded,
  findConflicts,
  findCorrection,
  groundingWithRoots,
  invalidateCorrections,
  normalizeKey,
  publicCoverage,
  recordSignals,
  renderingsFor,
  rootFor,
  tokenize,
  type AnswerSource,
  type Coverage,
  type Side,
} from "./verifiedEngine";
import { buildZomiRewritePrompt, checkZomiOutput, looksTruncated } from "./zomiGuard";
import { parseSyncPush } from "./syncRules";
import { checkExtractUpload, prepareDocument } from "./documentRules";
import { mergeLearnProgress, sanitizeLearnProgress } from "./learnRules";
import { mergeCollections, sanitizeCollections } from "./collectionsRules";
import { runTranslation } from "./trpc/routes/translation/route";
import {
  GUEST_MAX_CHARS,
  MEMBER_MAX_CHARS,
  acquireTranslationSlot,
  junkKind,
  looksLikeInjection,
  addBlock,
  guardSnapshot,
  isBlocked,
  isRateLimited,
  listBlocks,
  loadBlockList,
  recallTranslation,
  recordGuestModelCall,
  rememberTranslation,
  removeBlock,
  safetyBrakeEngaged,
  type BlockEntry,
} from "./guard";
import { usageSnapshot } from "./usage";
import { registerModerationRoutes } from "./moderation";
import { flushProblemsNow, parseProblem, recordProblem } from "./problems";
import {
  FREE_WORD_LIMIT,
  anonymousWordsUsed,
  authFromRequest,
  countWords,
  deletePortalUser,
  ensurePortalUser,
  portalProfileFor,
  logTranslation,
  recordAnonymousWords,
  capabilitiesFor,
  roleCan,
  signedInRecently,
  SUPER_ADMIN_EMAIL,
  type AuthInfo,
  type Capability,
  type PortalUserRecord,
} from "./portal";
import {
  buildSystemInstruction,
  buildUserPrompt,
  promptLanguageName,
  buildEntryExamplesPrompt,
  ENTRY_EXAMPLES_SYSTEM_INSTRUCTION,
} from "../constants/zomiPrompt";

const app = new Hono();

/**
 * Browser access is limited to the project's own websites (and local
 * development). Native apps send no Origin header and are unaffected.
 * Extra origins can be added with the ALLOWED_ORIGINS env (comma-separated).
 */
function allowedOrigin(origin: string): string | null {
  if (!origin) return null;
  let host = "";
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return null;
  }
  const extra = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s: string) => s.trim().toLowerCase())
    .filter(Boolean);
  if (extra.includes(origin.toLowerCase())) return origin;
  const ok =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "zomitranslator.com" ||
    host.endsWith(".zomitranslator.com") ||
    host === "zomi.me" ||
    host.endsWith(".zomi.me") ||
    /(^|\.)rork\.[a-z]+$/.test(host) ||
    host.includes("rork");
  return ok ? origin : null;
}

app.use("*", cors({
  origin: (origin) => allowedOrigin(origin) ?? "",
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Platform', 'X-Requested-With', 'Accept', 'X-Anonymous-Id'],
  exposeHeaders: ['Content-Length', 'X-Request-Id'],
  maxAge: 86400,
  credentials: true,
}));

app.options('*', (c) => {
  return new Response(null, { status: 204 });
});

// NOTE: the platform mounts this Hono app at /api, so routes are defined
// WITHOUT the /api prefix — e.g. "/translate/stream" serves /api/translate/stream.
app.use(
  "/trpc/*",
  trpcServer({
    endpoint: "/api/trpc",
    router: appRouter,
    createContext,
  })
);

app.onError((err, c) => {
  console.error('Global error:', err);
  return c.json({
    error: {
      message: err.message || 'Internal Server Error',
      code: 'INTERNAL_SERVER_ERROR',
    },
  }, 500);
});

app.get("/", (c) => {
  return c.json({ status: "ok", message: "API is running" });
});

app.get("/health", (c) => {
  return c.json({ status: "ok", timestamp: new Date().toISOString() });
});

/**
 * Streaming translation endpoint (Server-Sent Events).
 * Delivers model output token-by-token so long translations feel instant.
 * Models are called directly with the project's GEMINI_API_KEY when present,
 * with the Rork Toolkit proxy (Vercel AI Gateway) as fallback.
 */
/** Strips markdown code fences a model may wrap around JSON output. */
function stripFences(s: string): string {
  return s.replace(/```[a-z]*\s*/gi, "").replace(/```/g, "");
}

/** Unescapes JSON string escapes (\n, \", \\uXXXX) in extracted text. */
function unescapeJsonText(s: string): string {
  try {
    return JSON.parse(`"${s}"`) as string;
  } catch {
    return s;
  }
}

/**
 * Extracts the human-readable translation from raw model output that may be
 * JSON ("translation": "...") possibly wrapped in code fences — or plain text.
 * Only returns text once the translation value is fully quoted, so partial
 * JSON braces/quotes are never streamed to the user as words.
 */
function extractDisplayText(raw: string): string | null {
  const s = stripFences(raw).trim();
  const complete = s.match(/"translation"\s*:\s*"((?:[^"\\]|\\.)*)"/s);
  if (complete) return unescapeJsonText(complete[1]);
  // If we can see the key but not the closing quote, the value is incomplete.
  if (/"translation"\s*:\s*"?$/s.test(s) || /"translation"\s*:\s*"(?:[^"\\]|\\.)*$/s.test(s)) {
    return null;
  }
  // JSON is still arriving (e.g. `{"` or `{\"translati` — hold until the value
  // is complete so braces and key names never leak into the displayed words.
  if (s.startsWith("{")) return null;
  // Not JSON output — plain text, minus any trailing incomplete JSON tail.
  const cut = s.search(/\s*[,}]?\s*"(confidence|alternatives|model)"\s*:/);
  const trimmed = (cut === -1 ? s : s.slice(0, cut)).trim();
  return trimmed || null;
}

/**
 * Strips a matching pair of quotes the model may wrap around the whole
 * translation (e.g. `"Zingsang hoih"` instead of `Zingsang hoih`). Only a
 * full matching pair at both ends is removed, so legitimate inner or
 * asymmetric quotes are preserved.
 */
function stripWrapQuotes(s: string): string {
  const t = s.trim();
  if (t.length >= 2) {
    const first = t[0];
    const last = t[t.length - 1];
    if (
      first === last &&
      (first === '"' || first === "\u201c" || first === "\u2018" || first === "'")
    ) {
      return t.slice(1, -1).trim();
    }
  }
  return t;
}

/**
 * Incremental variant of extractDisplayText for live streaming: starts
 * returning the JSON "translation" value BEFORE its closing quote arrives,
 * trimming any trailing partial escape sequence (lone backslash, partial
 * \uXXXX) so an incomplete escape is never rendered. This is what makes text
 * appear word-by-word while the model is still generating — Google Translate
 * style perceived latency. Plain-text model output streams the same way.
 * Returns null only while nothing displayable exists yet ("" is meaningful:
 * the value has started but is still empty).
 */
function incrementalDisplayText(raw: string): string | null {
  const s = stripFences(raw);
  const started = s.match(/"translation"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (started) {
    let val = started[1];
    // Drop a trailing lone backslash (escape sequence still arriving).
    const trailingBackslashes = val.length - val.replace(/\\+$/, "").length;
    if (trailingBackslashes % 2 === 1) val = val.slice(0, -1);
    // Drop a partial \uXXXX escape (one to three hex digits so far).
    const partialUnicode = val.match(/\\u[0-9a-fA-F]{0,3}$/);
    if (partialUnicode) val = val.slice(0, val.length - partialUnicode[0].length);
    if (!val) return "";
    const display = unescapeJsonText(val);
    // Models sometimes wrap the whole translation in quotes; drop the leading
    // one immediately so it never flashes on screen mid-stream.
    return display.startsWith('"') || display.startsWith("\u201c")
      ? display.slice(1)
      : display;
  }
  // JSON arriving but the translation value hasn't opened yet.
  if (s.startsWith("{")) return null;
  // Plain-text output — stream it as it arrives, minus any JSON tail.
  const cut = s.search(/\s*[,}]?\s*"(confidence|alternatives|model)"\s*:/);
  const trimmed = (cut === -1 ? s : s.slice(0, cut)).trim();
  return trimmed || null;
}

/** Extracts a confidence value from JSON model output, if present. */
function extractConfidence(raw: string): number | null {
  const m = stripFences(raw).match(/"confidence"\s*:\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  return Math.max(0, Math.min(100, Math.round(Number(m[1]))));
}

/**
 * Extracts alternative renderings from JSON model output. Kept to at most 2
 * unique, non-empty strings that differ from the primary translation.
 */
function extractAlternatives(raw: string, primary: string): string[] {
  const s = stripFences(raw);
  const m = s.match(/"alternatives"\s*:\s*\[([^\]]*)\]/);
  if (!m) return [];
  const out: string[] = [];
  const itemRe = /"((?:[^"\\]|\\.)*)"/g;
  let item: RegExpExecArray | null;
  while ((item = itemRe.exec(m[1])) !== null && out.length < 2) {
    const val = unescapeJsonText(item[1]).trim();
    if (val && val !== primary && !out.includes(val)) out.push(val);
  }
  return out;
}

app.post("/translate/stream", async (c) => {
  let body: {
    text?: string;
    sourceLanguage?: string;
    targetLanguage?: string;
    extraGlossary?: Record<string, string>;
    anonymousId?: string;
    /** Where the text is used ("church", "doctor"…); sanitized in the prompt builder. */
    context?: string;
  } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  // Free tier: dictionary words are unlimited for everyone; guests get
  // FREE_WORD_LIMIT AI-translated words per device per day. Signed-in users
  // translate without limits.
  const auth = await authFromRequest(c.req.header("authorization"));
  const networkId =
    (c.req.header("cf-connecting-ip") ?? "").trim() ||
    (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() ||
    (c.req.header("x-real-ip") ?? "").trim();
  const anonymousId =
    (body.anonymousId ?? "").trim().slice(0, 128) ||
    (c.req.header("x-anonymous-id") ?? "").trim().slice(0, 128) ||
    networkId ||
    "anonymous";

  // Abuse protection — in-memory; only a cold instance's first request waits
  // (≤400ms) for the shared block list, refreshes happen in the background.
  await ensureBlockListLoaded();
  if (!auth && isBlocked([anonymousId, networkId])) {
    return c.json({ error: "blocked", message: "This device can't use translation right now." }, 403);
  }
  const rateKeys = auth ? [`u:${auth.userId}`] : [`d:${anonymousId}`, networkId ? `n:${networkId}` : ""];
  if (isRateLimited(rateKeys, auth ? 60 : undefined)) {
    return c.json({ error: "rate_limited", message: "Too many translations at once. Please wait a moment." }, 429);
  }

  const text = (body.text ?? "").trim();
  const maxChars = auth ? MEMBER_MAX_CHARS : GUEST_MAX_CHARS;
  if (text.length > maxChars) {
    return c.json({ error: "text_too_long", maxChars, signedIn: Boolean(auth) }, 413);
  }
  const target = sanitizeLanguageCode(body.targetLanguage);
  // Clients state the source language explicitly; stale clients fall back to
  // auto-detection so they keep working.
  const source =
    typeof body.sourceLanguage === "string" && body.sourceLanguage.trim()
      ? sanitizeLanguageCode(body.sourceLanguage)
      : "auto";
  const extraGlossary =
    body.extraGlossary && typeof body.extraGlossary === 'object' ? body.extraGlossary : {};
  if (!text) return c.json({ error: "missing_text" }, 400);

  // Junk guard: input that would only burn AI calls never reaches a model.
  const junk = junkKind(text);
  if (junk === "repetitive") {
    return c.json(
      { error: "invalid_text", message: "This text repeats the same letters over and over. Please enter a real word or sentence." },
      422
    );
  }
  if (junk === "no_letters") {
    // Numbers, punctuation and emoji read the same in Zomi and English.
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({ event: "start", data: JSON.stringify({ model: "passthrough" }) });
      await stream.writeSSE({ event: "delta", data: JSON.stringify({ text }) });
      await stream.writeSSE({ event: "confidence", data: JSON.stringify({ confidence: 100 }) });
      await stream.writeSSE({
        event: "done",
        data: JSON.stringify({ text, model: "passthrough", confidence: 100, alternatives: [] }),
      });
    });
  }

  // Verified-first order (same on every surface):
  //  1. admin corrections, 2. exact verified words/phrases, 3. word roots,
  //  4. AI grounded with every verified term, 5. post-AI check.
  const zomiPair =
    (target === "zomi" && (source === "english" || source === "auto")) ||
    (target === "english" && (source === "zomi" || source === "auto"));
  const sourceSide: Side | null = !zomiPair ? null : source === "zomi" || (source === "auto" && target === "english") ? "zomi" : "english";
  await ensureCorrectionsLoaded();
  const correction = findCorrection(text, source, target);
  const verified = correction ? null : lookupVerifiedFor(text, source);
  const verifiedFastPath =
    verified !== null &&
    ((verified.side === "english" && target === "zomi") ||
      (verified.side === "zomi" && target === "english"));
  // A single word that is not a headword may still be built from one.
  const singleToken = tokenize(text);
  const rootHit =
    !correction && !verifiedFastPath && sourceSide && singleToken.length === 1 && normalizeKey(text) === singleToken[0]
      ? rootFor(singleToken[0], sourceSide)
      : null;
  const remembered =
    correction || verifiedFastPath || rootHit ? null : recallTranslation(text, source, target);
  const needsModel = !correction && !verifiedFastPath && !rootHit && !remembered;
  const coverage: Coverage | null = sourceSide && (needsModel || remembered) ? coverageFor(text, sourceSide) : null;

  // Guest daily allowance + safety brake apply only to AI sentences. Besides
  // the per-device allowance, each network has its own (larger) daily
  // allowance, so rotating device ids from one connection doesn't bypass it.
  // The network address is stored only as a one-way hash.
  let networkQuotaId = "";
  if (!auth && needsModel) {
    networkQuotaId = networkId ? await hashedNetworkKey(networkId) : "";
    if (safetyBrakeEngaged()) {
      return c.json(
        {
          error: "dictionary_only",
          message: "Sentence translation is busy right now. Dictionary words still work — please try again shortly.",
        },
        503
      );
    }
    try {
      const db = await getDB();
      const [wordsUsed, networkWords] = await Promise.race([
        Promise.all([
          anonymousWordsUsed(db, anonymousId),
          networkQuotaId ? anonymousWordsUsed(db, networkQuotaId) : Promise.resolve(0),
        ]),
        new Promise<[number, number]>((resolve) => setTimeout(() => resolve([0, 0]), 400)),
      ]);
      if (wordsUsed >= FREE_WORD_LIMIT || networkWords >= networkDailyWordLimit()) {
        return c.json(
          { error: "word_limit_reached", wordsUsed: Math.max(wordsUsed, FREE_WORD_LIMIT), wordLimit: FREE_WORD_LIMIT },
          401
        );
      }
    } catch {
      // Quota store unavailable — fail open rather than blocking translation.
    }
  }

  // The fast path needs no AI provider — verified words still translate even
  // when every model is unavailable.
  if (!aiProxyConfigured() && !geminiConfigured() && needsModel)
    return c.json({ error: "ai_unavailable" }, 500);

  // Pair-aware prompt: the Zomi specialist instruction and glossary are used
  // only when Zomi is part of the pair; every other pair gets a clean,
  // generic professional-translation context. The source language is always
  // stated explicitly so the model never has to guess.
  const systemInstruction = buildSystemInstruction(source, target);
  const involvesZomi = source === "zomi" || target === "zomi";
  const grounding = !involvesZomi
    ? undefined
    : verified && !verifiedFastPath
      ? verified.matches
      : groundingWithRoots(text, sourceSide ?? (source === "zomi" ? "zomi" : "english"));
  const prompt = buildUserPrompt(
    text,
    source,
    target,
    extraGlossary,
    grounding,
    typeof body.context === "string" ? body.context : undefined
  );

  // Concurrency guard: a person translates one thing at a time; a script
  // firing many parallel requests is turned away (shared wifi gets room).
  let releaseSlot: () => void = () => {};
  if (needsModel) {
    const personSlot = acquireTranslationSlot([auth ? `u:${auth.userId}` : `d:${anonymousId}`], auth ? 4 : 3);
    const networkSlot = personSlot && !auth && networkId ? acquireTranslationSlot([`n:${networkId}`], 12) : () => {};
    if (!personSlot || !networkSlot) {
      personSlot?.();
      return c.json({ error: "rate_limited", message: "Too many translations at once. Please wait a moment." }, 429);
    }
    releaseSlot = () => {
      personSlot();
      networkSlot();
    };
  }

  return streamSSE(c, async (stream) => {
   try {
    // Shared tail for both answer paths (verified fast path and model path):
    // free-tier usage reporting plus the per-user admin log. Best-effort.
    const reportUsageAndLog = async (
      answerText: string,
      answerModel: string,
      answerConfidence: number
    ): Promise<void> => {
      try {
        if (auth) {
          await stream.writeSSE({
            event: "usage",
            data: JSON.stringify({ authed: true, wordsUsed: 0, wordLimit: 0 }),
          });
        } else if (
          answerModel === "verified-dictionary" ||
          answerModel === "translation-memory" ||
          answerModel === "admin-correction"
        ) {
          // Dictionary words and remembered sentences are free and unlimited.
          await stream.writeSSE({
            event: "usage",
            data: JSON.stringify({ authed: false, wordsUsed: -1, wordLimit: FREE_WORD_LIMIT }),
          });
        } else {
          const db = await getDB();
          if (networkQuotaId) void recordAnonymousWords(db, networkQuotaId, countWords(text)).catch(() => {});
          const wordsUsed = await recordAnonymousWords(db, anonymousId, countWords(text));
          await stream.writeSSE({
            event: "usage",
            data: JSON.stringify({ authed: false, wordsUsed, wordLimit: FREE_WORD_LIMIT }),
          });
        }
      } catch {
        // usage reporting is best-effort
      }
      if (auth) {
        try {
          const db = await getDB();
          await logTranslation(db, auth, {
            sourceText: text,
            translatedText: answerText,
            targetLanguage: target,
            model: answerModel,
            confidence: answerConfidence,
          });
        } catch {
          // ignore logging failures
        }
      }
    };

    /** Emits a complete answer that needed no model call. */
    const emitInstant = async (
      answer: string,
      model: string,
      confidence: number,
      alternatives: string[],
      extra: Record<string, unknown>
    ): Promise<void> => {
      await stream.writeSSE({ event: "start", data: JSON.stringify({ model }) });
      await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: answer }) });
      await stream.writeSSE({ event: "confidence", data: JSON.stringify({ confidence }) });
      await stream.writeSSE({
        event: "done",
        data: JSON.stringify({ text: answer, model, confidence, alternatives, ...extra }),
      });
    };

    // 1. Admin correction: an exact answer saved in the admin console.
    if (correction) {
      await emitInstant(correction.translation, "admin-correction", 100, [], {
        source: "correction" satisfies AnswerSource,
        coverage: null,
      });
      recordSignals("correction", null, null);
      await reportUsageAndLog(correction.translation, "admin-correction", 100);
      return;
    }

    // 2–3. Instant verified answer: an exact headword (or a word built from
    // one) in the human-verified dataset, English ⇄ Zomi. Never calls a model.
    if ((verifiedFastPath && verified) || rootHit) {
      const side: Side = verifiedFastPath && verified ? verified.side : (sourceSide as Side);
      const matches = verifiedFastPath && verified ? verified.matches : rootHit!.matches;
      // English → Zomi entries list several renderings ("khial, dik lo"):
      // the first is the answer, the rest become alternatives.
      const unique = renderingsFor(matches, side);
      const answer = unique[0] ?? (side === "english" ? matches[0].zomi : matches[0].english);
      const words = tokenize(text).length || 1;
      await emitInstant(answer, "verified-dictionary", 100, unique.slice(1, 3), {
        source: "verified" satisfies AnswerSource,
        coverage: { total: words, verified: words, words: [], missing: [] },
        ...(rootHit ? { root: { root: rootHit.root, parts: rootHit.parts } } : {}),
      });
      recordSignals("verified", { total: words, verified: words, words: [], missing: [] }, side);
      await reportUsageAndLog(answer, "verified-dictionary", 100);
      return;
    }

    // Shared translation memory: a sentence translated before (by anyone)
    // comes back instantly with no model call. Text only — never who asked.
    if (remembered) {
      await stream.writeSSE({ event: "start", data: JSON.stringify({ model: remembered.model }) });
      await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: remembered.text }) });
      await stream.writeSSE({ event: "confidence", data: JSON.stringify({ confidence: remembered.confidence }) });
      await stream.writeSSE({
        event: "done",
        data: JSON.stringify({
          text: remembered.text,
          model: remembered.model,
          confidence: remembered.confidence,
          alternatives: remembered.alternatives,
          source: "memory" satisfies AnswerSource,
          coverage: publicCoverage(coverage),
        }),
      });
      recordSignals("memory", coverage, null);
      await reportUsageAndLog(remembered.text, "translation-memory", remembered.confidence);
      return;
    }
    if (!auth) recordGuestModelCall();

    // Model chain: the newest stable Gemini Flash leads (accuracy), the
    // other stable Flash models follow fastest-first (see geminiDirect).
    const primaryModels = (await translationModelChain()).slice(0, 3);
    // Accuracy first: Zomi sentences (3+ words) are answered by the most
    // accurate Gemini with deep reasoning. A fast model still streams an
    // instant draft, which the accurate answer replaces when it arrives.
    const deepMode = involvesZomi && tokenize(text).length >= 3 && geminiConfigured();
    const accurateModel = deepMode ? await accurateTranslationModel() : null;
    // Output cap sized to the input so a runaway generation never stalls the
    // stream; tighter when the text tries to steer the model off-task.
    const maxTokens = looksLikeInjection(text)
      ? Math.min(2048, 160 + Math.ceil(text.length * 1.2))
      : Math.min(8192, Math.max(768, 384 + Math.ceil(text.length * 2)));
    type Attempt = {
      model: string;
      run: (req: ChatRequest, onDelta: (piece: string) => void | Promise<void>) => Promise<string>;
      /** Reasoning models need longer before their first word. */
      firstTokenMs?: number;
    };
    const deepRun: Attempt["run"] = (req, onDelta) => streamChatCompletionDirect({ ...req, thinking: "deep" }, onDelta);
    const geminiAttempts: Attempt[] = !geminiConfigured()
      ? []
      : accurateModel
        ? [
            { model: accurateModel, run: deepRun, firstTokenMs: 40_000 },
            ...primaryModels.filter((m) => m !== accurateModel).map((m) => ({ model: m, run: streamChatCompletionDirect })),
          ]
        : primaryModels.map((m) => ({ model: m, run: streamChatCompletionDirect }));
    const proxyAttempts: Attempt[] = aiProxyConfigured()
      ? primaryModels.slice(0, 2).map((m) => ({ model: `google/${m}`, run: streamChatCompletion }))
      : [];
    // Propagate browser/app disconnects: once the user cancels or leaves,
    // upstream model calls are aborted instead of running to completion.
    const clientSignal = c.req.raw.signal;
    await stream.writeSSE({ event: "start", data: JSON.stringify({ model: primaryModels[0] ?? "gemini" }) });

    let sawQuotaError = false;
    let lastQuotaMessage = "";

    /**
     * Draft-then-refine race. The newest model (most accurate, slower) and the
     * fastest model start together: the first one to produce words streams
     * them to the user at once (an instant draft, about 1 s), and the newest
     * model's answer replaces the draft in the final "done" event when it
     * arrives within REFINE_MS. All apps show the "done" text as the result.
     * A model that fails hands over to the next one immediately; when nothing
     * has produced words after HEDGE_MS another model joins. Resolves with the
     * chosen answer, or null when every model failed.
     */
    type RaceResult = { model: string; raw: string; emitted: string };
    const race = (
      group: Attempt[],
      opts: { parallelDraft: boolean; hedgeMs: number; firstTokenMs: number; refineMs: number }
    ): Promise<RaceResult | null> =>
      new Promise((resolve) => {
        if (group.length === 0) return resolve(null);
        let streamer: number | null = null; // whose words the user sees
        let anyToken = false;
        let settled = false;
        let launched = 0;
        const raceStartedAt = Date.now();
        const controllers: AbortController[] = [];
        const status: ("running" | "done" | "failed")[] = [];
        const raws: string[] = [];
        const shown: string[] = [];
        const timers: ReturnType<typeof setTimeout>[] = [];
        const finishWith = (index: number | null) => {
          if (settled) return;
          settled = true;
          for (const t of timers) clearTimeout(t);
          controllers.forEach((ctrl, j) => {
            if (j !== index && status[j] === "running") ctrl.abort();
          });
          resolve(index === null ? null : { model: group[index].model, raw: raws[index], emitted: shown[index] ?? "" });
        };
        const firstDraft = () => status.findIndex((s, j) => j > 0 && s === "done");
        const evaluate = () => {
          if (settled) return;
          // The newest (most accurate) model's answer always wins.
          if (status[0] === "done") return finishWith(0);
          const draft = firstDraft();
          if (draft !== -1 && status[0] !== "running") return finishWith(draft);
          if (draft !== -1) return; // waiting for the refinement (REFINE_MS)
          if (!status.includes("running")) {
            if (launched < group.length) launchNext();
            else finishWith(null);
          }
        };
        const launchNext = () => {
          if (settled || launched >= group.length || clientSignal?.aborted) return;
          const index = launched++;
          const { model, run, firstTokenMs } = group[index];
          const controller = new AbortController();
          controllers[index] = controller;
          status[index] = "running";
          const startedAt = Date.now();
          let gotFirstToken = false;
          let full = "";
          timers.push(
            setTimeout(() => {
              if (!gotFirstToken) controller.abort();
            }, firstTokenMs ?? opts.firstTokenMs)
          );
          timers.push(
            setTimeout(() => {
              if (!anyToken && !settled) launchNext();
            }, opts.hedgeMs)
          );
          run(
            {
              model,
              maxTokens,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: prompt },
              ],
              signal: clientSignal ? AbortSignal.any([clientSignal, controller.signal]) : controller.signal,
            },
            async (piece) => {
              if (settled) return;
              if (!gotFirstToken) {
                gotFirstToken = true;
                anyToken = true;
                recordFirstTokenLatency(model, Date.now() - startedAt);
              }
              // Models answer in JSON; deltas are filtered so users only
              // ever see the words of the translation.
              full += piece;
              const display = incrementalDisplayText(full);
              if (display === null) return;
              const before = shown[index] ?? "";
              shown[index] = display;
              if (streamer === null) streamer = index;
              if (streamer !== index) return;
              const newPart = display.slice(before.length);
              if (newPart) await stream.writeSSE({ event: "delta", data: JSON.stringify({ text: newPart }) });
            }
          )
            .then((raw) => {
              raws[index] = raw;
              status[index] = "done";
              evaluate();
            })
            .catch((err: unknown) => {
              status[index] = "failed";
              if (settled) return; // cancelled after the answer was chosen
              const message = err instanceof Error ? err.message : String(err);
              if (!gotFirstToken) recordModelFailure(model);
              // Never log user text — only the model and a short error summary.
              console.log(`[stream] model ${model} failed: ${message.slice(0, 160)}`);
              const lower = message.toLowerCase();
              if (lower.includes("429") || lower.includes("quota") || lower.includes("rate limit")) {
                sawQuotaError = true;
                lastQuotaMessage = message;
              }
              if (streamer === index) streamer = null;
              evaluate();
            });
        };
        launchNext();
        if (opts.parallelDraft) launchNext();
        // Refinement deadline: keep the draft when the newest model is slower.
        timers.push(
          setTimeout(() => {
            const draft = firstDraft();
            if (draft !== -1) finishWith(draft);
          }, Math.max(0, opts.refineMs - (Date.now() - raceStartedAt)))
        );
      });

    // Gemini direct first: the newest Flash and the fastest Flash start
    // together (draft about 1 s, refined answer within 7 s), then the backup
    // AI service with the same models.
    const outcome =
      (await race(geminiAttempts, {
        parallelDraft: true,
        hedgeMs: 1_500,
        firstTokenMs: 7_000,
        refineMs: deepMode ? 40_000 : 7_000,
      })) ??
      (clientSignal?.aborted
        ? null
        : await race(proxyAttempts, { parallelDraft: false, hedgeMs: 2_000, firstTokenMs: 8_000, refineMs: 8_000 }));
    if (clientSignal?.aborted) return;
    if (outcome) {
      const { model, raw, emitted } = outcome;
      let trimmed = stripWrapQuotes(extractDisplayText(raw) || emitted);
      const jsonConfidence = extractConfidence(raw);
      let confidence =
        jsonConfidence ??
        (trimmed.length > 0 && !/\b(sorry|cannot|unable)\b/i.test(trimmed)
          ? Math.min(98, 88 + Math.min(10, Math.floor(trimmed.length / 80)))
          : 60);
      const alternatives = extractAlternatives(raw, trimmed);

      // 5. Post-AI check: restore verified terms the AI dropped (short
      // texts; one quick pass, kept only when it uses more verified terms).
      let fixedTerms: string[] = [];
      if (sourceSide && grounding && grounding.length > 0 && text.length <= 600 && !clientSignal?.aborted) {
        const conflicts = findConflicts(trimmed, grounding, sourceSide);
        if (conflicts.length > 0) {
          const fixModel = primaryModels[primaryModels.length - 1] ?? primaryModels[0];
          const runFix = geminiConfigured() ? chatCompletionDirect : chatCompletion;
          const fixCtrl = new AbortController();
          const fixTimer = setTimeout(() => fixCtrl.abort(), 4_000);
          try {
            const fixRaw = await runFix({
              model: geminiConfigured() ? fixModel : `google/${fixModel}`,
              maxTokens,
              messages: [
                { role: "system", content: systemInstruction },
                {
                  role: "user",
                  content: buildFixPrompt(text, trimmed, conflicts, promptLanguageName(source), promptLanguageName(target)),
                },
              ],
              signal: clientSignal ? AbortSignal.any([clientSignal, fixCtrl.signal]) : fixCtrl.signal,
            });
            const fixed = stripWrapQuotes(extractDisplayText(fixRaw) || "");
            if (fixed) {
              const remaining = findConflicts(fixed, grounding, sourceSide);
              if (remaining.length < conflicts.length) {
                const remainingTerms = new Set(remaining.map((r) => r.term));
                fixedTerms = conflicts.map((cf) => cf.term).filter((t) => !remainingTerms.has(t));
                trimmed = fixed;
                confidence = Math.max(confidence, extractConfidence(fixRaw) ?? confidence);
              }
            }
          } catch {
            // keep the AI answer when the check pass fails or times out
          } finally {
            clearTimeout(fixTimer);
          }
          console.log(`[verified] post-check conflicts=${conflicts.length} fixed=${fixedTerms.length}`);
        }
      }

      // 6. Zomi guard: no words from other varieties, no made-up words, no
      // cut-off answers. One rewrite pass with the accurate model; when it
      // still fails, the answer is marked "needs review" and not remembered.
      let needsReview = false;
      if (target === "zomi" && !clientSignal?.aborted) {
        let check = checkZomiOutput(trimmed, text);
        let truncated = looksTruncated(raw, trimmed, text);
        const suspicious = (c: typeof check) => c.forbidden.length > 0 || (c.untraced.length >= 2 && c.tracedShare < 0.6);
        if (suspicious(check) || truncated) {
          const fixModel = accurateModel ?? primaryModels[0];
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 30_000);
          try {
            if (fixModel && geminiConfigured()) {
              const fixRaw = await chatCompletionDirect({
                model: fixModel,
                maxTokens,
                thinking: "deep",
                messages: [
                  { role: "system", content: systemInstruction },
                  { role: "user", content: buildZomiRewritePrompt(text, trimmed, check, truncated) },
                ],
                signal: clientSignal ? AbortSignal.any([clientSignal, ctrl.signal]) : ctrl.signal,
              });
              const fixed = stripWrapQuotes(extractDisplayText(fixRaw) || "");
              if (fixed) {
                const recheck = checkZomiOutput(fixed, text);
                const stillTruncated = looksTruncated(fixRaw, fixed, text);
                if (
                  recheck.forbidden.length <= check.forbidden.length &&
                  (!stillTruncated || truncated) &&
                  recheck.untraced.length <= check.untraced.length + 1
                ) {
                  trimmed = fixed;
                  check = recheck;
                  truncated = stillTruncated;
                }
              }
            }
          } catch {
            // keep the best answer so far
          } finally {
            clearTimeout(timer);
          }
          needsReview = suspicious(check) || truncated;
          console.log(`[zomi-guard] forbidden=${check.forbidden.length} untraced=${check.untraced.length} truncated=${truncated} review=${needsReview}`);
        }
        if (needsReview) confidence = Math.min(confidence, 60);
      }

      await stream.writeSSE({ event: "confidence", data: JSON.stringify({ confidence }) });
      await stream.writeSSE({
        event: "done",
        data: JSON.stringify({
          text: trimmed,
          model,
          confidence,
          alternatives,
          source: "ai" satisfies AnswerSource,
          coverage: publicCoverage(coverage),
          ...(fixedTerms.length > 0 ? { fixedTerms } : {}),
          ...(target === "zomi" ? { review: needsReview ? "needs_review" : "checked" } : {}),
        }),
      });
      recordSignals("ai", coverage, sourceSide);
      if (!needsReview) rememberTranslation(text, source, target, { text: trimmed, model, confidence, alternatives });
      await reportUsageAndLog(trimmed, model, confidence);
      return;
    }
    await stream.writeSSE({
      event: "error",
      data: sawQuotaError
        ? JSON.stringify({ code: "TOO_MANY_REQUESTS", message: lastQuotaMessage })
        : JSON.stringify({ code: "SERVICE_UNAVAILABLE", message: "All models failed" }),
    });
   } finally {
    releaseSlot();
   }
  });
});

/** Daily AI-word allowance shared by all guests on one network (shared wifi
 *  at a church or school gets room for many people). */
function networkDailyWordLimit(): number {
  const n = Number(process.env.GUEST_NETWORK_DAILY_WORDS);
  return Number.isFinite(n) && n > 0 ? n : FREE_WORD_LIMIT * 15;
}

/** One-way hash of a network address, so the raw IP is never stored. */
async function hashedNetworkKey(networkId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`zomi-network:${networkId}`));
  const hex = [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `net:${hex}`;
}

/**
 * Privacy-safe problem reports from the apps. Body: { reports: [...] } or a
 * single report. Only scrubbed error signatures are kept (see ./problems).
 */
app.post("/telemetry/problems", async (c) => {
  const networkId =
    (c.req.header("cf-connecting-ip") ?? "").trim() ||
    (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  if (isRateLimited([networkId ? `p:${networkId}` : "p:unknown"], 10)) {
    return c.json({ ok: false }, 429);
  }
  let body: unknown = null;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const raw = (body as { reports?: unknown })?.reports;
  const list = Array.isArray(raw) ? raw.slice(0, 20) : [body];
  let accepted = 0;
  for (const item of list) {
    const report = parseProblem(item);
    if (report) {
      recordProblem(report);
      accepted += 1;
    }
  }
  // Reports are rare and rate limited; write now so short-lived server
  // instances never drop them.
  if (accepted > 0) await flushProblemsNow();
  return c.json({ ok: true, accepted });
});

/** Admin: aggregated problem reports for the last N days (default 7). */
app.get("/admin/problems", async (c) => {
  const guard = await requireStaff(c, "view");
  if (!guard.ok) return guard.response;
  const days = Math.min(90, Math.max(1, Number(c.req.query("days") ?? 7) || 7));
  try {
    const rows = await guard.db.rpc<unknown[]>("admin_client_problems", {
      p_admin_user_id: guard.auth.userId,
      p_days: days,
    });
    return c.json({ days, problems: Array.isArray(rows) ? rows : [] });
  } catch (err) {
    console.warn("[admin] problems unavailable:", err instanceof Error ? err.message : err);
    return c.json({ days, problems: [], unavailable: true });
  }
});

/**
 * Verifies the caller is signed in and their role has `cap` (see roleCan and
 * zomi_can in roles.sql, which the database checks again). Sensitive actions
 * pass `recent` and also need a sign-in within the last 7 days.
 */
async function requireStaff(
  c: Context,
  cap: Capability,
  opts: { recent?: boolean } = {}
): Promise<AdminGuard> {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return { ok: false, response: c.json({ error: "unauthorized" }, 401) };
  let db: ZomiDB;
  try {
    db = await getDB();
  } catch {
    return { ok: false, response: c.json({ error: "db_unavailable" }, 500) };
  }
  let profile: PortalUserRecord;
  try {
    profile = await ensurePortalUser(db, auth);
  } catch {
    return { ok: false, response: c.json({ error: "portal_failed" }, 500) };
  }
  if (!roleCan(profile.role, cap)) {
    return { ok: false, response: c.json({ error: "forbidden" }, 403) };
  }
  if (opts.recent && !signedInRecently(auth)) {
    return { ok: false, response: c.json({ error: "reauth_required" }, 403) };
  }
  return { ok: true, auth, db, profile };
}

/** Emails the project owner (the super admin) when someone is made an admin. */
async function notifyNewAdmin(by: string, target: string, note: string): Promise<void> {
  const base = (process.env.EXPO_PUBLIC_TOOLKIT_URL ?? "").replace(/\/$/, "");
  const key = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? "";
  if (!base || !key) return;
  try {
    await fetch(`${base}/v2/email/form-submission`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        form: "Zomi Translator: new admin",
        fields: [
          { label: "New admin", value: target },
          { label: "Made admin by", value: by },
          { label: "Note", value: note || "(none)" },
          { label: "When", value: new Date().toISOString() },
        ],
      }),
    });
  } catch (err) {
    console.warn("[admin] new-admin email failed:", err instanceof Error ? err.message : err);
  }
}

// Review queue, feedback inbox, reported translations and announcements.
registerModerationRoutes(app, { requireStaff, sanitizeLanguageCode, ensureBlockListLoaded });

/** Admin: verified coverage per day, the missing-word queue and corrections. */
app.get("/admin/verified", async (c) => {
  const guard = await requireStaff(c, "view");
  if (!guard.ok) return guard.response;
  const days = Math.min(365, Math.max(1, Number(c.req.query("days") ?? 30) || 30));
  try {
    const [coverage, corrections] = await Promise.all([
      guard.db.rpc<Record<string, unknown>>("admin_verified_coverage", {
        p_admin_user_id: guard.auth.userId,
        p_days: days,
      }),
      guard.db.rpc<unknown[]>("list_translation_corrections"),
    ]);
    return c.json({
      days,
      ...(coverage ?? {}),
      correctionList: Array.isArray(corrections) ? corrections.slice(0, 500) : [],
    });
  } catch (err) {
    console.error("[admin] verified coverage failed", err);
    return c.json({ error: "verified_failed" }, 500);
  }
});

/**
 * Admin: save a correction. It wins over the dictionary and the AI for that
 * exact text, on every app, within a minute. A single word saved here is how
 * "Add to dictionary" makes a missing word verified at once.
 */
app.post("/admin/corrections", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { text?: string; source?: string; target?: string; translation?: string; note?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const text = (body.text ?? "").trim().slice(0, 2000);
  const translation = (body.translation ?? "").trim().slice(0, 4000);
  const source = sanitizeLanguageCode(body.source);
  const target = sanitizeLanguageCode(body.target ?? (source === "zomi" ? "english" : "zomi"));
  const key = normalizeKey(text);
  if (!key || !translation) return c.json({ error: "missing_value" }, 400);
  if (source === target) return c.json({ error: "same_language" }, 400);
  try {
    const res = await guard.db.rpc<{ id: number }>("admin_upsert_correction", {
      p_admin_user_id: guard.auth.userId,
      p_source_key: key,
      p_source_lang: source,
      p_target_lang: target,
      p_source_text: text,
      p_translation: translation,
      p_note: (body.note ?? "").slice(0, 300),
    });
    invalidateCorrections();
    return c.json({ ok: true, id: res?.id ?? null });
  } catch (err) {
    console.error("[admin] save correction failed", err);
    return c.json({ error: "correction_failed" }, 500);
  }
});

app.delete("/admin/corrections/:id", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  const id = Number(c.req.param("id"));
  if (!Number.isFinite(id) || id <= 0) return c.json({ error: "invalid_id" }, 400);
  try {
    await guard.db.rpc("admin_delete_correction", { p_admin_user_id: guard.auth.userId, p_id: id });
    invalidateCorrections();
    return c.json({ ok: true });
  } catch (err) {
    console.error("[admin] delete correction failed", err);
    return c.json({ error: "correction_failed" }, 500);
  }
});

/** Admin: remove a word from the missing-word queue without adding it. */
app.post("/admin/missing-words/dismiss", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { word?: string; source?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const word = (body.word ?? "").trim().toLowerCase().slice(0, 40);
  if (!word) return c.json({ error: "missing_value" }, 400);
  try {
    await guard.db.rpc("admin_dismiss_missing_word", {
      p_admin_user_id: guard.auth.userId,
      p_word: word,
      p_source_lang: body.source === "zomi" ? "zomi" : "english",
    });
    return c.json({ ok: true });
  } catch (err) {
    console.error("[admin] dismiss missing word failed", err);
    return c.json({ error: "dismiss_failed" }, 500);
  }
});

/**
 * Document translation (signed-in users). A document is split into sections
 * on upload; the app then asks for each section in turn with
 * POST /documents/:id/translate, so progress is live and a closed app resumes
 * where it stopped. Every section uses the verified-first order.
 */
type DocumentAllowance = { limit: number; used: number; remaining: number; maxWords: number; resetAt: string };
type DocumentSection = {
  text: string;
  translation?: string | null;
  kind?: AnswerSource;
  wordsTotal?: number;
  wordsVerified?: number;
};
type StoredDocument = {
  id: string;
  title: string;
  source: string;
  target: string;
  status: "translating" | "done" | "failed";
  sectionCount: number;
  sectionsDone: number;
  sections: DocumentSection[];
};

const DOCUMENT_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type MemberGuard =
  | { ok: true; auth: AuthInfo; db: ZomiDB }
  | { ok: false; response: Response };

async function requireMember(c: Context): Promise<MemberGuard> {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return { ok: false, response: c.json({ error: "unauthorized", message: "Sign in to translate documents." }, 401) };
  try {
    return { ok: true, auth, db: await getDB() };
  } catch {
    return { ok: false, response: c.json({ error: "db_unavailable" }, 500) };
  }
}

app.get("/documents/allowance", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  try {
    const allowance = await guard.db.rpc<DocumentAllowance>("document_allowance", { p_user_id: guard.auth.userId });
    return c.json({ allowance });
  } catch (err) {
    console.error("[documents] allowance failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/**
 * Reads a PDF or a photo into text for the preview: { mimeType, data (base64) }.
 * Uses none of the week's documents; the person checks the text, then creates.
 */
app.post("/documents/extract", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  if (isRateLimited([`docread:${guard.auth.userId}`], 6)) {
    return c.json({ error: "rate_limited", message: "Please wait a moment." }, 429);
  }
  let body: { mimeType?: unknown; data?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const upload = checkExtractUpload(body);
  if (!upload.ok) return c.json({ error: upload.error }, upload.error === "file_too_large" ? 413 : 400);
  try {
    const text = await readFileText(upload.mimeType, upload.data);
    if (!text) return c.json({ error: "no_text" }, 422);
    return c.json({ text });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[documents] read failed: ${message.slice(0, 160)}`);
    return c.json({ error: "read_failed" }, 503);
  }
});

// ---------------------------------------------------------------------------
// Voice and camera. Open to guests (rate limited); the translation itself goes
// through /translate/stream afterwards, which applies the word allowance.
// ---------------------------------------------------------------------------

async function mediaGuard(c: Context, anonymousRaw: unknown): Promise<Response | null> {
  const auth = await authFromRequest(c.req.header("authorization"));
  const networkId =
    (c.req.header("cf-connecting-ip") ?? "").trim() ||
    (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim() ||
    (c.req.header("x-real-ip") ?? "").trim();
  const anonymousId = typeof anonymousRaw === "string" ? anonymousRaw.trim().slice(0, 128) : "";
  await ensureBlockListLoaded();
  if (!auth && isBlocked([anonymousId, networkId])) {
    return c.json({ error: "blocked", message: "This device can't use translation right now." }, 403);
  }
  const { keys, limit } = mediaRateLimit({ userId: auth?.userId ?? null, anonymousId, networkId });
  if (isRateLimited(keys, limit)) {
    return c.json({ error: "rate_limited", message: "Please wait a moment." }, 429);
  }
  return null;
}

/** { mimeType, data (base64), language: "english" | "zomi", anonymousId? } → { text } */
app.post("/media/transcribe", async (c) => {
  let body: { mimeType?: unknown; data?: unknown; language?: unknown; anonymousId?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const blocked = await mediaGuard(c, body.anonymousId);
  if (blocked) return blocked;
  const upload = checkAudioUpload(body);
  if (!upload.ok) return c.json({ error: upload.error }, upload.error === "audio_too_large" ? 413 : 400);
  try {
    const text = await transcribeAudio(upload.mimeType, upload.data, upload.language);
    if (!text) return c.json({ error: "no_speech" }, 422);
    return c.json({ text: text.slice(0, 2000) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[media] transcribe failed: ${message.slice(0, 160)}`);
    return c.json({ error: "transcribe_failed" }, 503);
  }
});

/** { mimeType, data (base64), anonymousId? } → { text, lines } */
app.post("/media/read-photo", async (c) => {
  let body: { mimeType?: unknown; data?: unknown; anonymousId?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const blocked = await mediaGuard(c, body.anonymousId);
  if (blocked) return blocked;
  const upload = checkPhotoUpload(body);
  if (!upload.ok) return c.json({ error: upload.error }, upload.error === "photo_too_large" ? 413 : 400);
  try {
    const text = await readFileText(upload.mimeType, upload.data);
    const lines = splitPhotoLines(text);
    if (!lines.length) return c.json({ error: "no_text" }, 422);
    return c.json({ text, lines });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[media] photo read failed: ${message.slice(0, 160)}`);
    return c.json({ error: "read_failed" }, 503);
  }
});

/** Upload: { title?, text, sourceLanguage, targetLanguage }. Uses one of the week's documents. */
app.post("/documents", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  if (isRateLimited([`doc:${guard.auth.userId}`], 10)) {
    return c.json({ error: "rate_limited", message: "Please wait a moment." }, 429);
  }
  let body: { title?: unknown; text?: unknown; sourceLanguage?: unknown; targetLanguage?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const source = sanitizeLanguageCode(body.sourceLanguage);
  const target = sanitizeLanguageCode(body.targetLanguage ?? (source === "zomi" ? "english" : "zomi"));
  if (source === target) return c.json({ error: "same_language" }, 400);
  let allowance: DocumentAllowance | null = null;
  try {
    allowance = await guard.db.rpc<DocumentAllowance>("document_allowance", { p_user_id: guard.auth.userId });
  } catch (err) {
    console.error("[documents] allowance failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
  const maxWords = allowance?.maxWords ?? 7000;
  const prepared = prepareDocument(body, maxWords);
  if (!prepared.ok) {
    if (prepared.error === "too_long") {
      // Offered as parts: each part can be sent as its own document.
      return c.json({ error: "too_long", words: prepared.words, maxWords, parts: prepared.parts, allowance }, 413);
    }
    return c.json({ error: prepared.error, maxWords }, prepared.error === "text_too_long" ? 413 : 400);
  }
  if (junkKind(prepared.text) === "repetitive") {
    return c.json({ error: "invalid_text", message: "This text repeats the same letters over and over." }, 422);
  }
  try {
    const res = await guard.db.rpc<{ id?: string; error?: string; allowance: DocumentAllowance }>("create_user_document", {
      p_user_id: guard.auth.userId,
      p_title: prepared.title,
      p_source_lang: source,
      p_target_lang: target,
      p_word_count: prepared.words,
      p_sections: prepared.sections.map((text) => ({ text, translation: null })),
    });
    if (!res || res.error || !res.id) {
      const error = res?.error ?? "documents_failed";
      return c.json({ error, allowance: res?.allowance ?? allowance, maxWords }, error === "limit_reached" ? 429 : error === "too_long" ? 413 : 500);
    }
    return c.json({
      id: res.id,
      title: prepared.title,
      source,
      target,
      words: prepared.words,
      sectionCount: prepared.sections.length,
      allowance: res.allowance,
    });
  } catch (err) {
    console.error("[documents] create failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/**
 * Translates one section: { index? } (default: the next one not yet done).
 * Answers { index, translation, kind, coverage, status, sectionsDone, ... }.
 */
app.post("/documents/:id/translate", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  const id = c.req.param("id");
  if (!DOCUMENT_ID_RE.test(id)) return c.json({ error: "invalid_id" }, 400);
  let body: { index?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  if (isRateLimited([`u:${guard.auth.userId}`], 60)) {
    return c.json({ error: "rate_limited", message: "Too many translations at once. Please wait a moment." }, 429);
  }
  let doc: StoredDocument | null = null;
  try {
    doc = await guard.db.rpc<StoredDocument>("get_user_document", { p_user_id: guard.auth.userId, p_id: id });
  } catch (err) {
    console.error("[documents] load failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
  if (!doc) return c.json({ error: "not_found" }, 404);
  const sections = Array.isArray(doc.sections) ? doc.sections : [];
  const requested = typeof body.index === "number" && Number.isInteger(body.index) ? body.index : null;
  const index = requested ?? sections.findIndex((s) => s.translation == null);
  if (index === -1) {
    return c.json({ index: null, status: doc.status, sectionsDone: doc.sectionsDone, sectionCount: doc.sectionCount });
  }
  if (index < 0 || index >= sections.length) return c.json({ error: "invalid_section" }, 400);

  const release = acquireTranslationSlot([`u:${guard.auth.userId}`], 4);
  if (!release) return c.json({ error: "rate_limited", message: "Too many translations at once. Please wait a moment." }, 429);
  try {
    const text = sections[index].text;
    const result = await runTranslation(text, doc.source, doc.target);
    const coverage = result.coverage;
    const words = countWords(text);
    const wordsVerified =
      result.source === "correction" || result.source === "verified" ? words : coverage ? Math.min(words, coverage.verified) : 0;
    const wordsTotal = coverage ? Math.max(coverage.total, wordsVerified) : words;
    const saved = await guard.db.rpc<{
      status: string;
      sectionsDone: number;
      sectionCount: number;
      wordsTotal: number;
      wordsVerified: number;
    }>("save_document_section", {
      p_user_id: guard.auth.userId,
      p_id: id,
      p_index: index,
      p_translation: result.translatedText,
      p_kind: result.source,
      p_words_total: wordsTotal,
      p_words_verified: wordsVerified,
    });
    return c.json({
      index,
      translation: result.translatedText,
      kind: result.source,
      coverage: publicCoverage(coverage),
      wordsTotal,
      wordsVerified,
      ...(saved ?? {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`[documents] section failed: ${message.slice(0, 160)}`);
    const busy = /too_many|429|quota|rate/i.test(message);
    return c.json(
      { error: busy ? "busy" : "section_failed", index, message: "This part couldn't be translated right now. Try again." },
      busy ? 429 : 503
    );
  } finally {
    release();
  }
});

app.get("/documents", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  try {
    const [documents, allowance] = await Promise.all([
      guard.db.rpc<unknown[]>("list_user_documents", { p_user_id: guard.auth.userId }),
      guard.db.rpc<DocumentAllowance>("document_allowance", { p_user_id: guard.auth.userId }),
    ]);
    return c.json({ documents: Array.isArray(documents) ? documents : [], allowance });
  } catch (err) {
    console.error("[documents] list failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

app.get("/documents/:id", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  const id = c.req.param("id");
  if (!DOCUMENT_ID_RE.test(id)) return c.json({ error: "invalid_id" }, 400);
  try {
    const doc = await guard.db.rpc<StoredDocument>("get_user_document", { p_user_id: guard.auth.userId, p_id: id });
    if (!doc) return c.json({ error: "not_found" }, 404);
    return c.json({ document: doc });
  } catch (err) {
    console.error("[documents] get failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

app.patch("/documents/:id", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  const id = c.req.param("id");
  if (!DOCUMENT_ID_RE.test(id)) return c.json({ error: "invalid_id" }, 400);
  let body: { title?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const title = typeof body.title === "string" ? body.title.replace(/\s+/g, " ").trim().slice(0, 160) : "";
  if (!title) return c.json({ error: "missing_title" }, 400);
  try {
    const ok = await guard.db.rpc<boolean>("rename_user_document", { p_user_id: guard.auth.userId, p_id: id, p_title: title });
    return ok ? c.json({ ok: true, title }) : c.json({ error: "not_found" }, 404);
  } catch (err) {
    console.error("[documents] rename failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

app.delete("/documents/:id", async (c) => {
  const guard = await requireMember(c);
  if (!guard.ok) return guard.response;
  const id = c.req.param("id");
  if (!DOCUMENT_ID_RE.test(id)) return c.json({ error: "invalid_id" }, 400);
  try {
    const ok = await guard.db.rpc<boolean>("delete_user_document", { p_user_id: guard.auth.userId, p_id: id });
    return ok ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  } catch (err) {
    console.error("[documents] delete failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/** Admin (editors may read): limits, this week's usage and totals. */
app.get("/admin/documents", async (c) => {
  const guard = await requireStaff(c, "view");
  if (!guard.ok) return guard.response;
  try {
    const overview = await guard.db.rpc<Record<string, unknown>>("admin_document_overview", {
      p_admin_user_id: guard.auth.userId,
    });
    return c.json(overview ?? {});
  } catch (err) {
    console.error("[admin] documents overview failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/** Admin only: { weeklyLimit, maxWords }. */
app.post("/admin/documents/settings", async (c) => {
  const guard = await requireStaff(c, "manage", { recent: true });
  if (!guard.ok) return guard.response;
  let body: { weeklyLimit?: unknown; maxWords?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const weeklyLimit = Number(body.weeklyLimit);
  const maxWords = Number(body.maxWords);
  if (!Number.isInteger(weeklyLimit) || weeklyLimit < 0 || weeklyLimit > 1000) return c.json({ error: "invalid_weekly_limit" }, 400);
  if (!Number.isInteger(maxWords) || maxWords < 100 || maxWords > 100000) return c.json({ error: "invalid_max_words" }, 400);
  try {
    const settings = await guard.db.rpc("admin_set_document_settings", {
      p_admin_user_id: guard.auth.userId,
      p_weekly_limit: weeklyLimit,
      p_max_words: maxWords,
    });
    return c.json({ ok: true, settings });
  } catch (err) {
    console.error("[admin] document settings failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/** Admin only: { userId, weeklyLimit | null } — a personal weekly limit. */
app.post("/admin/documents/user-limit", async (c) => {
  const guard = await requireStaff(c, "manage", { recent: true });
  if (!guard.ok) return guard.response;
  let body: { userId?: unknown; weeklyLimit?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const userId = typeof body.userId === "string" ? body.userId.trim().slice(0, 128) : "";
  if (!userId) return c.json({ error: "missing_user" }, 400);
  const limit = body.weeklyLimit === null ? null : Number(body.weeklyLimit);
  if (limit !== null && (!Number.isInteger(limit) || limit < 0 || limit > 1000)) return c.json({ error: "invalid_weekly_limit" }, 400);
  try {
    await guard.db.rpc("admin_set_user_document_limit", {
      p_admin_user_id: guard.auth.userId,
      p_user_id: userId,
      p_weekly_limit: limit,
    });
    return c.json({ ok: true });
  } catch (err) {
    console.error("[admin] user document limit failed", err);
    return c.json({ error: "documents_failed" }, 500);
  }
});

/** Loads persisted blocks once per instance (no-op if the table is absent). */
async function ensureBlockListLoaded(): Promise<void> {
  await loadBlockList(async () => {
    const db = await getDB();
    const data = await db.rpc<unknown>("list_blocked_clients");
    const rows = (Array.isArray(data) ? data : []) as { value: string; kind: string; note: string | null; created_at: string }[];
    return rows.map((r) => ({
      value: String(r.value),
      kind: r.kind === "network" ? "network" : "device",
      note: r.note ?? "",
      createdAt: String(r.created_at ?? ""),
    }));
  });
}

/**
 * Cloud sync: stores each signed-in user's personal glossary and saved
 * translations in Supabase so they stay consistent across devices.
 * Auth helpers (JWT bearer verification) live in ./portal.ts.
 */
function sanitizeString(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function sanitizeLanguageCode(v: unknown): string {
  if (typeof v !== "string") return "english";
  const t = v.trim().toLowerCase().slice(0, 32);
  return /^[a-z][a-z_]*$/.test(t) ? t : "english";
}

/** Learn tab progress for signed-in users: read, and merge-then-save. */
app.get("/learn/progress", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  try {
    const db = await getDB();
    const saved = await db.rpc<unknown>("get_user_learning", { p_user_id: auth.userId });
    return c.json({ progress: sanitizeLearnProgress(saved) });
  } catch (err) {
    console.error("[learn] read failed", err);
    return c.json({ error: "learn_failed" }, 500);
  }
});

app.put("/learn/progress", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  let body: { progress?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  try {
    const db = await getDB();
    const saved = sanitizeLearnProgress(await db.rpc<unknown>("get_user_learning", { p_user_id: auth.userId }));
    const merged = mergeLearnProgress(saved, sanitizeLearnProgress(body.progress));
    await db.rpc("save_user_learning", { p_user_id: auth.userId, p_progress: merged });
    return c.json({ progress: merged });
  } catch (err) {
    console.error("[learn] save failed", err);
    return c.json({ error: "learn_failed" }, 500);
  }
});

/** Collections (named word lists) for signed-in users: read, and merge-then-save. */
app.get("/collections", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  try {
    const db = await getDB();
    const saved = await db.rpc<unknown>("get_user_collections", { p_user_id: auth.userId });
    return c.json({ data: sanitizeCollections(saved) });
  } catch (err) {
    console.error("[collections] read failed", err);
    return c.json({ error: "collections_failed" }, 500);
  }
});

app.put("/collections", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  let body: { data?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  try {
    const db = await getDB();
    const saved = sanitizeCollections(await db.rpc<unknown>("get_user_collections", { p_user_id: auth.userId }));
    const merged = mergeCollections(saved, sanitizeCollections(body.data));
    await db.rpc("save_user_collections", { p_user_id: auth.userId, p_data: merged });
    return c.json({ data: merged });
  } catch (err) {
    console.error("[collections] save failed", err);
    return c.json({ error: "collections_failed" }, 500);
  }
});

app.post("/sync/push", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  const userId = auth.userId;

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const push = parseSyncPush(body);
  if ("error" in push) return c.json({ error: push.error }, 400);
  const updatedAt = new Date().toISOString();

  try {
    const db = await getDB();
    const res = await db.rpc<{ updatedAt: string }>("upsert_user_sync", {
      p_user_id: userId,
      p_glossary: push.glossary,
      p_translations: push.translations,
      p_deleted: push.deleted,
    });
    return c.json({ success: true, updatedAt: res?.updatedAt ?? updatedAt });
  } catch (err) {
    console.error("[sync] push failed", err);
    return c.json({ error: "sync_failed" }, 500);
  }
});

app.post("/sync/pull", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  const userId = auth.userId;

  try {
    const db = await getDB();
    const row = await db.rpc<{
      user_id: string;
      glossary: unknown[];
      translations: unknown[];
      deleted?: unknown[];
      updated_at: string | null;
    } | null>("get_user_sync", { p_user_id: userId });
    if (!row) {
      return c.json({ exists: false, glossary: [], translations: [], deleted: [], updatedAt: null });
    }
    return c.json({
      exists: true,
      glossary: Array.isArray(row.glossary) ? row.glossary : [],
      translations: Array.isArray(row.translations) ? row.translations : [],
      deleted: Array.isArray(row.deleted) ? row.deleted : [],
      updatedAt: row.updated_at ?? null,
    });
  } catch (err) {
    console.error("[sync] pull failed", err);
    return c.json({ error: "sync_failed" }, 500);
  }
});

/** Public share links: a completed translation can be posted and viewed by
 * anyone with the link (e.g. https://zomi.me/t/<shareId>). Share ids are
 * generated inside the create_share RPC (unambiguous 10-char alphabet). */

/** Creates a public share link for a completed translation. No account needed. */
app.post("/share", async (c) => {
  let body: {
    sourceText?: string;
    translatedText?: string;
    sourceLanguage?: string;
    targetLanguage?: string;
    confidence?: number;
    model?: string;
  } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const sourceText = sanitizeString(body.sourceText, 5000).trim();
  const translatedText = sanitizeString(body.translatedText, 5000).trim();
  if (!sourceText || !translatedText) {
    return c.json({ error: "missing_text" }, 400);
  }

  try {
    const db = await getDB();
    const shareId = await db.rpc<string>("create_share", {
      p_source_text: sourceText,
      p_translated_text: translatedText,
      p_source_language: sanitizeLanguageCode(body.sourceLanguage),
      p_target_language: sanitizeLanguageCode(body.targetLanguage),
      p_confidence:
        typeof body.confidence === "number" ? Math.round(body.confidence) : 0,
      p_model: sanitizeString(body.model, 64) || null,
    });
    if (!shareId) throw new Error("empty share id");
    return c.json({ shareId });
  } catch (err) {
    console.error("[share] create failed", err);
    return c.json({ error: "share_failed" }, 500);
  }
});

/** Public read of a shared translation by its share id. */
app.get("/share/:id", async (c) => {
  const shareId = (c.req.param("id") ?? "").trim().slice(0, 64);
  if (!shareId) return c.json({ error: "missing_id" }, 400);
  try {
    const db = await getDB();
    const { data } = await db.client
      .from("shared_translations")
      .select("*")
      .eq("share_id", shareId)
      .maybeSingle();
    const row = (data ?? null) as Record<string, unknown> | null;
    if (!row) return c.json({ error: "not_found" }, 404);
    return c.json({
      shareId: String(row.share_id ?? shareId),
      sourceText: String(row.source_text ?? ""),
      translatedText: String(row.translated_text ?? ""),
      sourceLanguage: sanitizeLanguageCode(row.source_language),
      targetLanguage: sanitizeLanguageCode(row.target_language),
      confidence: Number(row.confidence ?? 0),
      model: (row.model as string | null) ?? null,
      createdAt: String(row.created_at ?? ""),
    });
  } catch (err) {
    console.error("[share] read failed", err);
    return c.json({ error: "share_failed" }, 500);
  }
});

/** Delete the signed-in user's account and all associated data (App Store 5.1.1(v)). */
app.delete("/portal/me", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  try {
    const db = await getDB();
    const profile = await ensurePortalUser(db, auth);
    if (profile.role === "superadmin") {
      // The permanent super admin account can't be deleted.
      return c.json({ error: "superadmin_protected" }, 403);
    }
    await deletePortalUser(db, auth);
    return c.json({ success: true });
  } catch (err) {
    console.error("[portal] delete account failed", err);
    return c.json({ error: "delete_failed" }, 500);
  }
});

/** Portal profile for the signed-in user: role, verification status, usage stats. */
app.get("/portal/me", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);
  try {
    const db = await getDB();
    const profile = await portalProfileFor(db, auth);
    return c.json({
      userId: profile.userId,
      email: profile.email,
      name: profile.name,
      role: profile.role,
      capabilities: capabilitiesFor(profile.role),
      protected: profile.role === "superadmin",
      verified: profile.verified,
      verificationStatus: profile.verificationStatus,
      translationCount: profile.translationCount,
      joinedAt: profile.createdAt,
    });
  } catch (err) {
    console.error("[portal] me failed", err);
    return c.json({ error: "portal_failed" }, 500);
  }
});

/** Submit a blue-check verification request for admin review. */
app.post("/portal/verification/request", async (c) => {
  const auth = await authFromRequest(c.req.header("authorization"));
  if (!auth) return c.json({ error: "unauthorized" }, 401);

  let body: { reason?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 500).trim() : "";

  try {
    const db = await getDB();
    await ensurePortalUser(db, auth);
    const res = await db.rpc<{ status: string }>("request_verification", {
      p_user_id: auth.userId,
      p_reason: reason,
    });
    return c.json({ success: true, status: res?.status ?? "pending" });
  } catch (err) {
    console.error("[portal] verification request failed", err);
    return c.json({ error: "request_failed" }, 500);
  }
});

type AdminGuard =
  | { ok: true; auth: AuthInfo; db: ZomiDB; profile: PortalUserRecord }
  | { ok: false; response: Response };

/** Admin dashboard overview: usage stats, top users, recent translations. */
app.get("/admin/overview", async (c) => {
  const guard = await requireStaff(c, "view");
  if (!guard.ok) return guard.response;
  try {
    const overview = await guard.db.rpc<Record<string, unknown>>("admin_overview", {
      p_admin_user_id: guard.auth.userId,
    });
    return c.json(overview ?? {});
  } catch (err) {
    console.error("[admin] overview failed", err);
    return c.json({ error: "overview_failed" }, 500);
  }
});

/** Admin: aggregate AI usage, spend estimate and rate-limit alerts. */
app.get("/admin/usage", async (c) => {
  const guard = await requireStaff(c, "view");
  if (!guard.ok) return guard.response;
  const snapshot = usageSnapshot();
  let history: unknown[] = [];
  let persistAvailable = false;
  try {
    const res = await guard.db.rpc<{ days: unknown[] }>("admin_gemini_usage", {
      p_admin_user_id: guard.auth.userId,
      p_days: 30,
    });
    if (Array.isArray(res?.days)) {
      history = res.days;
      persistAvailable = true;
    }
  } catch (err) {
    // Expected until backend/sql/gemini-usage.sql is applied in Supabase.
    console.warn(
      "[admin] gemini usage history unavailable:",
      err instanceof Error ? err.message : err
    );
  }
  return c.json({ ...snapshot, history, persistAvailable, guard: guardSnapshot() });
});

/** Admin: abuse-protection status (block list, safety brake, memory size). */
app.get("/admin/guard", async (c) => {
  const guard = await requireStaff(c, "moderate");
  if (!guard.ok) return guard.response;
  await ensureBlockListLoaded();
  return c.json({ ...guardSnapshot(), blocks: listBlocks() });
});

/** Admin: block a device id or network address. Body: { value, kind, note? }. */
app.post("/admin/block", async (c) => {
  const guard = await requireStaff(c, "moderate");
  if (!guard.ok) return guard.response;
  let body: { value?: unknown; kind?: unknown; note?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const value = typeof body.value === "string" ? body.value.trim().slice(0, 128) : "";
  if (!value) return c.json({ error: "missing_value" }, 400);
  const entry: BlockEntry = {
    value,
    kind: body.kind === "network" ? "network" : "device",
    note: typeof body.note === "string" ? body.note.slice(0, 200) : "",
    createdAt: new Date().toISOString(),
  };
  addBlock(entry);
  try {
    await guard.db.rpc("admin_block_client", {
      p_admin_user_id: guard.auth.userId,
      p_value: entry.value,
      p_kind: entry.kind,
      p_note: entry.note,
    });
  } catch (err) {
    console.warn("[admin] block persist failed:", err instanceof Error ? err.message : err);
  }
  return c.json({ success: true });
});

/** Admin: unblock a device id or network address. Body: { value }. */
app.delete("/admin/block", async (c) => {
  const guard = await requireStaff(c, "moderate");
  if (!guard.ok) return guard.response;
  let body: { value?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const value = typeof body.value === "string" ? body.value.trim() : "";
  if (!value) return c.json({ error: "missing_value" }, 400);
  removeBlock(value);
  try {
    await guard.db.rpc("admin_unblock_client", {
      p_admin_user_id: guard.auth.userId,
      p_value: value,
    });
  } catch (err) {
    console.warn("[admin] unblock persist failed:", err instanceof Error ? err.message : err);
  }
  return c.json({ success: true });
});

/** Admin: list every portal user with roles, verification state, usage. */
app.get("/admin/users", async (c) => {
  const guard = await requireStaff(c, "manage");
  if (!guard.ok) return guard.response;
  try {
    const res = await guard.db.rpc<{ users: unknown[] }>("admin_users", {
      p_admin_user_id: guard.auth.userId,
    });
    return c.json({ users: res?.users ?? [] });
  } catch (err) {
    console.error("[admin] users failed", err);
    return c.json({ error: "users_failed" }, 500);
  }
});

const ASSIGNABLE_ROLES = ["user", "viewer", "moderator", "editor", "admin"] as const;

/**
 * Assign a staff role. Admins give viewer, moderator or editor; only the super
 * admin gives or removes admin; nobody changes the super admin or their own role.
 * Needs a recent sign-in. The database enforces the same rules and logs each change.
 */
app.post("/admin/role", async (c) => {
  const guard = await requireStaff(c, "manage", { recent: true });
  if (!guard.ok) return guard.response;

  let body: { userId?: string; role?: string; note?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const role = body.role as (typeof ASSIGNABLE_ROLES)[number];
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
  if (!userId) return c.json({ error: "missing_user_id" }, 400);
  if (!ASSIGNABLE_ROLES.includes(role)) {
    return c.json({ error: "invalid_role" }, 400);
  }
  if (role === "admin" && guard.profile.role !== "superadmin") {
    return c.json({ error: "superadmin_only" }, 403);
  }
  try {
    const res = await guard.db.rpc<{ email?: string; from?: string; to?: string; changed?: boolean }>(
      "admin_set_role",
      {
        p_admin_user_id: guard.auth.userId,
        p_target_user_id: userId,
        p_role: role,
        p_note: note,
      }
    );
    if (res?.changed && role === "admin") {
      await notifyNewAdmin(guard.profile.email || SUPER_ADMIN_EMAIL, res.email || userId, note);
    }
    return c.json({ success: true, from: res?.from ?? null, to: role, changed: res?.changed ?? true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const known = ["superadmin_protected", "superadmin_only", "own_role", "not_found", "forbidden"].find((k) =>
      message.includes(k)
    );
    if (known) {
      return c.json({ error: known }, known === "not_found" ? 404 : 403);
    }
    console.error("[admin] role update failed", err);
    return c.json({ error: "role_update_failed" }, 500);
  }
});

/** Admin: approve or reject a verification request (also used to grant directly). */
app.post("/admin/verification", async (c) => {
  const guard = await requireStaff(c, "manage");
  if (!guard.ok) return guard.response;

  let body: { userId?: string; decision?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const decision = body.decision;
  if (!userId) return c.json({ error: "missing_user_id" }, 400);
  if (decision !== "approve" && decision !== "reject") {
    return c.json({ error: "invalid_decision" }, 400);
  }
  try {
    await guard.db.rpc("admin_set_verification", {
      p_admin_user_id: guard.auth.userId,
      p_target_user_id: userId,
      p_approve: decision === "approve",
    });
    return c.json({ success: true });
  } catch (err) {
    console.error("[admin] verification decision failed", err);
    return c.json({ error: "verification_failed" }, 500);
  }
});

/** Admin: status of the published dictionary dataset (light — no payload). */
app.get("/admin/dictionary", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  try {
    const { data } = await guard.db.client
      .from("dictionary_dataset")
      .select("version, count, updated_at, updated_by, note, file_name")
      .eq("id", "latest")
      .maybeSingle();
    const row = (data ?? null) as Record<string, unknown> | null;
    if (!row) {
      return c.json({ available: false });
    }
    return c.json({
      available: true,
      version: Number(row.version ?? 0),
      count: Number(row.count ?? 0),
      updatedAt: String(row.updated_at ?? ""),
      updatedBy: String(row.updated_by ?? ""),
      note: (row.note as string | null) || null,
      fileName: (row.file_name as string | null) || null,
    });
  } catch (err) {
    console.error("[admin] dictionary status failed", err);
    return c.json({ error: "dictionary_status_failed" }, 500);
  }
});

const MAX_DICTIONARY_ENTRIES = 100000;
const MAX_DICTIONARY_CELL = 1000;

/** Admin: publish a new version of the dictionary dataset.
 *  Body: { payload: string (JSON with an entries array), fileName?, note? }. */
app.post("/admin/dictionary/import", async (c) => {
  const guard = await requireStaff(c, "content", { recent: true });
  if (!guard.ok) return guard.response;

  let body: { payload?: unknown; fileName?: unknown; note?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (typeof body.payload !== "string" || !body.payload.trim()) {
    return c.json({ error: "missing_payload" }, 400);
  }

  let parsed: { entries?: unknown };
  try {
    parsed = JSON.parse(body.payload);
  } catch {
    return c.json({ error: "invalid_payload_json" }, 400);
  }
  const rawEntries = parsed.entries;
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return c.json({ error: "invalid_entries" }, 400);
  }
  if (rawEntries.length > MAX_DICTIONARY_ENTRIES) {
    return c.json({ error: "too_many_entries" }, 400);
  }

  const entries: string[][] = [];
  for (const row of rawEntries) {
    if (!Array.isArray(row) || row.length < 3) {
      return c.json({ error: "invalid_row_format" }, 400);
    }
    const clean = row.map((cell: unknown) => (typeof cell === "string" ? cell : ""));
    const english = clean[0].trim();
    const pos = (clean[1] ?? "").trim();
    const zomi = clean[2].trim();
    const category = clean.length >= 4 && clean[3].trim() ? clean[3].trim() : "other";
    if (!english || !zomi) {
      return c.json({ error: "invalid_row_content" }, 400);
    }
    if ([english, pos, zomi, category].some((v) => v.length > MAX_DICTIONARY_CELL)) {
      return c.json({ error: "row_too_long" }, 400);
    }
    entries.push([english, pos, zomi, category]);
  }

  const fileName = typeof body.fileName === "string" ? body.fileName.slice(0, 200) : "";
  const note = typeof body.note === "string" ? body.note.slice(0, 500) : "";

  try {
    const res = await guard.db.rpc<{ version: number; count: number }>(
      "admin_publish_dictionary",
      {
        p_admin_user_id: guard.auth.userId,
        p_entries: entries,
        p_file_name: fileName,
        p_note: note,
        p_kind: "upload",
      }
    );
    return c.json({
      success: true,
      version: res?.version ?? 0,
      count: res?.count ?? entries.length,
    });
  } catch (err) {
    console.error("[admin] dictionary import failed", err);
    return c.json({ error: "import_failed" }, 500);
  }
});

/** Admin: record that a dataset export was downloaded (CSV or JSON bundle).
 *  Body: { format: "csv" | "json", count, fileName?, scope? ("bundled" | "import") }. */
app.post("/admin/dictionary/export", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { format?: unknown; count?: unknown; fileName?: unknown; scope?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const format = body.format === "csv" ? "csv" : "json";
  try {
    await guard.db.rpc("admin_log_dictionary_export", {
      p_admin_user_id: guard.auth.userId,
      p_format: format,
      p_count: Number(body.count ?? 0),
      p_file_name: typeof body.fileName === "string" ? body.fileName.slice(0, 200) : "",
      p_scope: body.scope === "import" ? "import" : "bundled",
    });
  } catch (err) {
    console.error("[admin] dictionary export audit failed", err);
  }
  return c.json({ success: true });
});

function entryKey(row: string[]): string {
  return `${row[0].toLowerCase()}|${row[1].toLowerCase()}|${row[2].toLowerCase()}`;
}

/** Validates one [english, pos, zomi, category] row or returns an error code. */
function validateEntryRow(row: unknown): { ok: true; entry: string[] } | { ok: false; code: string } {
  if (!Array.isArray(row) || row.length < 3) return { ok: false, code: "invalid_row_format" };
  const clean = row.map((cell: unknown) => (typeof cell === "string" ? cell : ""));
  const english = clean[0].trim();
  const pos = (clean[1] ?? "").trim();
  const zomi = clean[2].trim();
  const category = clean.length >= 4 && clean[3].trim() ? clean[3].trim() : "other";
  if (!english || !zomi) return { ok: false, code: "invalid_row_content" };
  if ([english, pos, zomi, category].some((v) => v.length > MAX_DICTIONARY_CELL)) {
    return { ok: false, code: "row_too_long" };
  }
  return { ok: true, entry: [english, pos, zomi, category] };
}

/** Loads the published dataset payload as a parsed entries array. */
async function loadPublishedDataset(
  db: ZomiDB
): Promise<{ version: number; entries: string[][] } | null> {
  const { data } = await db.client
    .from("dictionary_dataset")
    .select("version, payload")
    .eq("id", "latest")
    .maybeSingle();
  const row = (data ?? null) as { version?: number; payload?: unknown } | null;
  if (!row || !row.payload) return null;
  const parsed =
    typeof row.payload === "string"
      ? (JSON.parse(row.payload) as { entries?: unknown })
      : (row.payload as { entries?: unknown });
  if (!Array.isArray(parsed.entries)) return null;
  const entries = parsed.entries.map((entry: unknown) =>
    Array.isArray(entry) ? entry.map((cell: unknown) => (typeof cell === "string" ? cell : "")) : []
  );
  return { version: Number(row.version ?? 0), entries };
}

/** Persists a mutated dataset as the next version, records it in the version
 *  history and the audit trail (all inside the admin_publish_dictionary RPC).
 *  kind: "upload" | "edit" | "add" | "delete". */
async function saveDatasetVersion(
  db: ZomiDB,
  auth: AuthInfo,
  entries: string[][],
  kind: string,
  note: string,
  fileName: string
): Promise<number> {
  const res = await db.rpc<{ version: number }>("admin_publish_dictionary", {
    p_admin_user_id: auth.userId,
    p_entries: entries,
    p_file_name: fileName,
    p_note: note,
    p_kind: kind,
  });
  return res?.version ?? 0;
}

/** Admin: full published dataset entries (source of truth for entry editing). */
app.get("/admin/dictionary/entries", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  try {
    const dataset = await loadPublishedDataset(guard.db);
    if (!dataset) return c.json({ available: false });
    return c.json({
      available: true,
      version: dataset.version,
      count: dataset.entries.length,
      entries: dataset.entries,
    });
  } catch (err) {
    console.error("[admin] dictionary entries failed", err);
    return c.json({ error: "dictionary_entries_failed" }, 500);
  }
});

/** Admin: version history — every upload and entry mutation, newest first. */
app.get("/admin/dictionary/history", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  try {
    const res = await guard.db.rpc<{ versions: unknown[] }>("admin_dictionary_history", {
      p_admin_user_id: guard.auth.userId,
    });
    return c.json({ versions: res?.versions ?? [] });
  } catch (err) {
    console.error("[admin] dictionary history failed", err);
    return c.json({ error: "dictionary_history_failed" }, 500);
  }
});

/** Admin: add one entry to the published dataset.
 *  Body: { entry: [english, pos, zomi, category] }. */
app.post("/admin/dictionary/entry", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { entry?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const validated = validateEntryRow(body.entry);
  if (!validated.ok) return c.json({ error: validated.code }, 400);

  try {
    const dataset = await loadPublishedDataset(guard.db);
    if (!dataset) return c.json({ error: "dataset_not_published" }, 409);
    if (dataset.entries.some((row) => entryKey(row) === entryKey(validated.entry))) {
      return c.json({ error: "duplicate_entry" }, 409);
    }
    dataset.entries.push(validated.entry);
    const version = await saveDatasetVersion(
      guard.db,
      guard.auth,
      dataset.entries,
      "add",
      `Added "${validated.entry[0]}"`,
      ""
    );
    return c.json({ success: true, version, count: dataset.entries.length });
  } catch (err) {
    console.error("[admin] dictionary entry add failed", err);
    return c.json({ error: "entry_add_failed" }, 500);
  }
});

/** Admin: edit one entry in the published dataset.
 *  Body: { original: [english, pos, zomi], entry: [english, pos, zomi, category] }. */
app.put("/admin/dictionary/entry", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { original?: unknown; entry?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const validated = validateEntryRow(body.entry);
  if (!validated.ok) return c.json({ error: validated.code }, 400);
  if (!Array.isArray(body.original) || body.original.length < 3) {
    return c.json({ error: "invalid_row_format" }, 400);
  }
  const originalKey = entryKey(body.original.map((v) => String(v ?? "")));

  try {
    const dataset = await loadPublishedDataset(guard.db);
    if (!dataset) return c.json({ error: "dataset_not_published" }, 409);
    const index = dataset.entries.findIndex((row) => entryKey(row) === originalKey);
    if (index < 0) return c.json({ error: "entry_not_found" }, 404);
    if (dataset.entries.some((row, i) => i !== index && entryKey(row) === entryKey(validated.entry))) {
      return c.json({ error: "duplicate_entry" }, 409);
    }
    dataset.entries[index] = validated.entry;
    const version = await saveDatasetVersion(
      guard.db,
      guard.auth,
      dataset.entries,
      "edit",
      `Edited "${validated.entry[0]}"`,
      ""
    );
    return c.json({ success: true, version, count: dataset.entries.length });
  } catch (err) {
    console.error("[admin] dictionary entry edit failed", err);
    return c.json({ error: "entry_edit_failed" }, 500);
  }
});

/** Admin: delete one entry from the published dataset.
 *  Body: { original: [english, pos, zomi] }. */
app.delete("/admin/dictionary/entry", async (c) => {
  const guard = await requireStaff(c, "content");
  if (!guard.ok) return guard.response;
  let body: { original?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  if (!Array.isArray(body.original) || body.original.length < 3) {
    return c.json({ error: "invalid_row_format" }, 400);
  }
  const originalKey = entryKey(body.original.map((v) => String(v ?? "")));

  try {
    const dataset = await loadPublishedDataset(guard.db);
    if (!dataset) return c.json({ error: "dataset_not_published" }, 409);
    const index = dataset.entries.findIndex((row) => entryKey(row) === originalKey);
    if (index < 0) return c.json({ error: "entry_not_found" }, 404);
    if (dataset.entries.length <= 1) return c.json({ error: "last_entry" }, 409);
    const removed = dataset.entries[index];
    dataset.entries.splice(index, 1);
    const version = await saveDatasetVersion(
      guard.db,
      guard.auth,
      dataset.entries,
      "delete",
      `Deleted "${removed[0]}"`,
      ""
    );
    return c.json({ success: true, version, count: dataset.entries.length });
  } catch (err) {
    console.error("[admin] dictionary entry delete failed", err);
    return c.json({ error: "entry_delete_failed" }, 500);
  }
});

/** Admin: central audit log — recent admin actions across the portal. */
app.get("/admin/audit-log", async (c) => {
  const guard = await requireStaff(c, "super");
  if (!guard.ok) return guard.response;
  try {
    const res = await guard.db.rpc<{ events: unknown[] }>("admin_audit_log", {
      p_admin_user_id: guard.auth.userId,
    });
    return c.json({ events: res?.events ?? [] });
  } catch (err) {
    console.error("[admin] audit log failed", err);
    return c.json({ error: "audit_log_failed" }, 500);
  }
});

/** Public: latest published dictionary dataset, so app builds can pick up
 *  updates published from the admin dashboard without re-importing by hand.
 *  Also used by the apps at startup to refresh their local dictionary cache. */
/** Parses {"examples":[{"english","zomi"}]} out of raw model output. */
function parseEntryExamples(raw: string): { english: string; zomi: string }[] {
  const s = stripFences(raw).trim();
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start === -1 || end <= start) return [];
  try {
    const parsed = JSON.parse(s.slice(start, end + 1)) as { examples?: unknown };
    if (!Array.isArray(parsed.examples)) return [];
    const out: { english: string; zomi: string }[] = [];
    for (const item of parsed.examples) {
      if (!item || typeof item !== "object") continue;
      const english = String((item as Record<string, unknown>).english ?? "").trim().slice(0, 300);
      const zomi = String((item as Record<string, unknown>).zomi ?? "").trim().slice(0, 300);
      if (english && zomi) out.push({ english, zomi });
    }
    return out.slice(0, 4);
  } catch {
    return [];
  }
}

/**
 * Dictionary entry examples (POST). Returns two beginner-friendly example
 * sentences (English + Zomi) for a verified entry, generated by the same
 * Gemini model chain used for translation. Guests are blocked once their
 * anonymous free-tier word allowance is exhausted, but viewing examples
 * does not draw the allowance down.
 */
app.post("/dictionary/examples", async (c) => {
  let body: { english?: string; zomi?: string; pos?: string; anonymousId?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }

  const english = (body.english ?? "").trim().slice(0, 200);
  const zomi = (body.zomi ?? "").trim().slice(0, 200);
  const pos = (body.pos ?? "").trim().slice(0, 100);
  if (!english || !zomi) return c.json({ error: "missing_entry" }, 400);
  if (!aiProxyConfigured() && !geminiConfigured()) {
    return c.json({ error: "ai_unavailable" }, 500);
  }

  const auth = await authFromRequest(c.req.header("authorization"));
  const anonymousId =
    (body.anonymousId ?? "").trim() ||
    (c.req.header("x-anonymous-id") ?? "").trim() ||
    "anonymous";
  if (!auth) {
    try {
      const db = await getDB();
      const wordsUsed = await anonymousWordsUsed(db, anonymousId);
      if (wordsUsed >= FREE_WORD_LIMIT) {
        return c.json(
          { error: "word_limit_reached", wordsUsed, wordLimit: FREE_WORD_LIMIT },
          401
        );
      }
    } catch {
      // Quota store unavailable — fail open rather than blocking examples.
    }
  }

  const modelNames = await translationModelChain();
  type Attempt = {
    model: string;
    run: (req: ChatRequest) => Promise<string>;
  };
  const attempts: Attempt[] = [];
  if (geminiConfigured()) {
    for (const m of modelNames) attempts.push({ model: m, run: chatCompletionDirect });
  }
  if (aiProxyConfigured()) {
    for (const m of modelNames) attempts.push({ model: `google/${m}`, run: chatCompletion });
  }
  const messages = [
    { role: "system" as const, content: ENTRY_EXAMPLES_SYSTEM_INSTRUCTION },
    { role: "user" as const, content: buildEntryExamplesPrompt(english, zomi, pos) },
  ];

  for (const { model, run } of attempts) {
    try {
      const raw = await run({ model, maxTokens: 1024, messages });
      const examples = parseEntryExamples(raw);
      if (examples.length > 0) return c.json({ examples, model });
    } catch (err) {
      console.warn(`[examples] model ${model} failed`, err);
    }
  }
  return c.json({ error: "ai_unavailable" }, 502);
});

app.get("/dictionary/latest", async (c) => {
  try {
    const db = await getDB();
    const { data } = await db.client
      .from("dictionary_dataset")
      .select("version, count, updated_at, payload")
      .eq("id", "latest")
      .maybeSingle();
    const row = (data ?? null) as Record<string, unknown> | null;
    if (!row) return c.json({ available: false });
    return c.json({
      available: true,
      version: Number(row.version ?? 0),
      count: Number(row.count ?? 0),
      updatedAt: String(row.updated_at ?? ""),
      payload: row.payload ? JSON.stringify(row.payload) : "",
    });
  } catch (err) {
    console.error("[public] dictionary latest failed", err);
    return c.json({ available: false });
  }
});

export default app;
