import { applyEnv } from "./env-shim";
import { Hono } from "hono";
import api from "../expo/backend/hono";
import { flushUsageNow } from "../expo/backend/usage";
import { flushProblemsNow } from "../expo/backend/problems";
import { flushSignalsNow } from "../expo/backend/verifiedEngine";

/**
 * Production host for the Zomi Translator API.
 * The same Hono app that runs in development is mounted under /api, so every
 * client (iOS, Android, web, Expo) uses identical paths.
 * Persistence (usage history, block list) goes through secret-gated Supabase
 * RPCs defined in backend/sql/ (gemini-usage.sql, abuse-protection.sql).
 * Staff roles (superadmin, admin, editor, moderator, viewer) are checked per
 * route by requireStaff in hono.ts and again in every admin RPC (roles.sql).
 * Note: the verified dictionary is bundled from expo/constants/dictionary.json;
 * edit this file (or any under functions/) to redeploy after data changes.
 * Each instance re-reads the block list every 30s so admin blocks reach all
 * instances within ~30s. Problem reports (expo/backend/problems.ts) are
 * written during the request and also flushed here as a backstop.
 * History sync (/api/sync/push|pull) validates with expo/backend/syncRules.ts
 * and stores deletion markers so removed translations stay removed (Dec 2026).
 * Translation is verified-first (expo/backend/verifiedEngine.ts): admin
 * corrections, verified words and roots, then grounded AI with a post-check;
 * coverage signals and missing words flush here too (2.0).
 * Documents (/api/documents*, backend/sql/documents.sql): signed-in users,
 * a weekly allowance, translated section by section (expo/backend/documentRules.ts).
 * Moderation (expo/backend/moderation.ts, backend/sql/moderation.sql): word
 * suggestions, translation reports, feedback and announcements, public submits
 * with daily caps, staff review routes under /api/admin/*.
 * Status list (/api/my-submissions) and staff push alerts through Rork Push
 * (backend/sql/submissions-push.sql, RORK_AUTH_SECRET_KEY).
 * Voice and photo reading (/api/media/*), Learn progress (/api/learn/progress)
 * and Collections (/api/collections, expo/backend/collectionsRules.ts,
 * backend/sql/collections.sql).
 * Contact inbox (backend/sql/support-inbox.sql): staff replies at
 * /api/admin/feedback/reply, and failed contact emails are resent by the
 * /api/cron/contact-resend timer (rork.json crons, CRON_SECRET).
 * Deploys only notice changes in functions/: touch this note after editing
 * expo/backend so production picks up the new routes.
 */
const root = new Hono();
root.get("/", (c) => c.json({ ok: true, service: "zomi-translator" }));
root.route("/api", api);

type Ctx = { waitUntil(promise: Promise<unknown>): void; passThroughOnException?(): void };

export default {
  async fetch(request: Request, env: Record<string, unknown>, ctx: Ctx): Promise<Response> {
    applyEnv(env);
    const response = await root.fetch(request, env, ctx as never);
    // Let usage aggregates and problem reports flush after responses complete.
    ctx.waitUntil(
      new Promise<void>((resolve) => setTimeout(resolve, 6_000)).then(() =>
        Promise.all([
          flushUsageNow().catch(() => undefined),
          flushProblemsNow().catch(() => undefined),
          flushSignalsNow().catch(() => undefined),
        ])
      )
    );
    return response;
  },
};
