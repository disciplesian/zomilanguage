// Review queue, feedback inbox, reported translations and announcements
// (moderation.sql). The capability helpers come from roles.sql itself.
// `bun test`.
import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";

import { createTestDatabase } from "./rls-harness";

const roles = readFileSync(join(import.meta.dir, "..", "sql", "roles.sql"), "utf8");
const helpers = roles.slice(
  roles.indexOf("create or replace function public.zomi_role"),
  roles.indexOf("create or replace function public.zomi_is_admin")
);

const LIVE = `
create table public.backend_config (key text primary key, value text not null);
insert into public.backend_config values ('backend_secret', 'right-secret');
create function public.zomi_verify(p_secret text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_secret is null or p_secret <> (select value from backend_config where key = 'backend_secret') then
    raise exception 'invalid backend secret';
  end if;
end; $$;
create table public.portal_users (user_id text primary key, email text not null default '', name text, role text not null default 'user');
create table public.admin_audit_log (id uuid primary key default gen_random_uuid(), action text not null, user_id text not null, email text not null default '', details jsonb not null default '{}', created_at timestamptz default now());
create table public.feedback (
  id uuid primary key default gen_random_uuid(), user_id text, type text check (type in ('bug','feature','translation','general')),
  title text, content text, device_info text, app_version text,
  status text default 'new' check (status in ('new','in_progress','resolved','closed')),
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.word_contribution (
  id uuid primary key default gen_random_uuid(), user_id text, zomi text, english text, pronunciation text, example text,
  part_of_speech text, category text, dialect_specific text,
  status text default 'pending' check (status in ('pending','approved','rejected')), votes integer default 0,
  moderator_note text, moderator_id text, created_at timestamptz default now(), updated_at timestamptz default now()
);
create table public.moderation_action (id uuid primary key default gen_random_uuid(), moderator_id text, target_type text, target_id text, action text, reason text, created_at timestamptz default now());
${helpers}
insert into public.portal_users (user_id, email, name, role) values
  ('super', 'sianpu@zomi.net', 'Sian', 'superadmin'), ('adm', 'a@x.com', 'Ada', 'admin'),
  ('ed', 'e@x.com', 'Ed', 'editor'), ('mod', 'm@x.com', 'Mo', 'moderator'),
  ('view', 'v@x.com', 'Vi', 'viewer'), ('usr', 'u@x.com', 'Uma', 'user');
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["moderation.sql"],
});
afterAll(() => db.close());

async function call<T = Record<string, unknown>>(fn: string, args: unknown[]): Promise<T> {
  const params = args.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await db.admin<{ r: T }>(`select ${fn}(${params}) as r`, args);
  return row.r;
}

const suggest = (user: string, zomi = "lungdam", english = "happy") =>
  call<{ id: string }>("submit_word_suggestion", ["right-secret", user, zomi, english, "", "adjective"]);
const report = (who: string) =>
  call<{ id: string }>("submit_translation_report", ["right-secret", who, false, "Na dam maw?", "Are you well?", "zomi", "english", "wrong tone"]);
const moderation = (who: string) => call<{
  counts: Record<string, number>;
  suggestions: unknown[];
  feedback: unknown[];
  reports: unknown[];
}>("admin_moderation", ["right-secret", who]);

test("public submissions need the backend secret and are capped per day", async () => {
  await expect(call("submit_word_suggestion", ["wrong", "d1", "a", "b", "", ""])).rejects.toThrow(/invalid backend secret/);
  await expect(call("submit_word_suggestion", ["right-secret", "d1", " ", "b", "", ""])).rejects.toThrow(/missing_value/);
  for (let i = 0; i < 20; i++) await suggest("flood", `w${i}`);
  await expect(suggest("flood", "w21")).rejects.toThrow(/daily_limit/);
  for (let i = 0; i < 20; i++) await report("spam");
  await expect(report("spam")).rejects.toThrow(/daily_limit/);
  await db.admin(`delete from word_contribution`);
  await db.admin(`delete from translation_reports`);
});

test("the locked tables can't be read or written directly by app users", async () => {
  await suggest("d1");
  for (const table of ["word_contribution", "translation_reports", "announcements", "feedback"]) {
    const rows = await db.as({ userId: "00000000-0000-0000-0000-000000000001" }, (q) => q(`select * from ${table}`));
    expect(rows.length).toBe(0);
    const anon = await db.as("anon", (q) => q(`select * from ${table}`));
    expect(anon.length).toBe(0);
  }
  await expect(
    db.as("anon", (q) => q(`insert into announcements (title, body, created_by) values ('x', 'y', 'z')`))
  ).rejects.toThrow();
});

test("the queue shows each role only what it may act on", async () => {
  await report("d2");
  await call("submit_feedback", ["right-secret", "usr", "u@x.com", "bug", "Crash", "It crashed on open", "", "1.2.0"]);

  await expect(moderation("usr")).rejects.toThrow(/forbidden/);
  const viewer = await moderation("view");
  expect(viewer.counts).toEqual({ suggestions: 1, feedback: 1, reports: 1 });
  expect(viewer.suggestions.length + viewer.feedback.length + viewer.reports.length).toBe(0);

  const editor = await moderation("ed");
  expect(editor.suggestions.length).toBe(1);
  // Editors see reports (they fix them as corrections) but not the feedback inbox.
  expect(editor.reports.length).toBe(1);
  expect(editor.feedback.length).toBe(0);

  const mod = await moderation("mod");
  expect(mod.suggestions.length).toBe(1);
  expect(mod.feedback.length).toBe(1);
  expect(mod.reports.length).toBe(1);
});

test("only editors and up approve suggestions; moderators can reject", async () => {
  const { id } = await suggest("d3", "nuam", "like");
  await expect(call("admin_decide_suggestion", ["right-secret", "mod", id, "approved", "", "", ""])).rejects.toThrow(/forbidden/);
  await expect(call("admin_decide_suggestion", ["right-secret", "view", id, "rejected", "", "", ""])).rejects.toThrow(/forbidden/);
  await expect(call("admin_decide_suggestion", ["right-secret", "ed", id, "maybe", "", "", ""])).rejects.toThrow(/invalid_decision/);

  const done = await call<{ english: string; status: string }>("admin_decide_suggestion", [
    "right-secret", "ed", id, "approved", "", "to like", "edited meaning",
  ]);
  expect(done).toMatchObject({ english: "to like", status: "approved" });
  // Already decided: can't be decided again.
  await expect(call("admin_decide_suggestion", ["right-secret", "ed", id, "rejected", "", "", ""])).rejects.toThrow(/not_pending/);

  const other = await suggest("d3", "xx", "spam");
  await call("admin_decide_suggestion", ["right-secret", "mod", other.id, "rejected", "", "", "spam"]);
  const audit = await db.admin(`select action from admin_audit_log where action like 'suggestion_%' order by created_at`);
  expect(audit.map((r) => r.action)).toEqual(["suggestion_approved", "suggestion_rejected"]);
});

test("feedback and reports are handled by moderators and admins", async () => {
  const [fb] = await db.admin<{ id: string }>(`select id from feedback limit 1`);
  await expect(call("admin_update_feedback", ["right-secret", "ed", fb.id, "resolved", "ok"])).rejects.toThrow(/forbidden/);
  await call("admin_update_feedback", ["right-secret", "mod", fb.id, "resolved", "Fixed in 1.3"]);
  const [after] = await db.admin(`select status, staff_note, handled_by from feedback where id = $1`, [fb.id]);
  expect(after).toMatchObject({ status: "resolved", staff_note: "Fixed in 1.3", handled_by: "mod" });

  const { id } = await report("d4");
  await expect(call("admin_resolve_report", ["right-secret", "view", id, "dismissed"])).rejects.toThrow(/forbidden/);
  // An editor may close a report only by fixing it.
  await expect(call("admin_resolve_report", ["right-secret", "ed", id, "dismissed"])).rejects.toThrow(/forbidden/);
  await call("admin_resolve_report", ["right-secret", "ed", id, "fixed"]);
  await expect(call("admin_resolve_report", ["right-secret", "mod", id, "dismissed"])).rejects.toThrow(/not_open/);
});

test("announcements: admins write, staff read, everyone sees only live ones for their platform", async () => {
  const save = (who: string, title: string, platform = "all", starts: string | null = null, ends: string | null = null) =>
    call<{ id: string }>("admin_save_announcement", ["right-secret", who, null, title, "Body text", platform, starts, ends]);

  await expect(save("ed", "No")).rejects.toThrow(/forbidden/);
  await expect(save("mod", "No")).rejects.toThrow(/forbidden/);
  await expect(save("adm", "Bad", "windows")).rejects.toThrow(/invalid_platform/);
  await expect(save("adm", "Bad", "all", "2030-01-02", "2030-01-01")).rejects.toThrow(/invalid_dates/);

  await save("adm", "Everyone");
  await save("adm", "iPhone only", "ios");
  await save("super", "Later", "all", "2099-01-01");
  await save("adm", "Over", "all", "2020-01-01", "2020-02-01");

  const ios = await call<{ title: string }[]>("list_announcements", ["right-secret", "ios"]);
  expect(ios.map((a) => a.title).sort()).toEqual(["Everyone", "iPhone only"]);
  const android = await call<{ title: string }[]>("list_announcements", ["right-secret", "android"]);
  expect(android.map((a) => a.title)).toEqual(["Everyone"]);

  const staff = await call<unknown[]>("admin_list_announcements", ["right-secret", "view"]);
  expect(staff.length).toBe(4);
  await expect(call("admin_list_announcements", ["right-secret", "usr"])).rejects.toThrow(/forbidden/);

  const [later] = await db.admin<{ id: string }>(`select id from announcements where title = 'Later'`);
  await expect(call("admin_delete_announcement", ["right-secret", "mod", later.id])).rejects.toThrow(/forbidden/);
  await call("admin_delete_announcement", ["right-secret", "adm", later.id]);
  expect((await db.admin(`select 1 from announcements where id = $1`, [later.id])).length).toBe(0);
});
