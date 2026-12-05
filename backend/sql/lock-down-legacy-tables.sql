-- Lock down the legacy tables behind the app's backend.
--
-- These tables had policies that let anyone holding the public (anon) key read,
-- add, change or delete every row. The app never reads them directly: the
-- backend does, now with the server-only service role key, which bypasses RLS.
-- RLS stays on and no public policy remains, so the public key reaches nothing.

drop policy if exists "anon read translation history" on public.translation_history;
drop policy if exists "anon insert translation history" on public.translation_history;
drop policy if exists "anon update translation history" on public.translation_history;
drop policy if exists "anon delete translation history" on public.translation_history;

drop policy if exists "anon all user stats" on public.user_stats;
drop policy if exists "anon all user stats2" on public.user_stats;
drop policy if exists "anon all user stats3" on public.user_stats;

drop policy if exists "anon read word contributions" on public.word_contribution;
drop policy if exists "anon insert word contributions" on public.word_contribution;
drop policy if exists "anon update word contributions" on public.word_contribution;

drop policy if exists "anon read feedback" on public.feedback;
drop policy if exists "anon insert feedback" on public.feedback;
drop policy if exists "anon update feedback" on public.feedback;

drop policy if exists "anon insert moderation actions" on public.moderation_action;

alter table public.translation_history enable row level security;
alter table public.user_stats enable row level security;
alter table public.word_contribution enable row level security;
alter table public.feedback enable row level security;
alter table public.moderation_action enable row level security;
