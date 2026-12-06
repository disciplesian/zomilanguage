-- History sync across iPhone, Android and the website.
--
-- user_sync keeps one row per signed-in account with its translation history.
-- This adds `deleted`: the keys of translations the person removed (with when),
-- so a delete on one device is not brought back by another device's copy.
-- upsert_user_sync now leaves any part it is given as null unchanged, so a
-- client that does not use the glossary cannot wipe it.
-- Still reached only by the app's backend with the backend secret.

alter table public.user_sync add column if not exists deleted jsonb not null default '[]'::jsonb;

drop function if exists public.upsert_user_sync(text, text, jsonb, jsonb);

create or replace function public.upsert_user_sync(
  p_secret text,
  p_user_id text,
  p_glossary jsonb default null,
  p_translations jsonb default null,
  p_deleted jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare v_updated_at timestamptz;
begin
  perform zomi_verify(p_secret);
  if p_user_id is null or length(p_user_id) = 0 or length(p_user_id) > 128 then
    raise exception 'invalid user id';
  end if;
  insert into user_sync (user_id, glossary, translations, deleted, updated_at)
  values (
    p_user_id,
    coalesce(p_glossary, '[]'::jsonb),
    coalesce(p_translations, '[]'::jsonb),
    coalesce(p_deleted, '[]'::jsonb),
    now()
  )
  on conflict (user_id) do update set
    glossary = coalesce(p_glossary, user_sync.glossary),
    translations = coalesce(p_translations, user_sync.translations),
    deleted = coalesce(p_deleted, user_sync.deleted),
    updated_at = now()
  returning updated_at into v_updated_at;
  return jsonb_build_object('updatedAt', v_updated_at);
end;
$$;
