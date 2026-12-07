-- Learn tab progress (Zomi Translator 2.0): flashcard boxes, practice days,
-- streak and totals for each signed-in user, so they follow the person to
-- every device. The table is locked (RLS on, no policies); only SECURITY
-- DEFINER RPCs that verify the backend secret reach it. Safe to re-run.

create table if not exists public.user_learning (
  user_id text primary key,
  progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_learning enable row level security;
revoke all on public.user_learning from anon, authenticated;

create or replace function public.get_user_learning(p_secret text, p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return (select progress from user_learning where user_id = p_user_id);
end;
$$;

create or replace function public.save_user_learning(p_secret text, p_user_id text, p_progress jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
begin
  perform zomi_verify(p_secret);
  if coalesce(length(trim(p_user_id)), 0) = 0 then
    raise exception 'missing user';
  end if;
  if p_progress is null or jsonb_typeof(p_progress) <> 'object' then
    raise exception 'invalid progress';
  end if;
  if length(p_progress::text) > 500000 then
    raise exception 'progress too large';
  end if;
  insert into user_learning (user_id, progress, updated_at)
    values (p_user_id, p_progress, v_now)
    on conflict (user_id) do update set progress = excluded.progress, updated_at = v_now;
  return v_now;
end;
$$;

revoke all on function public.get_user_learning(text, text) from public;
revoke all on function public.save_user_learning(text, text, jsonb) from public;
grant execute on function public.get_user_learning(text, text) to anon, authenticated;
grant execute on function public.save_user_learning(text, text, jsonb) to anon, authenticated;
