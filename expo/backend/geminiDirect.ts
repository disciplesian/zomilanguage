/**
 * Direct Gemini API access (generativelanguage.googleapis.com) using the
 * project's GEMINI_API_KEY. Preferred provider when the key is configured;
 * the Rork AI proxy (./aiProxy.ts) serves as fallback.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  /** Optional caller-side cancellation signal (streaming client disconnects). */
  signal?: AbortSignal;
  /**
   * "deep" turns on full reasoning for accuracy-critical work (Zomi
   * sentences). Default keeps Flash thinking off for speed.
   */
  thinking?: "off" | "deep";
}

/** Reasoning budget for accuracy-critical translations. */
export const DEEP_THINKING_BUDGET = 4096;

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Aggregate usage event emitted for every model call (no user data). */
export interface GeminiUsageEvent {
  provider: "gemini" | "proxy";
  model: string;
  promptTokens: number;
  outputTokens: number;
  ok: boolean;
}

type UsageListener = (event: GeminiUsageEvent) => void;
let usageListener: UsageListener | null = null;

/** Registers the aggregate usage sink (wired by ./usage.ts at startup). */
export function setGeminiUsageListener(fn: UsageListener | null): void {
  usageListener = fn;
}

/** Reports usage; monitoring must never break a live translation. */
export function reportUsage(event: GeminiUsageEvent): void {
  try {
    usageListener?.(event);
  } catch {
    // ignore sink errors
  }
}

interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

function apiKey(): string {
  return (process.env.GEMINI_API_KEY ?? "").trim();
}

/** True when a Gemini API key is present. */
export function geminiConfigured(): boolean {
  return apiKey().length > 0;
}

interface GeminiPayload {
  systemInstruction?: { parts: { text: string }[] };
  contents: { role: string; parts: { text: string }[] }[];
  // NOTE: sampling params (temperature/top_p/top_k) were deprecated by the
  // Gemini API in July 2026 and are intentionally not sent.
  generationConfig: {
    maxOutputTokens: number;
    thinkingConfig?: { thinkingBudget: number };
  };
}

/**
 * Gemini 2.5+ Flash models think by default, which adds seconds of latency
 * before the first translation token. Interactive translation doesn't need
 * deep reasoning — the specialist prompt already encodes the expertise — so
 * thinking is disabled for Flash-class models. Pro models require a minimum
 * budget, so they keep their default behavior.
 */
function thinkingOffFor(model: string): { thinkingConfig: { thinkingBudget: number } } | null {
  return /flash/i.test(model) && /^gemini-(2\.5|[3-9])/.test(model)
    ? { thinkingConfig: { thinkingBudget: 0 } }
    : null;
}

function toPayload(req: ChatRequest): GeminiPayload {
  const system = req.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const contents = req.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role === "assistant" ? "model" : m.role, parts: [{ text: m.content }] }));
  const deep = req.thinking === "deep";
  // Thinking tokens count against maxOutputTokens: reserve room for them so
  // the answer itself is never cut off.
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: {
      maxOutputTokens: (req.maxTokens ?? 8192) + (deep ? DEEP_THINKING_BUDGET : 0),
      ...(deep
        ? { thinkingConfig: { thinkingBudget: DEEP_THINKING_BUDGET } }
        : (thinkingOffFor(req.model) ?? {})),
    },
  };
}

/** Extracts the text of a stream frame (`{"candidates":[{"content":{"parts":[...]}}]}`). */
function frameText(frame: unknown): string {
  const f = frame as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const parts = f.candidates?.[0]?.content?.parts ?? [];
  return parts.map((p) => p.text ?? "").join("");
}

async function proxyError(res: Response): Promise<Error> {
  const text = await res.text().catch(() => "");
  return new Error(`Gemini error ${res.status}: ${text.slice(0, 300)}`);
}

/** Request-scoped abort signal: the caller's timeout plus any extra signal. */
function callSignal(req: ChatRequest): AbortSignal {
  return req.signal ? AbortSignal.any([req.signal, AbortSignal.timeout(MODEL_CALL_TIMEOUT_MS)]) : AbortSignal.timeout(MODEL_CALL_TIMEOUT_MS);
}

/**
 * Static fallback model chain, used until the ListModels auto-discovery below
 * completes and whenever it is unavailable. Fast first: the newest Flash
 * generation leads because it returns translations several times faster than
 * the Pro/thinking class with near-Pro translation quality; Pro stays in the
 * chain as an upgrade attempt, not the default wait.
 */
export const FALLBACK_TRANSLATION_MODELS: readonly string[] = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.7-flash",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
];

