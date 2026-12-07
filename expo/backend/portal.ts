import type { ZomiDB } from "./db/client";

/**
 * Shared portal auth + user management for the Zomi Language Portal.
 * Used by both the Hono REST endpoints and the tRPC translation route.
 * All persistence goes through secret-guarded SECURITY DEFINER RPCs.
 */

/** Free tier: AI-translated words a guest device may use per day (resets daily, UTC). */
export const FREE_WORD_LIMIT = 1000;

/** Daily quota key: the counter resets every UTC day without any schema change. */
function dailyKey(anonymousId: string): string {
  return `${anonymousId}@${new Date().toISOString().slice(0, 10)}`;
}

/** Splits text into words the same way on every quota check. */
export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Words translated so far by an anonymous visitor (0 when unknown). */
export async function anonymousWordsUsed(db: ZomiDB, anonymousId: string): Promise<number> {
  try {
    const words = await db.rpc<number>("get_anonymous_words", {
      p_anonymous_id: dailyKey(anonymousId),
    });
    return Math.max(0, Number(words ?? 0));
  } catch {
    return 0;
  }
}

/**
 * Adds `words` to a guest device's daily counter and returns the new
 * total. Failures are non-fatal — quota tracking must never break a translation.
 */
export async function recordAnonymousWords(
  db: ZomiDB,
  anonymousId: string,
  words: number
): Promise<number> {
  if (words <= 0) return anonymousWordsUsed(db, anonymousId);
  try {
    const total = await db.rpc<number>("increment_anonymous_words", {
      p_anonymous_id: dailyKey(anonymousId),
      p_words: words,
    });
    return Math.max(0, Number(total ?? 0));
  } catch (err) {
    console.warn("[portal] anonymous usage update failed:", err);
    return 0;
  }
}

export interface AuthInfo {
  userId: string;
  email: string;
  name: string;
  /** When the person last actually signed in (seconds), from the token's `amr`. */
  signedInAt: number | null;
}

export type PortalRole = "user" | "viewer" | "moderator" | "editor" | "admin" | "superadmin";

/** What each role may do. Mirrors zomi_can() in backend/sql/roles.sql. */
export type Capability = "view" | "content" | "moderate" | "manage" | "super";

const ROLE_CAPS: Record<PortalRole, Capability[]> = {
  user: [],
  viewer: ["view"],
  moderator: ["view", "moderate"],
  editor: ["view", "content"],
  admin: ["view", "content", "moderate", "manage"],
  superadmin: ["view", "content", "moderate", "manage", "super"],
};

export function capabilitiesFor(role: string): Capability[] {
  return ROLE_CAPS[role as PortalRole] ?? [];
}

export function roleCan(role: string, cap: Capability): boolean {
  return capabilitiesFor(role).includes(cap);
}

/** The permanent super admin. Granted only through a confirmed zomi.net Google sign-in. */
export const SUPER_ADMIN_EMAIL = "sianpu@zomi.net";
const SUPER_ADMIN_DOMAIN = "zomi.net";

/** Sensitive admin actions need a sign-in within this window. */
export const RECENT_SIGN_IN_MS = 7 * 24 * 60 * 60 * 1000;

export function signedInRecently(auth: AuthInfo): boolean {
  // Tokens without amr (older sessions) can't prove it, so they must sign in again.
  if (!auth.signedInAt) return false;
  return Date.now() - auth.signedInAt * 1000 <= RECENT_SIGN_IN_MS;
}

export interface PortalUserRecord {
  userId: string;
  email: string;
  name: string | null;
  role: PortalRole;
  verified: boolean;
  verificationStatus: "none" | "pending" | "approved" | "rejected";
  verificationReason: string;
  requestedAt: string | null;
  createdAt: string;
}

/** Raw portal_users row as returned by Postgres (snake_case columns). */
interface PortalUserRow {
  user_id: string;
  email: string;
  name: string | null;
  role: string;
  verified: boolean;
  verification_status: string;
  verification_reason: string;
  requested_at: string | null;
  created_at: string;
}

function mapUserRow(row: PortalUserRow): PortalUserRecord {
  return {
    userId: String(row.user_id ?? ""),
    email: String(row.email ?? ""),
    name: row.name ?? null,
    role: (row.role as PortalUserRecord["role"]) ?? "user",
    verified: row.verified === true,
    verificationStatus:
      (row.verification_status as PortalUserRecord["verificationStatus"]) ?? "none",
    verificationReason: String(row.verification_reason ?? ""),
    requestedAt: row.requested_at ?? null,
    createdAt: String(row.created_at ?? ""),
  };
}

