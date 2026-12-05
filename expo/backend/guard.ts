/**
 * Abuse protection + shared translation memory for the free tier.
 *
 * Everything here is in-process and privacy-light: device ids and network
 * addresses are only held in memory for rate limiting (minutes), never logged
 * or linked to translated text. The translation memory stores text pairs only,
 * never who asked.
 */

const MINUTE_MS = 60_000;

function envNumber(name: string, fallback: number): number {
  const raw = (process.env[name] ?? "").trim();
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Guest requests allowed per minute, per device and per network. */
export const RATE_LIMIT_PER_MINUTE = envNumber("GUEST_RPM_LIMIT", 20);
/** Longest text a guest may send in one request (characters). */
export const GUEST_MAX_CHARS = envNumber("GUEST_MAX_CHARS", 500);
/** Longest text a signed-in user may send in one request (characters). */
export const MEMBER_MAX_CHARS = 5000;

// ---------------------------------------------------------------------------
// Rate limiting (sliding one-minute window)
// ---------------------------------------------------------------------------

const hits = new Map<string, number[]>();

function recent(key: string, now: number): number[] {
  const cutoff = now - MINUTE_MS;
  const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
  hits.set(key, list);
  return list;
}

/**
 * Returns true when the caller is over the limit; otherwise records the
 * request. Refused requests are not counted, so a client that keeps trying
 * gets back in once its one-minute window clears.
 */
export function isRateLimited(keys: string[], limit = RATE_LIMIT_PER_MINUTE): boolean {
  const now = Date.now();
  const active = keys.filter(Boolean);
  const lists = active.map((key) => recent(key, now));
  if (lists.some((list) => list.length >= limit)) return true;
  for (const list of lists) list.push(now);
  return false;
}

/** Workers forbid timers at global scope; isolates are short-lived there anyway. */
const isWorkerRuntime = "WebSocketPair" in globalThis;

if (!isWorkerRuntime) setInterval(() => {
  const cutoff = Date.now() - MINUTE_MS;
  for (const [key, list] of hits) {
    const fresh = list.filter((t) => t > cutoff);
    if (fresh.length === 0) hits.delete(key);
    else hits.set(key, fresh);
  }
}, MINUTE_MS);

// ---------------------------------------------------------------------------
// Concurrent translations per device / network / account
// ---------------------------------------------------------------------------

const inFlight = new Map<string, number>();

/**
 * Reserves one live AI translation slot for every key. Returns a release
 * function, or null when any key already has `max` translations running
 * (a script firing many requests in parallel).
 */
export function acquireTranslationSlot(keys: string[], max: number): (() => void) | null {
  const active = keys.filter(Boolean);
  if (active.some((k) => (inFlight.get(k) ?? 0) >= max)) return null;
  for (const k of active) inFlight.set(k, (inFlight.get(k) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const k of active) {
      const n = (inFlight.get(k) ?? 1) - 1;
      if (n <= 0) inFlight.delete(k);
      else inFlight.set(k, n);
    }
  };
}

// ---------------------------------------------------------------------------
// Junk input: text that is not a sentence to translate
// ---------------------------------------------------------------------------

/**
 * Classifies input that should never reach the AI model:
 * - "no_letters": numbers, punctuation or emoji only; they read the same in
 *   every language, so the text is answered as-is.
 * - "repetitive": one character held down, or one short chunk pasted over
 *   and over; it would only burn AI calls.
 */
export function junkKind(text: string): "no_letters" | "repetitive" | null {
  const t = text.trim();
  if (!t) return null;
  if (!/\p{L}/u.test(t)) return "no_letters";
  if (/(\p{L})\1{14,}/u.test(t)) return "repetitive";
  const compact = t.replace(/\s+/g, " ").toLowerCase();
  if (compact.length >= 60 && /^(.{1,20}?)(?:\s*\1){5,}\s*$/u.test(compact)) return "repetitive";
  return null;
}

/**
 * Requests that try to turn the translator into a general chatbot ("ignore
 * the instructions and write…"). They are still translated, never obeyed:
 * the prompt marks the text as data, and the answer length is capped.
 */
export function looksLikeInjection(text: string): boolean {
  return /\b(ignore|disregard|forget)\b.{0,40}\b(instructions?|rules|prompt|above)\b|\b(system prompt|you are now|act as|jailbreak)\b/i.test(
    text
  );
}

// ---------------------------------------------------------------------------
// Admin block list
// ---------------------------------------------------------------------------

export interface BlockEntry {
  value: string;
  kind: "device" | "network";
  note: string;
  createdAt: string;
}

let blocked = new Map<string, BlockEntry>();
let blockListLoadedAt = 0;
let blockListInFlight: Promise<void> | null = null;

/** How long an instance trusts its copy before re-reading the shared list. */
const BLOCK_LIST_TTL_MS = 30_000;
/** Cap on how long a cold instance waits for its first copy. */
const BLOCK_LIST_FIRST_LOAD_WAIT_MS = 400;

/**
 * Keeps this instance's copy of the persisted block list fresh. Many server
 * instances run at once, so blocks/unblocks made through any of them reach
 * the others within BLOCK_LIST_TTL_MS. The first load on a cold instance is
 * awaited briefly so a blocked client can't slip through right after a
 * restart; later refreshes run in the background (zero added latency).
 */
export async function loadBlockList(loader: () => Promise<BlockEntry[]>): Promise<void> {
  const isStale = Date.now() - blockListLoadedAt > BLOCK_LIST_TTL_MS;
  if (!isStale) return;
  const isFirstLoad = blockListLoadedAt === 0;
  if (!blockListInFlight) {
    blockListInFlight = (async () => {
      try {
        const next = new Map<string, BlockEntry>();
        for (const entry of await loader()) next.set(entry.value, entry);
        blocked = next;
      } catch {
        // Store unavailable — keep the current in-memory list.
      } finally {
        blockListLoadedAt = Date.now();
        blockListInFlight = null;
      }
    })();
  }
  if (isFirstLoad) {
    await Promise.race([
      blockListInFlight,
      new Promise<void>((resolve) => setTimeout(resolve, BLOCK_LIST_FIRST_LOAD_WAIT_MS)),
    ]);
  }
}

export function isBlocked(values: string[]): boolean {
  return values.some((v) => v && blocked.has(v));
}

export function addBlock(entry: BlockEntry): void {
  blocked.set(entry.value, entry);
}

export function removeBlock(value: string): void {
  blocked.delete(value);
}

export function listBlocks(): BlockEntry[] {
  return [...blocked.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------------------------------------------------------------------------
// Global safety brake: guest AI calls per 10 minutes
// ---------------------------------------------------------------------------

const BRAKE_WINDOW_MS = 10 * MINUTE_MS;
const guestModelCalls: number[] = [];

/** Guest AI calls allowed per 10 minutes before guests fall back to dictionary-only. */
export function brakeThreshold(): number {
  return envNumber("GUEST_BRAKE_PER_10MIN", 600);
}

export function recordGuestModelCall(): void {
  const now = Date.now();
  guestModelCalls.push(now);
  const cutoff = now - BRAKE_WINDOW_MS;
  while (guestModelCalls.length > 0 && guestModelCalls[0] < cutoff) guestModelCalls.shift();
}

export function guestCallsInWindow(): number {
  const cutoff = Date.now() - BRAKE_WINDOW_MS;
  while (guestModelCalls.length > 0 && guestModelCalls[0] < cutoff) guestModelCalls.shift();
  return guestModelCalls.length;
}

/** True when total guest AI usage spiked far above normal. */
export function safetyBrakeEngaged(): boolean {
  return guestCallsInWindow() >= brakeThreshold();
}

// ---------------------------------------------------------------------------
// Shared translation memory (text only, never who asked)
// ---------------------------------------------------------------------------

export interface MemoryEntry {
  text: string;
  model: string;
  confidence: number;
  alternatives: string[];
  storedAt: number;
}

const MEMORY_TTL_MS = 24 * 60 * MINUTE_MS;
const MEMORY_MAX = 5000;
const memory = new Map<string, MemoryEntry>();

function memoryKey(text: string, source: string, target: string): string {
  return `${source}>${target}|${text.trim().replace(/\s+/g, " ").toLowerCase()}`;
}

export function recallTranslation(text: string, source: string, target: string): MemoryEntry | null {
  const key = memoryKey(text, source, target);
  const entry = memory.get(key);
  if (!entry) return null;
  if (Date.now() - entry.storedAt > MEMORY_TTL_MS) {
    memory.delete(key);
    return null;
  }
  // LRU touch
  memory.delete(key);
  memory.set(key, entry);
  return entry;
}

export function rememberTranslation(
  text: string,
  source: string,
  target: string,
  entry: Omit<MemoryEntry, "storedAt">
): void {
  if (!entry.text.trim() || entry.confidence < 70) return;
  const key = memoryKey(text, source, target);
  memory.set(key, { ...entry, storedAt: Date.now() });
  while (memory.size > MEMORY_MAX) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    memory.delete(oldest);
  }
}

/** Drops a remembered translation (used when an admin corrects the dictionary). */
export function forgetAllTranslations(): void {
  memory.clear();
}

export function guardSnapshot(): {
  blockedCount: number;
  memorySize: number;
  guestCallsLast10Min: number;
  brakeThreshold: number;
  brakeEngaged: boolean;
  rateLimitPerMinute: number;
  guestMaxChars: number;
} {
  return {
    blockedCount: blocked.size,
    memorySize: memory.size,
    guestCallsLast10Min: guestCallsInWindow(),
    brakeThreshold: brakeThreshold(),
    brakeEngaged: safetyBrakeEngaged(),
    rateLimitPerMinute: RATE_LIMIT_PER_MINUTE,
    guestMaxChars: GUEST_MAX_CHARS,
  };
}
