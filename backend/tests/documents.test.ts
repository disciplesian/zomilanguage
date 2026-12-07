// Who may reach documents and the weekly allowance after documents.sql.
// The setup rebuilds the backend secret check, portal_users and the audit log
// as they are live, then replays only the documents migration. `bun test`.
import { afterAll, expect, test } from "bun:test";
import { join } from "path";

import { createTestDatabase } from "./rls-harness";

const LIVE = `
create table public.backend_config (key text primary key, value text not null);
insert into public.backend_config (key, value) values ('backend_secret', 'right-secret');
alter table public.backend_config enable row level security;
create function public.zomi_verify(p_secret text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_secret is null or p_secret <> (select value from backend_config where key = 'backend_secret') then
    raise exception 'invalid backend secret';
  end if;
end; $$;
create table public.portal_users (user_id text primary key, email text not null default '', role text not null default 'user');
alter table public.portal_users enable row level security;
insert into public.portal_users (user_id, email, role) values
  ('admin-1', 'a@example.com', 'admin'), ('editor-1', 'e@example.com', 'editor'), ('user-1', 'u@example.com', 'user');
create table public.admin_audit_log (id uuid primary key default gen_random_uuid(), action text not null, user_id text not null, email text not null default '', details jsonb not null default '{}', created_at timestamptz default now());
alter table public.admin_audit_log enable row level security;
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["documents.sql", "roles.sql"],
});

afterAll(() => db.close());

const ALICE = "alice";
const BOB = "bob";
const SECTIONS = JSON.stringify([{ text: "Hello." }, { text: "Water." }]);

async function create(userId: string, words = 10) {
  const [row] = await db.admin<{ r: Record<string, unknown> }>(
    `select create_user_document('right-secret', $1, 'Letter', 'english', 'zomi', $2, $3::jsonb) as r`,
    [userId, words, SECTIONS]
  );
  return row.r as { id?: string; error?: string; allowance: { remaining: number; used: number; limit: number } };
}

test("signed-in apps and visitors can't read or change the document tables", async () => {
  for (const caller of ["anon", { userId: "11111111-1111-1111-1111-111111111111" }] as const) {
    for (const table of ["user_documents", "document_usage", "document_settings", "document_user_limits"]) {
      await expect(db.as(caller, (q) => q(`select * from ${table}`))).rejects.toThrow(/permission denied/);
    }
    await expect(
      db.as(caller, (q) => q(`select document_allowance_for('alice')`))
    ).rejects.toThrow(/permission denied/);
  }
});

test("a wrong or missing secret is refused", async () => {
  await expect(db.admin(`select document_allowance('wrong', 'alice')`)).rejects.toThrow(/invalid backend secret/);
  await expect(
    db.as("anon", (q) => q(`select create_user_document(null, 'alice', 't', 'english', 'zomi', 5, '[{"text":"a"}]')`))
  ).rejects.toThrow(/invalid backend secret/);
  await expect(db.admin(`select list_user_documents('wrong', 'alice')`)).rejects.toThrow(/invalid backend secret/);
});

test("three documents a week, then the limit; deleting does not give one back", async () => {
  const first = await create(ALICE);
  expect(first.id).toBeTruthy();
  expect(first.allowance.remaining).toBe(2);
  await create(ALICE);
  await db.admin(`select delete_user_document('right-secret', $1, $2::uuid)`, [ALICE, first.id]);
  const third = await create(ALICE);
  expect(third.allowance.remaining).toBe(0);
  const fourth = await create(ALICE);
  expect(fourth.error).toBe("limit_reached");
  expect(fourth.id).toBeUndefined();
  // Bob has his own allowance.
  expect((await create(BOB)).allowance.remaining).toBe(2);
});

test("a document over the longest allowed is refused without using the allowance", async () => {
  const res = await create("carol", 7001);
  expect(res.error).toBe("too_long");
  expect(res.allowance.used).toBe(0);
});

test("people only see, save into, rename and delete their own documents", async () => {
  const mine = await create("dana");
  const [other] = await db.admin<{ r: unknown }>(`select get_user_document('right-secret', 'erin', $1::uuid) as r`, [mine.id]);
  expect(other.r).toBeNull();
  await expect(
    db.admin(`select save_document_section('right-secret', 'erin', $1::uuid, 0, 'x', 'ai', 1, 0)`, [mine.id])
  ).rejects.toThrow(/not found/);
  const [renamed] = await db.admin<{ r: boolean }>(`select rename_user_document('right-secret', 'erin', $1::uuid, 'Hacked') as r`, [mine.id]);
  expect(renamed.r).toBe(false);
  const [deleted] = await db.admin<{ r: boolean }>(`select delete_user_document('right-secret', 'erin', $1::uuid) as r`, [mine.id]);
  expect(deleted.r).toBe(false);
  const [list] = await db.admin<{ r: unknown[] }>(`select list_user_documents('right-secret', 'erin') as r`);
  expect(list.r).toEqual([]);
});

test("saving every section finishes the document and adds up coverage", async () => {
  const doc = await create("frank");
  const [a] = await db.admin<{ r: { status: string } }>(
    `select save_document_section('right-secret', 'frank', $1::uuid, 0, 'Chibai.', 'verified', 1, 1) as r`,
    [doc.id]
  );
  expect(a.r.status).toBe("translating");
  const [b] = await db.admin<{ r: { status: string; wordsTotal: number; wordsVerified: number } }>(
    `select save_document_section('right-secret', 'frank', $1::uuid, 1, 'Tui.', 'ai', 4, 2) as r`,
    [doc.id]
  );
  expect(b.r).toMatchObject({ status: "done", wordsTotal: 5, wordsVerified: 3 });
  await expect(
    db.admin(`select save_document_section('right-secret', 'frank', $1::uuid, 2, 'x', 'ai', 1, 0)`, [doc.id])
  ).rejects.toThrow(/invalid section/);
});

test("only admins change limits; editors may read the overview; users neither", async () => {
  await expect(
    db.admin(`select admin_set_document_settings('right-secret', 'editor-1', 5, 7000)`)
  ).rejects.toThrow(/forbidden/);
  await expect(db.admin(`select admin_set_document_settings('right-secret', 'user-1', 5, 7000)`)).rejects.toThrow(/forbidden/);
  await expect(db.admin(`select admin_document_overview('right-secret', 'user-1')`)).rejects.toThrow(/forbidden/);
  await expect(db.admin(`select admin_set_user_document_limit('right-secret', 'editor-1', 'alice', 9)`)).rejects.toThrow(/forbidden/);
  const [ov] = await db.admin<{ r: { settings: { weeklyLimit: number } } }>(`select admin_document_overview('right-secret', 'editor-1') as r`);
  expect(ov.r.settings.weeklyLimit).toBe(3);

  await db.admin(`select admin_set_document_settings('right-secret', 'admin-1', 5, 9000)`);
  const [allow] = await db.admin<{ r: { limit: number; maxWords: number } }>(`select document_allowance('right-secret', 'gina') as r`);
  expect(allow.r).toMatchObject({ limit: 5, maxWords: 9000 });

  await db.admin(`select admin_set_user_document_limit('right-secret', 'admin-1', 'gina', 1)`);
  const [one] = await db.admin<{ r: { limit: number } }>(`select document_allowance('right-secret', 'gina') as r`);
  expect(one.r.limit).toBe(1);
  const audit = await db.admin<{ action: string }>(`select action from admin_audit_log order by created_at`);
  expect(audit.map((a) => a.action)).toEqual(["set_document_settings", "set_user_document_limit"]);
});
