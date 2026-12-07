// Who may reach saved collections after collections.sql. `bun test collections.test`.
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
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["collections.sql"],
});

afterAll(() => db.close());

test("signed-in apps and visitors can't read or change saved collections directly", async () => {
  for (const caller of ["anon", { userId: "11111111-1111-1111-1111-111111111111" }] as const) {
    await expect(db.as(caller, (q) => q(`select * from user_collections`))).rejects.toThrow(/permission denied/);
    await expect(
      db.as(caller, (q) => q(`insert into user_collections (user_id, data) values ('x', '{}')`))
    ).rejects.toThrow(/permission denied/);
  }
});

test("a wrong or missing secret is refused", async () => {
  await expect(db.admin(`select get_user_collections('wrong', 'alice')`)).rejects.toThrow(/invalid backend secret/);
  await expect(db.admin(`select save_user_collections(null, 'alice', '{}'::jsonb)`)).rejects.toThrow(/invalid backend secret/);
});

test("each person gets back only their own collections", async () => {
  await db.admin(`select save_user_collections('right-secret', 'alice', '{"collections": {"a": 1}}'::jsonb)`);
  await db.admin(`select save_user_collections('right-secret', 'bob', '{"collections": {"b": 2}}'::jsonb)`);
  await db.admin(`select save_user_collections('right-secret', 'alice', '{"collections": {"a": 3}}'::jsonb)`);
  const [a] = await db.admin<{ r: { collections: Record<string, number> } | null }>(`select get_user_collections('right-secret', 'alice') as r`);
  const [b] = await db.admin<{ r: { collections: Record<string, number> } | null }>(`select get_user_collections('right-secret', 'bob') as r`);
  const [none] = await db.admin<{ r: unknown }>(`select get_user_collections('right-secret', 'carol') as r`);
  expect(a.r?.collections.a).toBe(3);
  expect(b.r?.collections.b).toBe(2);
  expect(none.r).toBeNull();
});

test("an empty user id or oversized data is refused", async () => {
  await expect(db.admin(`select save_user_collections('right-secret', '', '{}'::jsonb)`)).rejects.toThrow(/missing user/);
  await expect(
    db.admin(`select save_user_collections('right-secret', 'alice', jsonb_build_object('pad', repeat('x', 2100000)))`)
  ).rejects.toThrow(/too large/);
});
