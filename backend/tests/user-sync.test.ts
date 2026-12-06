// Who may read and write synced history after history-sync-tombstones.sql.
// The copy rebuilds user_sync, the backend secret check and the old upsert as
// they are live, then replays only the new migration. Run with `bun test`.
import { afterAll, expect, test } from "bun:test";
import { join } from "path";

import { createTestDatabase } from "./rls-harness";

const LIVE = `
create table public.backend_config (key text primary key, value text not null);
insert into public.backend_config (key, value) values ('backend_secret', 'right-secret');
alter table public.backend_config enable row level security;
create table public.user_sync (user_id text primary key, glossary jsonb default '[]'::jsonb, translations jsonb default '[]'::jsonb, updated_at timestamptz default now());
alter table public.user_sync enable row level security;
create function public.zomi_verify(p_secret text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_secret is null or p_secret <> (select value from backend_config where key = 'backend_secret') then
    raise exception 'invalid backend secret';
  end if;
end; $$;
create function public.upsert_user_sync(p_secret text, p_user_id text, p_glossary jsonb, p_translations jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  insert into user_sync (user_id, glossary, translations, updated_at) values (p_user_id, coalesce(p_glossary, '[]'), coalesce(p_translations, '[]'), now())
  on conflict (user_id) do update set glossary = excluded.glossary, translations = excluded.translations, updated_at = now();
  return '{}'::jsonb;
end; $$;
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["history-sync-tombstones.sql"],
});

afterAll(() => db.close());

const ALICE = "11111111-1111-1111-1111-111111111111";

async function row(userId: string) {
  const rows = await db.admin<{ glossary: unknown; translations: unknown; deleted: unknown }>(
    "select glossary, translations, deleted from user_sync where user_id = $1",
    [userId]
  );
  return rows[0];
}

test("the backend with the right secret saves history and deletions", async () => {
  await db.admin(
    `select upsert_user_sync('right-secret', $1, '[{"term":"tui"}]'::jsonb, '[{"key":"a"}]'::jsonb, '[{"key":"b","deletedAt":5}]'::jsonb)`,
    [ALICE]
  );
  const saved = await row(ALICE);
  expect(saved.glossary).toEqual([{ term: "tui" }]);
  expect(saved.translations).toEqual([{ key: "a" }]);
  expect(saved.deleted).toEqual([{ key: "b", deletedAt: 5 }]);
});

test("a push without the glossary keeps the saved glossary", async () => {
  await db.admin(
    `select upsert_user_sync('right-secret', $1, null, '[{"key":"c"}]'::jsonb, '[]'::jsonb)`,
    [ALICE]
  );
  const saved = await row(ALICE);
  expect(saved.glossary).toEqual([{ term: "tui" }]);
  expect(saved.translations).toEqual([{ key: "c" }]);
  expect(saved.deleted).toEqual([]);
});

test("a wrong or missing secret is refused and changes nothing", async () => {
  await expect(
    db.admin(`select upsert_user_sync('wrong', $1, null, '[]'::jsonb, null)`, [ALICE])
  ).rejects.toThrow(/invalid backend secret/);
  await expect(
    db.admin(`select upsert_user_sync(null, $1, null, '[]'::jsonb, null)`, [ALICE])
  ).rejects.toThrow(/invalid backend secret/);
  expect((await row(ALICE)).translations).toEqual([{ key: "c" }]);
});

test("an empty user id is refused", async () => {
  await expect(
    db.admin(`select upsert_user_sync('right-secret', '', null, '[]'::jsonb, null)`)
  ).rejects.toThrow(/invalid user id/);
});

test("signed-out visitors and signed-in users cannot read synced history directly", async () => {
  const anonRows = await db.as("anon", (q) => q("select * from user_sync"));
  expect(anonRows).toEqual([]);
  const aliceRows = await db.as({ userId: ALICE }, (q) => q("select * from user_sync"));
  expect(aliceRows).toEqual([]);
});
