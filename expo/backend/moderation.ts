import type { Context, Hono } from "hono";

import { getDB, type ZomiDB } from "./db/client";
import { isBlocked, isRateLimited } from "./guard";
import { authFromRequest, type AuthInfo, type Capability, type PortalUserRecord } from "./portal";
import { invalidateCorrections, normalizeKey } from "./verifiedEngine";

/**
 * Review queue (word suggestions), feedback inbox, reported translations and
 * announcements. The database (moderation.sql) re-checks every capability and
 * writes the audit log; these routes validate input and map errors.
 */

type Guard =
  | { ok: true; auth: AuthInfo; db: ZomiDB; profile: PortalUserRecord }
  | { ok: false; response: Response };

export interface ModerationDeps {
  requireStaff: (c: Context, cap: Capability, opts?: { recent?: boolean }) => Promise<Guard>;
  sanitizeLanguageCode: (v: unknown) => string;
  ensureBlockListLoaded: () => Promise<void>;
}

const KNOWN_ERRORS = [
  "missing_value",
  "daily_limit",
  "forbidden",
  "not_pending",
  "not_open",
  "not_found",
  "invalid_status",
  "invalid_decision",
  "invalid_platform",
  "invalid_dates",
  "invalid_token",
] as const;

function dbError(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err);
  return KNOWN_ERRORS.find((code) => message.includes(code)) ?? null;
}

function errorResponse(c: Context, err: unknown, fallback: string) {
  const code = dbError(err);
  if (!code) {
    console.error(`[moderation] ${fallback}`, err);
    return c.json({ error: fallback }, 500);
  }
  const status = code === "forbidden" ? 403 : code === "daily_limit" ? 429 : code.startsWith("not_") ? 409 : 400;
  return c.json({ error: code }, status);
}

