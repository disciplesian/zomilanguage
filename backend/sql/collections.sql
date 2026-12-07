-- Collections (Zomi Translator 2.0): each signed-in user's named word lists,
-- so they follow the person to every device. The table is locked (RLS on, no
-- policies); only SECURITY DEFINER RPCs that verify the backend secret reach
-- it. Safe to re-run.

create table if not exists public.user_collections (
  user_id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_collections enable row level security;
revoke all on public.user_collections from anon, authenticated;

create or replace function public.get_user_collections(p_secret text, p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return (select data from user_collections where user_id = p_user_id);
end;
$$;

create or replace function public.save_user_collections(p_secret text, p_user_id text, p_data jsonb)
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
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'invalid collections';
  end if;
  if length(p_data::text) > 2000000 then
    raise exception 'collections too large';
  end if;
  insert into user_collections (user_id, data, updated_at)
    values (p_user_id, p_data, v_now)
    on conflict (user_id) do update set data = excluded.data, updated_at = v_now;
  return v_now;
end;
$$;

revoke all on function public.get_user_collections(text, text) from public;
revoke all on function public.save_user_collections(text, text, jsonb) from public;
grant execute on function public.get_user_collections(text, text) to anon, authenticated;
grant execute on function public.save_user_collections(text, text, jsonb) to anon, authenticated;
