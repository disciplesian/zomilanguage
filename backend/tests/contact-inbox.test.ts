// Contact inbox (support-inbox.sql): staff replies, My messages and email retries.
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
  ('adm', 'a@x.com', 'Ada', 'admin'), ('ed', 'e@x.com', 'Ed', 'editor'),
  ('mod', 'm@x.com', 'Mo', 'moderator'), ('view', 'v@x.com', 'Vi', 'viewer'), ('usr', 'u@x.com', 'Uma', 'user');
insert into public.feedback (user_id, type, title, content) values ('old', 'general', 'Old', 'Before the change');
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["moderation.sql", "support-inbox.sql"],
});
afterAll(() => db.close());

async function call<T = Record<string, unknown>>(fn: string, args: unknown[]): Promise<T> {
  const params = args.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await db.admin<{ r: T }>(`select ${fn}(${params}) as r`, args);
  return row.r;
}

const send = (user: string, content = "Please add the word for bridge") =>
  call<{ id: string }>("submit_feedback", ["right-secret", user, "u@x.com", "general", "Question", content, "", "2.0"]);

test("messages sent before the change count as emailed; new ones wait to be emailed", async () => {
  const [old] = await db.admin<{ emailed: boolean }>(`select emailed from feedback where user_id = 'old'`);
  expect(old.emailed).toBe(true);
  const { id } = await send("usr");
  const [row] = await db.admin<{ emailed: boolean }>(`select emailed from feedback where id = $1`, [id]);
  expect(row.emailed).toBe(false);
});

test("unsent emails are listed for a retry after a minute, then dropped once sent or after 6 tries", async () => {
  await expect(call("feedback_pending_emails", ["wrong"])).rejects.toThrow(/invalid backend secret/);
  // Too new: the first send may still be running.
  expect(await call<unknown[]>("feedback_pending_emails", ["right-secret"])).toEqual([]);

  await db.admin(`update feedback set created_at = now() - interval '5 minutes' where user_id = 'usr'`);
  const pending = await call<{ id: string }[]>("feedback_pending_emails", ["right-secret"]);
  expect(pending.length).toBe(1);
  const id = pending[0].id;

  for (let i = 0; i < 5; i++) await call("feedback_mark_emailed", ["right-secret", id, false]);
  expect((await call<unknown[]>("feedback_pending_emails", ["right-secret"])).length).toBe(1);
  await call("feedback_mark_emailed", ["right-secret", id, false]);
  expect(await call<unknown[]>("feedback_pending_emails", ["right-secret"])).toEqual([]);

  const { id: next } = await send("usr", "Second message here");
  await db.admin(`update feedback set created_at = now() - interval '5 minutes' where id = $1`, [next]);
  await call("feedback_mark_emailed", ["right-secret", next, true]);
  expect(await call<unknown[]>("feedback_pending_emails", ["right-secret"])).toEqual([]);
  await expect(call("feedback_mark_emailed", ["wrong", next, true])).rejects.toThrow(/invalid backend secret/);
});

test("only moderators and admins reply; the sender sees the reply", async () => {
  const { id } = await send("usr", "How do I save a phrase?");
  for (const who of ["ed", "view", "usr"]) {
    await expect(call("admin_reply_feedback", ["right-secret", who, id, "Tap the star."])).rejects.toThrow(/forbidden/);
  }
  await expect(call("admin_reply_feedback", ["right-secret", "mod", id, " "])).rejects.toThrow(/missing_value/);
  await expect(
    call("admin_reply_feedback", ["right-secret", "mod", "00000000-0000-0000-0000-000000000000", "Hi"])
  ).rejects.toThrow(/not_found/);

  const res = await call<{ status: string; email: string }>("admin_reply_feedback", ["right-secret", "mod", id, "Tap the star."]);
  expect(res).toMatchObject({ status: "resolved", email: "u@x.com" });

  const mine = await call<{ id: string; reply: string }[]>("my_submissions", ["right-secret", "usr"]);
  expect(mine.find((m) => m.id === id)?.reply).toBe("Tap the star.");
  // Someone else never sees it.
  const other = await call<unknown[]>("my_submissions", ["right-secret", "someone-else"]);
  expect(other).toEqual([]);

  const queue = await call<{ feedback: { id: string; reply: string }[] }>("admin_moderation", ["right-secret", "adm"]);
  expect(queue.feedback.find((f) => f.id === id)?.reply).toBe("Tap the star.");
  const audit = await db.admin(`select 1 from admin_audit_log where action = 'feedback_replied'`);
  expect(audit.length).toBe(1);
});

test("app users can't read or change the inbox directly", async () => {
  const anon = await db.as("anon", (q) => q(`select * from feedback`));
  expect(anon.length).toBe(0);
  const updated = await db.as("anon", (q) => q(`update feedback set reply = 'x' returning id`).catch(() => []));
  expect(updated.length).toBe(0);
});
