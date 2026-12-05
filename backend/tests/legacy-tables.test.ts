// Who may reach the legacy backend tables after lock-down-legacy-tables.sql.
// The copy rebuilds the five tables with the open policies they had live, then
// replays only the lock-down migration. Run with `bun test` in backend/tests.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "path";

import { createTestDatabase } from "./rls-harness";

const LIVE_TABLES = `
create table public.feedback (id uuid primary key default gen_random_uuid(), user_id text, type text not null, title text not null, content text not null, device_info text, app_version text, status text default 'new', created_at timestamptz default now(), updated_at timestamptz default now());
create table public.moderation_action (id uuid primary key default gen_random_uuid(), moderator_id text not null, target_type text not null, target_id text not null, action text not null, reason text, created_at timestamptz default now());
create table public.translation_history (id uuid primary key default gen_random_uuid(), user_id text not null, source_text text not null, translated_text text not null, source_language text default 'english', target_language text default 'english', translation_type text default 'text', is_favorite boolean default false, file_name text, file_thumbnail text, created_at timestamptz default now());
create table public.user_stats (user_id text primary key, translations_count int default 0, contributions_count int default 0, posts_count int default 0, replies_count int default 0, points int default 0, updated_at timestamptz default now());
create table public.word_contribution (id uuid primary key default gen_random_uuid(), user_id text not null, zomi text not null, english text not null, pronunciation text, example text, part_of_speech text, category text, dialect_specific text, status text default 'pending', votes int default 0, moderator_note text, moderator_id text, created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.feedback enable row level security;
alter table public.moderation_action enable row level security;
alter table public.translation_history enable row level security;
alter table public.user_stats enable row level security;
alter table public.word_contribution enable row level security;
create policy "anon insert feedback" on public.feedback for insert with check (true);
create policy "anon read feedback" on public.feedback for select using (true);
create policy "anon update feedback" on public.feedback for update using (true) with check (true);
create policy "anon insert moderation actions" on public.moderation_action for insert with check (true);
create policy "anon delete translation history" on public.translation_history for delete using (true);
create policy "anon insert translation history" on public.translation_history for insert with check (true);
create policy "anon read translation history" on public.translation_history for select using (true);
create policy "anon update translation history" on public.translation_history for update using (true) with check (true);
create policy "anon all user stats2" on public.user_stats for insert with check (true);
create policy "anon all user stats" on public.user_stats for select using (true);
create policy "anon all user stats3" on public.user_stats for update using (true) with check (true);
create policy "anon insert word contributions" on public.word_contribution for insert with check (true);
create policy "anon read word contributions" on public.word_contribution for select using (true);
create policy "anon update word contributions" on public.word_contribution for update using (true) with check (true);
`;

const db = await createTestDatabase({
  auth: "rork",
  setup: LIVE_TABLES,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["lock-down-legacy-tables.sql"],
});
const callers = [
  ["a signed-out visitor", "anon"],
  ["a signed-in user", { userId: "usr_alice" }],
] as const;

beforeAll(async () => {
  await db.admin(`insert into translation_history (user_id, source_text, translated_text) values ('dev_bob', 'water', 'tui')`);
  await db.admin(`insert into user_stats (user_id, points) values ('dev_bob', 10)`);
  await db.admin(`insert into word_contribution (user_id, zomi, english) values ('dev_bob', 'tui', 'water')`);
  await db.admin(`insert into feedback (user_id, type, title, content) values ('dev_bob', 'bug', 'Crash', 'Private details')`);
  await db.admin(`insert into moderation_action (moderator_id, target_type, target_id, action) values ('usr_admin', 'word', 'x', 'approve')`);
});

afterAll(() => db.close());

const TABLES = ["translation_history", "user_stats", "word_contribution", "feedback", "moderation_action"];

for (const [name, caller] of callers) {
  test(`${name} reads no rows from any locked table`, async () => {
    for (const table of TABLES) {
      expect(await db.as(caller, (q) => q(`select * from ${table}`))).toEqual([]);
    }
  });

  test(`${name} cannot add rows`, async () => {
    const inserts = [
      `insert into translation_history (user_id, source_text, translated_text) values ('x', 'a', 'b')`,
      `insert into user_stats (user_id, points) values ('x', 999)`,
      `insert into word_contribution (user_id, zomi, english) values ('x', 'a', 'b')`,
      `insert into feedback (type, title, content) values ('spam', 'spam', 'spam')`,
      `insert into moderation_action (moderator_id, target_type, target_id, action) values ('x', 'word', 'x', 'approve')`,
    ];
    for (const sql of inserts) {
      await expect(db.as(caller, (q) => q(sql))).rejects.toThrow(/row-level security/);
    }
  });

  test(`${name} cannot change or delete rows`, async () => {
    const writes = [
      `update translation_history set translated_text = 'hacked' returning id`,
      `delete from translation_history returning id`,
      `update user_stats set points = 99999 returning user_id`,
      `update word_contribution set status = 'approved' returning id`,
      `update feedback set content = 'hacked' returning id`,
    ];
    for (const sql of writes) {
      expect(await db.as(caller, (q) => q(sql))).toEqual([]);
    }
    expect(await db.admin(`select translated_text from translation_history`)).toEqual([{ translated_text: "tui" }]);
    expect(await db.admin(`select points from user_stats`)).toEqual([{ points: 10 }]);
    expect(await db.admin(`select status from word_contribution`)).toEqual([{ status: "pending" }]);
    expect(await db.admin(`select content from feedback`)).toEqual([{ content: "Private details" }]);
  });
}

test("the backend (service role) still reads and writes every table", async () => {
  await db.admin(`insert into feedback (type, title, content) values ('idea', 'More words', 'Please')`);
  await db.admin(`update user_stats set points = points + 1 where user_id = 'dev_bob'`);
  expect(await db.admin(`select count(*)::int as n from feedback`)).toEqual([{ n: 2 }]);
  expect(await db.admin(`select points from user_stats`)).toEqual([{ points: 11 }]);
});