/**
 * Only stable, versioned Gemini releases serve translation:
 * `gemini-3.8-flash`, `gemini-4-flash`, `gemini-3.1-pro`. Codename builds
 * (`gemini-4-neon`), `-latest` aliases, previews, lite, omni and experimental
 * models are excluded: in benchmarks they answered 3-6x slower or empty.
 */
const STABLE_MODEL = /^gemini-\d+(?:\.\d+)?-(flash|pro)$/;

// ---------------------------------------------------------------------------
// Observed speed: time to first token per model (exponential moving average),
// used to pick the fastest backup when the primary model is slow.
// ---------------------------------------------------------------------------

const KNOWN_FIRST_TOKEN_MS: Record<string, number> = {
  "gemini-3.8-flash": 1600,
  "gemini-3.6-flash": 1000,
  "gemini-3.7-flash": 2500,
  "gemini-3.5-flash": 1800,
  "gemini-2.5-flash": 2000,
};
const observedFirstTokenMs = new Map<string, number>();

export function recordFirstTokenLatency(model: string, ms: number): void {
  const id = model.replace(/^google\//, "");
  const prev = observedFirstTokenMs.get(id) ?? KNOWN_FIRST_TOKEN_MS[id];
  observedFirstTokenMs.set(id, prev === undefined ? ms : Math.round(prev * 0.7 + ms * 0.3));
}

/** A model that failed or timed out counts as slow for a while. */
export function recordModelFailure(model: string): void {
  recordFirstTokenLatency(model, 8000);
}

function expectedFirstTokenMs(model: string): number {
  return observedFirstTokenMs.get(model) ?? KNOWN_FIRST_TOKEN_MS[model] ?? 2500;
}

/**
 * Accuracy first, speed as the tiebreak: the newest stable Flash always leads,
 * and the remaining models are ordered by how fast they have actually been
 * answering, so the hedged backup is the quickest good model.
 */
export function orderForTranslation(models: string[]): string[] {
  const stable = models.filter((m) => STABLE_MODEL.test(m));
  const list = stable.length > 0 ? stable : models;
  if (list.length <= 1) return list;
  const [primary, ...rest] = list;
  const flashes = rest.filter((m) => /-flash$/.test(m)).sort((a, b) => expectedFirstTokenMs(a) - expectedFirstTokenMs(b));
  const others = rest.filter((m) => !/-flash$/.test(m));
  return [primary, ...flashes, ...others];
}

/** Hard ceiling on a single model call, so one hung request never stalls the SSE stream. */
const MODEL_CALL_TIMEOUT_MS = 60_000;

/** Auto-discovery must resolve almost instantly or we proceed with the cached/static chain. */
const DISCOVERY_TIMEOUT_MS = 3_000;

/** Lists every model this API key can call that supports generateContent. */
async function listAvailableModels(): Promise<string[]> {
  const res = await fetch(`${API_BASE}/models?pageSize=1000`, {
    headers: { "x-goog-api-key": apiKey() },
    // Discovery must never delay a live translation — bail out fast instead.
    signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS),
  });
  if (!res.ok) throw await proxyError(res);
  const payload = (await res.json()) as {
    models?: { name?: string; supportedGenerationMethods?: string[] }[];
  };
  return (payload.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
    .map((m) => (m.name ?? "").replace(/^models\//, ""))
    .filter((name) => STABLE_MODEL.test(name));
}

/**
 * Ranks discovered chat models for interactive translation — speed matters as
 * much as accuracy, so the NEWEST generation always wins its tier and Flash
 * outranks Pro (Pro/thinking models add many seconds of latency). Within the
 * newest generation the order is Flash → Pro → Flash-Lite; experimental,
 * deprecated, and preview/thinking builds sink below their stable siblings.
 */
function rankModels(models: string[]): string[] {
  const score = (id: string): number => {
    const version = Math.round(Number(id.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0) * 10);
    // Within one generation: Flash first (fast + high quality), Pro second
    // (accurate but slow), Flash-Lite last (fast but weakest).
    // Flash leads every Pro: Pro adds seconds of latency to each translation.
    const tier = /-flash$/.test(id) ? 100_000 : 0;
    return tier + version * 100;
  };
  return [...models].sort((a, b) => score(b) - score(a));
}

const MODEL_LIST_TTL_MS = 60 * 60 * 1000; // re-discover hourly
let modelListCache: { models: string[]; fetchedAt: number } | null = null;
/** Every stable model the key can call, newest first (Pro included). */
let allStableModels: string[] = [];

function generation(id: string): number {
  return Number(id.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
}

/**
 * The most accurate model for Zomi sentences: the newest stable Pro release,
 * or the newest Flash when no Pro is available. Used with deep thinking.
 */
export async function accurateTranslationModel(): Promise<string> {
  const chain = await discoveredModelChain();
  const pros = allStableModels.filter((m) => /-pro$/.test(m)).sort((a, b) => generation(b) - generation(a));
  const newestFlash = [...chain].filter((m) => /-flash$/.test(m)).sort((a, b) => generation(b) - generation(a))[0];
  return pros[0] ?? newestFlash ?? FALLBACK_TRANSLATION_MODELS[0];
}
let modelListPromise: Promise<string[]> | null = null;

/**
 * The translation model chain, kept up to date automatically: the live model
 * list is fetched from the Gemini ListModels endpoint and cached for an hour,
 * so newly released models are picked up without a code change.
 *
 * Stale-while-revalidate: discovery NEVER blocks a live translation. A cold
 * instance answers instantly with the pinned fast chain and refreshes in the
 * background, so the first request pays zero discovery latency.
 */
export async function translationModelChain(): Promise<string[]> {
  return orderForTranslation(await discoveredModelChain());
}

async function discoveredModelChain(): Promise<string[]> {
  if (modelListCache && Date.now() - modelListCache.fetchedAt < MODEL_LIST_TTL_MS) {
    return modelListCache.models;
  }
  if (!modelListPromise) {
    modelListPromise = (async () => {
      try {
        const all = rankModels(await listAvailableModels());
        allStableModels = all;
        const ranked = all.slice(0, 4);
        if (ranked.length > 0) {
          modelListCache = { models: ranked, fetchedAt: Date.now() };
          return ranked;
        }
      } catch (err) {
        console.warn("[gemini] model auto-discovery failed, using known chain", err);
      } finally {
        modelListPromise = null;
      }
      // Stale-if-error: an outdated cached chain beats an unnecessary round trip.
      if (modelListCache) return modelListCache.models;
      return [...FALLBACK_TRANSLATION_MODELS];
    })();
  }
  if (modelListCache) return modelListCache.models;
  return [...FALLBACK_TRANSLATION_MODELS];
}

/** Non-streaming completion. Returns the assistant text. */
export async function chatCompletionDirect(req: ChatRequest): Promise<string> {
  const res = await fetch(`${API_BASE}/models/${req.model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey(), "Content-Type": "application/json" },
    body: JSON.stringify(toPayload(req)),
    signal: callSignal(req),
  });
  if (!res.ok) {
    reportUsage({ provider: "gemini", model: req.model, promptTokens: 0, outputTokens: 0, ok: false });
    throw await proxyError(res);
  }
  const payload = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    usageMetadata?: GeminiUsageMetadata;
  };
  const content = (payload.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("");
  if (!content.trim()) {
    reportUsage({ provider: "gemini", model: req.model, promptTokens: 0, outputTokens: 0, ok: false });
    throw new Error("Empty completion from Gemini");
  }
  const usage = payload.usageMetadata;
  reportUsage({
    provider: "gemini",
    model: req.model,
    promptTokens: usage?.promptTokenCount ?? 0,
    outputTokens: usage?.candidatesTokenCount ?? 0,
    ok: true,
  });
  return content;
}

/**
 * Streaming completion via SSE. Invokes `onDelta` for each text piece as it
 * arrives and resolves with the full text once the stream ends.
 */
export async function streamChatCompletionDirect(
  req: ChatRequest,
  onDelta: (piece: string) => void | Promise<void>
): Promise<string> {
  const res = await fetch(`${API_BASE}/models/${req.model}:streamGenerateContent?alt=sse`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey(), "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(toPayload(req)),
    signal: callSignal(req),
  });
  if (!res.ok || !res.body) {
    reportUsage({ provider: "gemini", model: req.model, promptTokens: 0, outputTokens: 0, ok: false });
    throw await proxyError(res);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  // Holder object: the assignment happens inside a closure, which would
  // otherwise be narrowed away by control-flow analysis at the read site.
  const usageRef: { value: GeminiUsageMetadata | null } = { value: null };

  const handleLine = async (line: string): Promise<void> => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return; // ignore malformed frames
    }
    const frame = parsed as { usageMetadata?: GeminiUsageMetadata };
    // Gemini reports final counts on the last frame; keep the freshest.
    if (frame.usageMetadata) usageRef.value = frame.usageMetadata;
    const piece = frameText(parsed);
    if (piece) {
      full += piece;
      await onDelta(piece);
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      await handleLine(line);
    }
  }
  if (buffer.trim()) await handleLine(buffer);

  if (!full.trim()) {
    reportUsage({ provider: "gemini", model: req.model, promptTokens: 0, outputTokens: 0, ok: false });
    throw new Error("Empty stream from Gemini");
  }
  reportUsage({
    provider: "gemini",
    model: req.model,
    promptTokens: usageRef.value?.promptTokenCount ?? 0,
    outputTokens: usageRef.value?.candidatesTokenCount ?? 0,
    ok: true,
  });
  return full;
}

/** Reading a whole PDF can take a while: allow more time than a translation. */
const READ_FILE_TIMEOUT_MS = 100_000;

const READ_FILE_INSTRUCTION =
  "Transcribe every word of text in this file exactly as written, in reading order. " +
  "Keep the original language and spelling, including Zomi tone marks and accents. Do not translate, summarise, correct or comment. " +
  "Separate paragraphs, headings and list items with one blank line. Skip page numbers, running headers and footers. " +
  "If there is no readable text, answer with exactly: NO_TEXT";

const TRANSCRIBE_TIMEOUT_MS = 45_000;

function transcribeInstruction(language: "english" | "zomi"): string {
  const lang =
    language === "zomi"
      ? "Zomi (Tedim Chin, Kuki-Chin family, Latin script). Use standard Zomi spelling as in the Tedim Bible and dictionary, for example: Na dam maw? Ka lungdam hi."
      : "English.";
  return (
    `Transcribe this short spoken recording. The speaker is talking in ${lang} ` +
    "Write exactly what is said, in that language, with normal punctuation. Do not translate, summarise, answer or comment. " +
    "If there is no clear speech, answer with exactly: NO_SPEECH"
  );
}

/** Transcribes a short voice recording (base64) with a Flash model. Answers "" when nothing was said. */
export async function transcribeAudio(mimeType: string, data: string, language: "english" | "zomi"): Promise<string> {
  if (!geminiConfigured()) throw new Error("Gemini is not configured");
  const models = (await translationModelChain()).filter((m) => /-flash$/.test(m)).slice(0, 2);
  let lastError: unknown = null;
  for (const model of models.length ? models : [...FALLBACK_TRANSLATION_MODELS].slice(0, 2)) {
    try {
      const res = await fetch(`${API_BASE}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey(), "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inline_data: { mime_type: mimeType, data } }, { text: transcribeInstruction(language) }] }],
          generationConfig: { maxOutputTokens: 2_000, temperature: 0, ...(thinkingOffFor(model) ?? {}) },
        }),
        signal: AbortSignal.timeout(TRANSCRIBE_TIMEOUT_MS),
      });
      if (!res.ok) {
        reportUsage({ provider: "gemini", model, promptTokens: 0, outputTokens: 0, ok: false });
        throw await proxyError(res);
      }
      const payload = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: GeminiUsageMetadata;
      };
      const text = (payload.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      reportUsage({
        provider: "gemini",
        model,
        promptTokens: payload.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
        ok: true,
      });
      return /^NO_SPEECH\.?$/i.test(text) ? "" : text;
    } catch (err) {
      lastError = err;
      recordModelFailure(model);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Could not transcribe the recording");
}

/**
 * Reads the text out of a PDF or a photo (base64) with a Flash model. Tries the
 * translation chain in order and answers "" when the file has no text.
 */
export async function readFileText(mimeType: string, data: string): Promise<string> {
  if (!geminiConfigured()) throw new Error("Gemini is not configured");
  const models = (await translationModelChain()).filter((m) => /-flash$/.test(m)).slice(0, 2);
  let lastError: unknown = null;
  for (const model of models.length ? models : [...FALLBACK_TRANSLATION_MODELS].slice(0, 2)) {
    try {
      const res = await fetch(`${API_BASE}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey(), "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ inline_data: { mime_type: mimeType, data } }, { text: READ_FILE_INSTRUCTION }] }],
          generationConfig: { maxOutputTokens: 32_000, ...(thinkingOffFor(model) ?? {}) },
        }),
        signal: AbortSignal.timeout(READ_FILE_TIMEOUT_MS),
      });
      if (!res.ok) {
        reportUsage({ provider: "gemini", model, promptTokens: 0, outputTokens: 0, ok: false });
        throw await proxyError(res);
      }
      const payload = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
        usageMetadata?: GeminiUsageMetadata;
      };
      const text = (payload.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      reportUsage({
        provider: "gemini",
        model,
        promptTokens: payload.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: payload.usageMetadata?.candidatesTokenCount ?? 0,
        ok: true,
      });
      return text === "NO_TEXT" ? "" : text;
    } catch (err) {
      lastError = err;
      recordModelFailure(model);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Could not read the file");
}