function supabaseUrl(): string {
  return (
    process.env.SUPABASE_URL ||
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    "https://qozfmfrbjlvmurghgbkb.supabase.co"
  ).replace(/\/+$/, "");
}

interface Jwk {
  kid?: string;
  kty: string;
  alg?: string;
  crv?: string;
  x?: string;
  y?: string;
  n?: string;
  e?: string;
}

let jwksCache: { keys: Jwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 10 * 60 * 1000;

async function loadJwks(force = false): Promise<Jwk[]> {
  if (!force && jwksCache && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys;
  }
  const res = await fetch(`${supabaseUrl()}/auth/v1/.well-known/jwks.json`);
  if (!res.ok) throw new Error(`JWKS fetch failed: ${res.status}`);
  const body = (await res.json()) as { keys?: Jwk[] };
  jwksCache = { keys: Array.isArray(body.keys) ? body.keys : [], fetchedAt: Date.now() };
  return jwksCache.keys;
}

async function verifyWithJwk(
  jwk: Jwk,
  alg: string,
  data: Uint8Array<ArrayBuffer>,
  signature: Uint8Array<ArrayBuffer>
): Promise<boolean> {
  if (alg === "ES256" && jwk.kty === "EC") {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: jwk.crv ?? "P-256", x: jwk.x, y: jwk.y },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
    return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, data);
  }
  if (alg === "RS256" && jwk.kty === "RSA") {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, data);
  }
  return false;
}

function b64UrlDecode(segment: string): string {
  const b64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  return atob(padded);
}