async function readJson<T>(c: Context): Promise<T | null> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return null;
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isUuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** Who is submitting: a signed-in user, or a guest device / network. */
async function submitter(c: Context, bodyAnonymousId: unknown, deps: ModerationDeps) {
  const auth = await authFromRequest(c.req.header("authorization"));
  const networkId =
    (c.req.header("cf-connecting-ip") ?? "").trim() ||
    (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
  const deviceId = str(bodyAnonymousId, 128) || str(c.req.header("x-anonymous-id"), 128);
  await deps.ensureBlockListLoaded();
  if (!auth && isBlocked([deviceId, networkId])) return { blocked: true as const };
  const id = auth ? auth.userId : deviceId || (networkId ? `net:${networkId}` : "");
  return { blocked: false as const, auth, id };
}

/** Contact form: at most 5 messages an hour per person, and no repeats. */
const CONTACT_PER_HOUR = 5;
const contactHits = new Map<string, { at: number; hash: string }[]>();

function contactCheck(keys: string[], message: string): "ok" | "rate_limited" | "duplicate" {
  const now = Date.now();
  const hash = message.toLowerCase().replace(/\s+/g, " ").trim();
  const active = keys.filter(Boolean);
  for (const key of active) {
    const list = (contactHits.get(key) ?? []).filter((h) => now - h.at < 3_600_000);
    contactHits.set(key, list);
    if (list.length >= CONTACT_PER_HOUR) return "rate_limited";
    if (list.some((h) => h.hash === hash)) return "duplicate";
  }
  for (const key of active) contactHits.get(key)?.push({ at: now, hash });
  return "ok";
}

const CONTACT_TOPICS: Record<string, { label: string; type: string }> = {
  translation_fix: { label: "Translation fix", type: "translation" },
  question: { label: "Question", type: "general" },
  bug: { label: "Bug", type: "bug" },
  partnership: { label: "Church or school partnership", type: "feature" },
  other: { label: "Other", type: "general" },
};

/** Emails the owner about a new message. Returns whether the email went out. */
async function notifyFeedback(type: string, title: string, content: string, email: string): Promise<boolean> {
  const base = (process.env.EXPO_PUBLIC_TOOLKIT_URL ?? "").replace(/\/$/, "");
  const key = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? "";
  if (!base || !key) return false;
  try {
    const res = await fetch(`${base}/v2/email/form-submission`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        form: "Zomi Translator: new feedback",
        fields: [
          { label: "Type", value: type },
          { label: "Title", value: title || "(none)" },
          { label: "Message", value: content },
          { label: "Reply to", value: email || "(guest, no email)" },
        ],
      }),
    });
    if (!res.ok) console.warn("[moderation] feedback email failed:", res.status);
    return res.ok;
  } catch (err) {
    console.warn("[moderation] feedback email failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Emails the owner, then records whether it went out so a retry can follow. */
async function emailAndMark(id: string | null | undefined, type: string, title: string, content: string, email: string) {
  const ok = await notifyFeedback(type, title, content, email);
  if (!id) return;
  try {
    const db = await getDB();
    await db.rpc("feedback_mark_emailed", { p_id: id, p_ok: ok });
  } catch (err) {
    console.warn("[moderation] mark emailed failed:", err instanceof Error ? err.message : err);
  }
}

const TYPE_LABELS: Record<string, string> = { bug: "Bug", feature: "Partnership or idea", translation: "Translation fix", general: "Message" };

/**
 * Sends again every message whose email did not go out (up to 6 tries over
 * 3 days). Runs on the timer and after new messages; one run at a time.
 */
let resending: Promise<number> | null = null;
let lastResend = 0;
export function resendPendingEmails(force = false): Promise<number> {
  if (resending) return resending;
  if (!force && Date.now() - lastResend < 120_000) return Promise.resolve(0);
  lastResend = Date.now();
  resending = (async () => {
    let sent = 0;
    try {
      const db = await getDB();
      const rows =
        (await db.rpc<{ id: string; type: string; title: string; content: string; email: string }[]>(
          "feedback_pending_emails"
        )) ?? [];
      for (const row of rows) {
        const ok = await notifyFeedback(`Resent: ${TYPE_LABELS[row.type] ?? "Message"}`, row.title, row.content, row.email);
        await db.rpc("feedback_mark_emailed", { p_id: row.id, p_ok: ok });
        if (ok) sent += 1;
      }
    } catch (err) {
      console.warn("[moderation] resend failed:", err instanceof Error ? err.message : err);
    } finally {
      resending = null;
    }
    return sent;
  })();
  return resending;
}

/** Checks the X-Rork-Cron-Signature header: HMAC-SHA256 of the raw body with CRON_SECRET. */
export async function verifyCronSignature(raw: string, header: string | undefined, secret: string): Promise<boolean> {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7).toLowerCase();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** Keeps a best-effort task alive after the response on Workers; plain fire-and-forget elsewhere. */
function background(c: Context, task: Promise<unknown>): void {
  const safe = task.catch(() => undefined);
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    void safe;
  }
}

/**
 * Alerts the staff devices for a new submission (iPhone, through Rork Push).
 * review = suggestions and reports; feedback = the feedback inbox. The text is
 * generic so nothing a guest typed shows on a lock screen.
 */
async function notifyStaff(kind: "review" | "feedback", title: string, body: string, tab: string): Promise<void> {
  const base = (process.env.RORK_AUTH_URL ?? process.env.EXPO_PUBLIC_RORK_AUTH_URL ?? "").replace(/\/$/, "");
  const key = process.env.RORK_AUTH_SECRET_KEY ?? "";
  if (!base || !key) return;
  try {
    const db = await getDB();
    const tokens = (await db.rpc<string[]>("staff_push_targets", { p_kind: kind })) ?? [];
    await Promise.all(
      tokens.map((token) =>
        fetch(`${base}/push/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            app_path: "expo",
            to: { device_token: token },
            title,
            body,
            data: { screen: "admin", tab },
            sound: "default",
          }),
        }).catch((err: unknown) => console.warn("[moderation] push failed:", err instanceof Error ? err.message : err))
      )
    );
  } catch (err) {
    console.warn("[moderation] staff alert failed:", err instanceof Error ? err.message : err);
  }
}

export function registerModerationRoutes(app: Hono, deps: ModerationDeps): void {
  // ---- Public ----

  app.post("/suggestions", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const who = await submitter(c, body.anonymousId, deps);
    if (who.blocked) return c.json({ error: "blocked" }, 403);
    if (!who.id) return c.json({ error: "missing_device" }, 400);
    if (isRateLimited([`s:${who.id}`], 6)) return c.json({ error: "rate_limited" }, 429);
    const zomi = str(body.zomi, 100);
    const english = str(body.english, 200);
    if (!zomi || !english) return c.json({ error: "missing_value" }, 400);
    try {
      const db = await getDB();
      const res = await db.rpc<{ id: string }>("submit_word_suggestion", {
        p_user_id: who.id,
        p_zomi: zomi,
        p_english: english,
        p_example: str(body.example, 500),
        p_part_of_speech: str(body.partOfSpeech, 50),
      });
      background(c, notifyStaff("review", "New word suggestion", "A word is waiting in the review queue.", "review"));
      return c.json({ ok: true, id: res?.id ?? null });
    } catch (err) {
      return errorResponse(c, err, "suggestion_failed");
    }
  });

  app.post("/reports", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const who = await submitter(c, body.anonymousId, deps);
    if (who.blocked) return c.json({ error: "blocked" }, 403);
    if (!who.id) return c.json({ error: "missing_device" }, 400);
    if (isRateLimited([`r:${who.id}`], 6)) return c.json({ error: "rate_limited" }, 429);
    const sourceText = str(body.sourceText, 2000);
    const translatedText = str(body.translatedText, 4000);
    if (!sourceText || !translatedText) return c.json({ error: "missing_value" }, 400);
    try {
      const db = await getDB();
      const res = await db.rpc<{ id: string }>("submit_translation_report", {
        p_reporter_id: who.id,
        p_signed_in: Boolean(who.auth),
        p_source_text: sourceText,
        p_translated_text: translatedText,
        p_source_lang: deps.sanitizeLanguageCode(body.sourceLang),
        p_target_lang: deps.sanitizeLanguageCode(body.targetLang),
        p_reason: str(body.reason, 500),
      });
      background(c, notifyStaff("review", "Translation reported", "Someone reported a translation. Tap to review it.", "reports"));
      return c.json({ ok: true, id: res?.id ?? null });
    } catch (err) {
      return errorResponse(c, err, "report_failed");
    }
  });

  app.post("/feedback", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const who = await submitter(c, body.anonymousId, deps);
    if (who.blocked) return c.json({ error: "blocked" }, 403);
    if (!who.id) return c.json({ error: "missing_device" }, 400);
    if (isRateLimited([`f:${who.id}`], 3)) return c.json({ error: "rate_limited" }, 429);
    const content = str(body.content, 4000);
    if (content.length < 5) return c.json({ error: "missing_value" }, 400);
    const type = ["bug", "feature", "translation", "general"].includes(String(body.type)) ? String(body.type) : "general";
    const title = str(body.title, 200);
    // A signed-in person's email comes from their sign-in, never from the form.
    const email = who.auth?.email ?? str(body.email, 200);
    try {
      const db = await getDB();
      const res = await db.rpc<{ id: string }>("submit_feedback", {
        p_user_id: who.id,
        p_contact_email: email,
        p_type: type,
        p_title: title,
        p_content: content,
        p_device_info: str(body.deviceInfo, 300),
        p_app_version: str(body.appVersion, 40),
      });
      background(c, emailAndMark(res?.id, type, title, content, email));
      background(c, notifyStaff("feedback", "New feedback", "A new message is in the feedback inbox.", "feedback"));
      background(c, resendPendingEmails());
      return c.json({ ok: true, id: res?.id ?? null });
    } catch (err) {
      return errorResponse(c, err, "feedback_failed");
    }
  });

  /**
   * Built-in contact form. Saved to the feedback inbox first, then emailed to
   * the owner. A hidden field traps bots; links and repeats are refused.
   */
  app.post("/contact", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    // Bots fill every field: answer as if it worked and keep nothing.
    if (str(body.website, 200)) return c.json({ ok: true, id: null });
    const who = await submitter(c, body.anonymousId, deps);
    if (who.blocked) return c.json({ error: "blocked" }, 403);
    if (!who.id) return c.json({ error: "missing_device" }, 400);

    const topic = CONTACT_TOPICS[String(body.topic)] ?? CONTACT_TOPICS.other;
    const message = str(body.message, 4000);
    if (message.length < 5) return c.json({ error: "missing_value" }, 400);
    if ((message.match(/https?:\/\/|www\./gi) ?? []).length > 2) return c.json({ error: "too_many_links" }, 400);
    const name = str(body.name, 120);
    const email = who.auth?.email ?? str(body.email, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: "invalid_email" }, 400);

    const networkId =
      (c.req.header("cf-connecting-ip") ?? "").trim() ||
      (c.req.header("x-forwarded-for") ?? "").split(",")[0].trim();
    const check = contactCheck([`c:${who.id}`, networkId ? `cn:${networkId}` : ""], message);
    if (check !== "ok") return c.json({ error: check }, check === "rate_limited" ? 429 : 409);

    const sourceText = str(body.sourceText, 1000);
    const translatedText = str(body.translatedText, 1000);
    const parts = [message];
    if (sourceText || translatedText) {
      parts.push("", `From the screen: ${sourceText || "(none)"}`, `Current translation: ${translatedText || "(none)"}`);
    }
    if (name) parts.push("", `Name: ${name}`);
    const content = parts.join("\n");
    const title = `${topic.label}${name ? ` from ${name}` : ""}`.slice(0, 200);
    try {
      const db = await getDB();
      const res = await db.rpc<{ id: string }>("submit_feedback", {
        p_user_id: who.id,
        p_contact_email: email,
        p_type: topic.type,
        p_title: title,
        p_content: content,
        p_device_info: str(body.deviceInfo, 300),
        p_app_version: str(body.appVersion, 40),
      });
      background(c, emailAndMark(res?.id, `Contact: ${topic.label}`, title, content, email));
      background(c, notifyStaff("feedback", "New message", "A new message is in the contact inbox.", "feedback"));
      background(c, resendPendingEmails());
      return c.json({ ok: true, id: res?.id ?? null });
    } catch (err) {
      return errorResponse(c, err, "contact_failed");
    }
  });

  /** Timer (rork.json crons): sends again the contact emails that failed. */
  app.post("/cron/contact-resend", async (c) => {
    const raw = await c.req.text();
    const ok = await verifyCronSignature(raw, c.req.header("x-rork-cron-signature"), process.env.CRON_SECRET ?? "");
    if (!ok) return c.json({ error: "unauthorized" }, 401);
    const sent = await resendPendingEmails(true);
    return c.json({ ok: true, sent });
  });

  /** The caller's own suggestions, reports and feedback, with their status. */
  app.get("/my-submissions", async (c) => {
    const who = await submitter(c, c.req.query("anonymousId"), deps);
    if (who.blocked) return c.json({ error: "blocked" }, 403);
    if (!who.id || who.id.startsWith("net:")) return c.json({ items: [] });
    try {
      const db = await getDB();
      const items = await db.rpc<unknown[]>("my_submissions", { p_user_id: who.id });
      c.header("Cache-Control", "private, no-store");
      return c.json({ items: items ?? [] });
    } catch (err) {
      return errorResponse(c, err, "submissions_failed");
    }
  });

  /** Signing out: this device stops getting staff alerts. Knowing the token is enough. */
  app.post("/push-device/forget", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    const token = str(body?.deviceToken, 200);
    if (!token) return c.json({ ok: true });
    try {
      const db = await getDB();
      await db.rpc("forget_push_device", { p_device_token: token });
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err, "push_forget_failed");
    }
  });

  app.get("/announcements", async (c) => {
    const platform = ["ios", "android", "web"].includes(c.req.query("platform") ?? "") ? c.req.query("platform") : "all";
    try {
      const db = await getDB();
      const rows = await db.rpc<unknown[]>("list_announcements", { p_platform: platform });
      c.header("Cache-Control", "public, max-age=120");
      return c.json({ announcements: rows ?? [] });
    } catch (err) {
      console.warn("[moderation] announcements failed", err);
      return c.json({ announcements: [] });
    }
  });

  // ---- Staff ----

  /** Staff register this phone for alerts, or turn them on or off (enabled). */
  app.post("/admin/push-device", async (c) => {
    const guard = await deps.requireStaff(c, "view");
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    try {
      const res = await guard.db.rpc<{ enabled: boolean }>("register_staff_push", {
        p_user_id: guard.auth.userId,
        p_device_token: str(body.deviceToken, 200),
        p_enabled: typeof body.enabled === "boolean" ? body.enabled : null,
      });
      return c.json({ ok: true, enabled: res?.enabled ?? true });
    } catch (err) {
      return errorResponse(c, err, "push_register_failed");
    }
  });

  app.get("/admin/moderation", async (c) => {
    const guard = await deps.requireStaff(c, "view");
    if (!guard.ok) return guard.response;
    try {
      const data = await guard.db.rpc("admin_moderation", { p_admin_user_id: guard.auth.userId });
      background(c, resendPendingEmails());
      return c.json(data ?? {});
    } catch (err) {
      return errorResponse(c, err, "moderation_failed");
    }
  });

  /** Approve (also saves a verified correction, Zomi to English) or reject a suggestion. */
  app.post("/admin/suggestions/decide", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : "";
    if (!decision || !isUuid(body.id)) return c.json({ error: "invalid_decision" }, 400);
    const guard = await deps.requireStaff(c, decision === "approved" ? "content" : "view");
    if (!guard.ok) return guard.response;
    try {
      const row = await guard.db.rpc<{ zomi: string; english: string }>("admin_decide_suggestion", {
        p_admin_user_id: guard.auth.userId,
        p_id: body.id,
        p_decision: decision,
        p_zomi: str(body.zomi, 100),
        p_english: str(body.english, 200),
        p_note: str(body.note, 300),
      });
      if (decision === "approved" && row) {
        await guard.db.rpc("admin_upsert_correction", {
          p_admin_user_id: guard.auth.userId,
          p_source_key: normalizeKey(row.zomi),
          p_source_lang: "zomi",
          p_target_lang: "english",
          p_source_text: row.zomi,
          p_translation: row.english,
          p_note: "Community suggestion",
        });
        invalidateCorrections();
      }
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err, "decide_failed");
    }
  });

  /** Staff reply: saved and shown to the sender under My messages. */
  app.post("/admin/feedback/reply", async (c) => {
    const guard = await deps.requireStaff(c, "moderate");
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(c);
    if (!body || !isUuid(body.id)) return c.json({ error: "invalid_json" }, 400);
    const reply = str(body.reply, 4000);
    if (reply.length < 2) return c.json({ error: "missing_value" }, 400);
    try {
      const res = await guard.db.rpc<{ status: string; email: string }>("admin_reply_feedback", {
        p_admin_user_id: guard.auth.userId,
        p_id: body.id,
        p_reply: reply,
      });
      return c.json({ ok: true, status: res?.status ?? "resolved", email: res?.email ?? "" });
    } catch (err) {
      return errorResponse(c, err, "feedback_reply_failed");
    }
  });

  app.post("/admin/feedback/update", async (c) => {
    const guard = await deps.requireStaff(c, "moderate");
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(c);
    if (!body || !isUuid(body.id)) return c.json({ error: "invalid_json" }, 400);
    try {
      await guard.db.rpc("admin_update_feedback", {
        p_admin_user_id: guard.auth.userId,
        p_id: body.id,
        p_status: str(body.status, 20),
        p_note: typeof body.note === "string" ? body.note.slice(0, 1000) : null,
      });
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err, "feedback_update_failed");
    }
  });

  /** Dismiss a report, or fix it: saves the corrected translation, then closes it. */
  app.post("/admin/reports/resolve", async (c) => {
    const body = await readJson<Record<string, unknown>>(c);
    if (!body || !isUuid(body.id)) return c.json({ error: "invalid_json" }, 400);
    const status = body.status === "fixed" ? "fixed" : "dismissed";
    const guard = await deps.requireStaff(c, status === "fixed" ? "content" : "moderate");
    if (!guard.ok) return guard.response;
    try {
      if (status === "fixed") {
        const text = str(body.sourceText, 2000);
        const translation = str(body.translation, 4000);
        const source = deps.sanitizeLanguageCode(body.sourceLang);
        const target = deps.sanitizeLanguageCode(body.targetLang);
        const key = normalizeKey(text);
        if (!key || !translation) return c.json({ error: "missing_value" }, 400);
        if (source === target) return c.json({ error: "same_language" }, 400);
        await guard.db.rpc("admin_upsert_correction", {
          p_admin_user_id: guard.auth.userId,
          p_source_key: key,
          p_source_lang: source,
          p_target_lang: target,
          p_source_text: text,
          p_translation: translation,
          p_note: "Reported translation",
        });
        invalidateCorrections();
      }
      await guard.db.rpc("admin_resolve_report", {
        p_admin_user_id: guard.auth.userId,
        p_id: body.id,
        p_status: status,
      });
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err, "report_update_failed");
    }
  });

  app.get("/admin/announcements", async (c) => {
    const guard = await deps.requireStaff(c, "view");
    if (!guard.ok) return guard.response;
    try {
      const rows = await guard.db.rpc<unknown[]>("admin_list_announcements", { p_admin_user_id: guard.auth.userId });
      return c.json({ announcements: rows ?? [] });
    } catch (err) {
      return errorResponse(c, err, "announcements_failed");
    }
  });

  app.post("/admin/announcements", async (c) => {
    const guard = await deps.requireStaff(c, "manage", { recent: true });
    if (!guard.ok) return guard.response;
    const body = await readJson<Record<string, unknown>>(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const date = (v: unknown) => {
      if (typeof v !== "string" || !v) return null;
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    };
    try {
      const res = await guard.db.rpc<{ id: string }>("admin_save_announcement", {
        p_admin_user_id: guard.auth.userId,
        p_id: isUuid(body.id) ? body.id : null,
        p_title: str(body.title, 120),
        p_body: str(body.body, 1000),
        p_platform: str(body.platform, 10) || "all",
        p_starts_at: date(body.startsAt),
        p_ends_at: date(body.endsAt),
      });
      return c.json({ ok: true, id: res?.id ?? null });
    } catch (err) {
      return errorResponse(c, err, "announcement_failed");
    }
  });

  app.delete("/admin/announcements/:id", async (c) => {
    const guard = await deps.requireStaff(c, "manage", { recent: true });
    if (!guard.ok) return guard.response;
    const id = c.req.param("id");
    if (!isUuid(id)) return c.json({ error: "invalid_id" }, 400);
    try {
      await guard.db.rpc("admin_delete_announcement", { p_admin_user_id: guard.auth.userId, p_id: id });
      return c.json({ ok: true });
    } catch (err) {
      return errorResponse(c, err, "announcement_failed");
    }
  });
}
