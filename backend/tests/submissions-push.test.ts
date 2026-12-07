// "My reports and feedback" status list and staff push devices
// (submissions-push.sql, on top of moderation.sql). `bun test`.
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
  only: ["moderation.sql", "submissions-push.sql"],
});
afterAll(() => db.close());

async function call<T = Record<string, unknown>>(fn: string, args: unknown[]): Promise<T> {
  const params = args.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await db.admin<{ r: T }>(`select ${fn}(${params}) as r`, args);
  return row.r;
}

interface Item {
  kind: string;
  id: string;
  title: string;
  status: string;
}
const mine = (who: string) => call<Item[]>("my_submissions", ["right-secret", who]);
const TOKEN = (n: number) => n.toString(16).padStart(64, "a");

test("people see only their own submissions, with a simple status", async () => {
  await expect(call("my_submissions", ["wrong", "u1"])).rejects.toThrow(/invalid backend secret/);
  await expect(call("my_submissions", ["right-secret", " "])).rejects.toThrow(/missing_value/);
  await expect(call("my_submissions", ["right-secret", "net:1.2.3.4"])).rejects.toThrow(/missing_value/);

  const fb = await call<{ id: string }>("submit_feedback", ["right-secret", "u1", "", "bug", "Crash", "It crashes on open", "", "1.0"]);
  const rp = await call<{ id: string }>("submit_translation_report", ["right-secret", "u1", true, "Na dam maw?", "Are you?", "zomi", "english", ""]);
  const sg = await call<{ id: string }>("submit_word_suggestion", ["right-secret", "u1", "lungdam", "happy", "", ""]);
  await call("submit_feedback", ["right-secret", "u2", "", "general", "Other", "Someone else", "", "1.0"]);

  let list = await mine("u1");
  expect(list.length).toBe(3);
  expect(list.every((i) => i.status === "new")).toBe(true);
  expect(list.map((i) => i.kind).sort()).toEqual(["feedback", "report", "suggestion"]);
  expect(JSON.stringify(list)).not.toContain("Someone else");

  await call("admin_update_feedback", ["right-secret", "mod", fb.id, "in_progress", "internal note"]);
  await call("admin_resolve_report", ["right-secret", "mod", rp.id, "dismissed"]);
  await call("admin_decide_suggestion", ["right-secret", "ed", sg.id, "approved", "", "", "secret note"]);
  list = await mine("u1");
  const status = Object.fromEntries(list.map((i) => [i.kind, i.status]));
  expect(status).toEqual({ feedback: "in_progress", report: "closed", suggestion: "resolved" });
  // Staff notes stay internal.
  expect(JSON.stringify(list)).not.toContain("internal note");
  expect(JSON.stringify(list)).not.toContain("secret note");
  expect((await mine("u3")).length).toBe(0);
});

test("only staff can register a device for staff alerts", async () => {
  await expect(call("register_staff_push", ["wrong", "mod", TOKEN(1), null])).rejects.toThrow(/invalid backend secret/);
  await expect(call("register_staff_push", ["right-secret", "usr", TOKEN(1), null])).rejects.toThrow(/forbidden/);
  await expect(call("register_staff_push", ["right-secret", "guest-device", TOKEN(1), null])).rejects.toThrow(/forbidden/);
  await expect(call("register_staff_push", ["right-secret", "mod", "not a token", null])).rejects.toThrow(/invalid_token/);
  const r = await call<{ enabled: boolean }>("register_staff_push", ["right-secret", "mod", TOKEN(1), null]);
  expect(r.enabled).toBe(true);
});

test("alerts go to the right roles, and each person can turn them off", async () => {
  await db.admin(`delete from staff_push_devices`);
  await call("register_staff_push", ["right-secret", "super", TOKEN(10), null]);
  await call("register_staff_push", ["right-secret", "ed", TOKEN(11), null]);
  await call("register_staff_push", ["right-secret", "mod", TOKEN(12), null]);
  await call("register_staff_push", ["right-secret", "view", TOKEN(13), null]);

  const targets = (kind: string) => call<string[]>("staff_push_targets", ["right-secret", kind]);
  expect((await targets("review")).sort()).toEqual([TOKEN(10), TOKEN(11), TOKEN(12)].sort());
  expect((await targets("feedback")).sort()).toEqual([TOKEN(10), TOKEN(12)].sort());
  await expect(targets("everyone")).rejects.toThrow(/invalid_kind/);
  await expect(call("staff_push_targets", ["wrong", "review"])).rejects.toThrow(/invalid backend secret/);

  // Turned off: kept, but not sent to.
  const off = await call<{ enabled: boolean }>("register_staff_push", ["right-secret", "mod", TOKEN(12), false]);
  expect(off.enabled).toBe(false);
  expect(await targets("feedback")).toEqual([TOKEN(10)]);
  // Registering again without a choice keeps it off.
  await call("register_staff_push", ["right-secret", "mod", TOKEN(12), null]);
  expect(await targets("feedback")).toEqual([TOKEN(10)]);

  // A removed role stops alerts at once.
  await db.admin(`update portal_users set role = 'user' where user_id = 'ed'`);
  expect(await targets("review")).not.toContain(TOKEN(11));
  await db.admin(`update portal_users set role = 'editor' where user_id = 'ed'`);

  // Signing out forgets the device.
  await call("forget_push_device", ["right-secret", TOKEN(10)]);
  expect(await targets("review")).not.toContain(TOKEN(10));
});

test("the device table can't be read directly by app users", async () => {
  await call("register_staff_push", ["right-secret", "super", TOKEN(20), null]);
  const rows = await db.as({ userId: "00000000-0000-0000-0000-000000000001" }, (q) => q(`select * from staff_push_devices`));
  expect(rows.length).toBe(0);
  const anon = await db.as("anon", (q) => q(`select * from staff_push_devices`));
  expect(anon.length).toBe(0);
});