function b64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  const raw = atob(segment.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

interface SupabaseClaims {
  sub?: string;
  email?: string;
  exp?: number;
  iss?: string;
  aud?: string | string[];
  role?: string;
  amr?: { method?: string; timestamp?: number }[];
  user_metadata?: { full_name?: string; name?: string };
}

/**
 * Extracts the signed-in user from a Supabase Auth access token.
 * The token must be signed by one of the project's published signing keys
 * (JWKS), issued by this project's Auth server, meant for signed-in users
 * (aud "authenticated") and not expired. Anything else is treated as a guest.
 */
export async function authFromRequest(header: string | undefined): Promise<AuthInfo | null> {
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  let headerJson: { alg?: string; kid?: string };
  let payload: SupabaseClaims;
  try {
    headerJson = JSON.parse(b64UrlDecode(parts[0]));
    payload = JSON.parse(b64UrlDecode(parts[1]));
  } catch {
    return null;
  }
  const alg = headerJson.alg ?? "";
  if (alg !== "ES256" && alg !== "RS256") return null;
  if (!payload.sub || typeof payload.exp !== "number") return null;
  if (payload.exp * 1000 < Date.now()) return null;
  if (payload.iss !== `${supabaseUrl()}/auth/v1`) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes("authenticated")) return null;
  if (payload.role && payload.role !== "authenticated") return null;

  try {
    const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`) as Uint8Array<ArrayBuffer>;
    const signature = b64UrlToBytes(parts[2]);
    let keys = await loadJwks();
    let jwk = keys.find((k) => k.kid === headerJson.kid);
    if (!jwk) {
      // Keys rotate: refresh once before rejecting an unknown key id.
      keys = await loadJwks(true);
      jwk = keys.find((k) => k.kid === headerJson.kid);
    }
    if (!jwk) return null;
    const ok = await verifyWithJwk(jwk, alg, data, signature);
    if (!ok) return null;
  } catch (err) {
    console.warn("[portal] token verification failed:", err);
    return null;
  }

  const meta = payload.user_metadata ?? {};
  // amr lists how and when the person signed in; token refreshes don't change it.
  const signedInAt = Array.isArray(payload.amr)
    ? payload.amr.reduce<number | null>((latest, entry) => {
        const ts = typeof entry?.timestamp === "number" ? entry.timestamp : null;
        if (ts === null || (entry?.method ?? "") === "token_refresh") return latest;
        return latest === null || ts > latest ? ts : latest;
      }, null)
    : null;
  return {
    signedInAt,
    userId: String(payload.sub),
    email: typeof payload.email === "string" ? payload.email : "",
    name:
      typeof meta.full_name === "string"
        ? meta.full_name
        : typeof meta.name === "string"
          ? meta.name
          : "",
  };
}

interface AuthAdminIdentity {
  provider?: string;
  identity_data?: {
    email?: string;
    email_verified?: boolean;
    custom_claims?: { hd?: string };
  };
}

const superCheckCache = new Map<string, { ok: boolean; at: number }>();
const SUPER_CHECK_TTL_MS = 10 * 60 * 1000;

/**
 * True only when this account has a Google identity for sianpu@zomi.net that
 * Google marked as verified and as part of the zomi.net Workspace (hd claim).
 * Read from the Auth admin API, never from user_metadata, which the user can edit.
 */
export async function isConfirmedSuperAdmin(auth: AuthInfo): Promise<boolean> {
  if (auth.email.trim().toLowerCase() !== SUPER_ADMIN_EMAIL) return false;
  const cached = superCheckCache.get(auth.userId);
  if (cached && Date.now() - cached.at < SUPER_CHECK_TTL_MS) return cached.ok;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return false;
  let ok = false;
  try {
    const res = await fetch(`${supabaseUrl()}/auth/v1/admin/users/${encodeURIComponent(auth.userId)}`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!res.ok) return false;
    const user = (await res.json()) as { email?: string; identities?: AuthAdminIdentity[] };
    const emailMatches = (user.email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL;
    ok =
      emailMatches &&
      (user.identities ?? []).some((identity) => {
        const data = identity.identity_data ?? {};
        return (
          identity.provider === "google" &&
          (data.email ?? "").trim().toLowerCase() === SUPER_ADMIN_EMAIL &&
          data.email_verified === true &&
          (data.custom_claims?.hd ?? "").toLowerCase() === SUPER_ADMIN_DOMAIN
        );
      });
  } catch (err) {
    console.warn("[portal] super admin check failed:", err instanceof Error ? err.message : err);
    return false;
  }
  superCheckCache.set(auth.userId, { ok, at: Date.now() });
  return ok;
}

/**
 * Fetches (or lazily creates) the portal profile for a signed-in user.
 * Everyone starts as "user". The super admin role is granted only after
 * isConfirmedSuperAdmin(); the database also refuses it for any other address.
 */
export async function ensurePortalUser(db: ZomiDB, auth: AuthInfo): Promise<PortalUserRecord> {
  const superVerified = await isConfirmedSuperAdmin(auth);
  const row = await db.rpc<PortalUserRow>("ensure_portal_user", {
    p_user_id: auth.userId,
    p_email: auth.email,
    p_name: auth.name,
    p_super_verified: superVerified,
  });
  if (!row) throw new Error("Failed to load portal user");
  return mapUserRow(row);
}

/** Translation count for a single user (used by /api/portal/me). */
export async function translationCountFor(db: ZomiDB, userId: string): Promise<number> {
  try {
    const count = await db.rpc<number>("count_user_translations", {
      p_user_id: userId,
    });
    return Math.max(0, Number(count ?? 0));
  } catch {
    return 0;
  }
}

/**
 * Persists one completed translation against the signed-in user's account.
 * Failures are non-fatal — logging must never break a translation.
 */
export async function logTranslation(
  db: ZomiDB,
  auth: AuthInfo,
  entry: {
    sourceText: string;
    translatedText: string;
    targetLanguage: string;
    model: string | null;
    confidence: number;
  }
): Promise<void> {
  try {
    await db.rpc("log_translation", {
      p_user_id: auth.userId,
      p_email: auth.email,
      p_name: auth.name,
      p_source_text: entry.sourceText,
      p_translated_text: entry.translatedText,
      p_target_language: entry.targetLanguage,
      p_model: entry.model,
      p_confidence: Math.round(entry.confidence),
      p_word_count: countWords(entry.sourceText),
    });
  } catch (err) {
    console.warn("[portal] translation log failed:", err);
  }
}

/** Full portal profile with usage stats, for the signed-in user. */
export async function portalProfileFor(
  db: ZomiDB,
  auth: AuthInfo
): Promise<PortalUserRecord & { translationCount: number }> {
  const profile = await ensurePortalUser(db, auth);
  const translationCount = await translationCountFor(db, auth.userId);
  return { ...profile, translationCount };
}

/**
 * Permanently deletes a signed-in user's account and all associated data.
 * This is required for App Store guideline 5.1.1(v) account deletion.
 */
export async function deletePortalUser(db: ZomiDB, auth: AuthInfo): Promise<void> {
  await db.rpc("delete_user_data", { p_user_id: auth.userId });
  // Remove the sign-in account itself so the person is fully forgotten.
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY not configured");
  const res = await fetch(
    `${supabaseUrl()}/auth/v1/admin/users/${encodeURIComponent(auth.userId)}`,
    {
      method: "DELETE",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw new Error(`Auth user delete failed: ${res.status}`);
  }
}
