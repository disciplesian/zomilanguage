-- Verified-first translation (Zomi Translator 2.0).
--  * translation_corrections: admin-saved exact answers that always win
--    (also how "Add to dictionary" makes a missing word verified at once).
--  * missing_words: single words the verified dictionary lacked (word only,
--    never the sentence, never who asked), so admins can fill the gaps.
--  * translation_sources_daily: how each answer was produced, per day.
-- Every table is locked (RLS on, no policies); only SECURITY DEFINER RPCs
-- that verify the backend secret reach them. Safe to re-run.

create table if not exists public.translation_corrections (
  id bigserial primary key,
  source_key text not null,
  source_lang text not null,
  target_lang text not null,
  source_text text not null,
  translation text not null,
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_key, source_lang, target_lang)
);
alter table public.translation_corrections enable row level security;
revoke all on public.translation_corrections from anon, authenticated;

create table if not exists public.missing_words (
  word text not null,
  source_lang text not null,
  hits integer not null default 0,
  dismissed boolean not null default false,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (word, source_lang)
);
alter table public.missing_words enable row level security;
revoke all on public.missing_words from anon, authenticated;

create table if not exists public.translation_sources_daily (
  day date not null,
  kind text not null check (kind in ('correction', 'verified', 'memory', 'ai')),
  count integer not null default 0,
  words_total integer not null default 0,
  words_verified integer not null default 0,
  primary key (day, kind)
);
alter table public.translation_sources_daily enable row level security;
revoke all on public.translation_sources_daily from anon, authenticated;

-- Backend: every correction, for the in-memory lookup (refreshed each minute).
create or replace function public.list_translation_corrections(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'key', source_key, 'source', source_lang, 'target', target_lang,
      'text', source_text, 'translation', translation, 'note', note,
      'createdBy', created_by, 'updatedAt', updated_at
    ) order by updated_at desc)
    from (select * from public.translation_corrections order by updated_at desc limit 20000) c
  ), '[]'::jsonb);
end;
$$;

-- Backend: buffered signals from translations (missing words + source counts).
create or replace function public.record_translation_signals(
  p_secret text,
  p_missing jsonb,
  p_sources jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  item jsonb;
begin
  perform zomi_verify(p_secret);
  for item in select * from jsonb_array_elements(coalesce(p_missing, '[]'::jsonb)) limit 500 loop
    if length(coalesce(item->>'word', '')) between 2 and 40 then
      insert into public.missing_words (word, source_lang, hits)
      values (
        lower(left(item->>'word', 40)),
        case when item->>'source' = 'zomi' then 'zomi' else 'english' end,
        greatest(1, least(coalesce((item->>'hits')::int, 1), 10000))
      )
      on conflict (word, source_lang) do update
        set hits = public.missing_words.hits + excluded.hits,
            last_seen = now();
    end if;
  end loop;
  for item in select * from jsonb_array_elements(coalesce(p_sources, '[]'::jsonb)) limit 10 loop
    if item->>'kind' in ('correction', 'verified', 'memory', 'ai') then
      insert into public.translation_sources_daily (day, kind, count, words_total, words_verified)
      values (
        current_date,
        item->>'kind',
        greatest(0, least(coalesce((item->>'count')::int, 0), 1000000)),
        greatest(0, least(coalesce((item->>'wordsTotal')::int, 0), 100000000)),
        greatest(0, least(coalesce((item->>'wordsVerified')::int, 0), 100000000))
      )
      on conflict (day, kind) do update
        set count = public.translation_sources_daily.count + excluded.count,
            words_total = public.translation_sources_daily.words_total + excluded.words_total,
            words_verified = public.translation_sources_daily.words_verified + excluded.words_verified;
    end if;
  end loop;
  delete from public.translation_sources_daily where day < current_date - 400;
end;
$$;

-- Admin: save (or replace) a correction. Admins and moderators (editors).
create or replace function public.admin_upsert_correction(
  p_secret text,
  p_admin_user_id text,
  p_source_key text,
  p_source_lang text,
  p_target_lang text,
  p_source_text text,
  p_translation text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
  if length(trim(coalesce(p_source_key, ''))) = 0 or length(trim(coalesce(p_translation, ''))) = 0 then
    raise exception 'missing value';
  end if;
  insert into public.translation_corrections
    (source_key, source_lang, target_lang, source_text, translation, note, created_by)
  values (
    left(trim(p_source_key), 2000),
    left(coalesce(p_source_lang, 'english'), 24),
    left(coalesce(p_target_lang, 'zomi'), 24),
    left(trim(p_source_text), 2000),
    left(trim(p_translation), 4000),
    left(coalesce(p_note, ''), 300),
    p_admin_user_id
  )
  on conflict (source_key, source_lang, target_lang) do update
    set translation = excluded.translation,
        source_text = excluded.source_text,
        note = excluded.note,
        created_by = excluded.created_by,
        updated_at = now()
  returning id into v_id;
  -- A missing word that now has an answer leaves the queue.
  update public.missing_words set dismissed = true
    where word = lower(trim(p_source_key)) and source_lang = coalesce(p_source_lang, 'english');
  insert into public.admin_audit_log (action, user_id, details)
  values ('save_correction', p_admin_user_id,
          jsonb_build_object('id', v_id, 'source', p_source_lang, 'target', p_target_lang,
                             'text', left(trim(p_source_text), 120)));
  return jsonb_build_object('id', v_id);
end;
$$;

create or replace function public.admin_delete_correction(
  p_secret text,
  p_admin_user_id text,
  p_id bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
  delete from public.translation_corrections where id = p_id;
  insert into public.admin_audit_log (action, user_id, details)
  values ('delete_correction', p_admin_user_id, jsonb_build_object('id', p_id));
end;
$$;

-- Admin: verified coverage (answer sources per day) and the missing-word queue.
create or replace function public.admin_verified_coverage(
  p_secret text,
  p_admin_user_id text,
  p_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(row_to_json(t) order by t.day)
      from (
        select day, kind, count, words_total as "wordsTotal", words_verified as "wordsVerified"
        from public.translation_sources_daily
        where day >= current_date - v_days
      ) t
    ), '[]'::jsonb),
    'missing', coalesce((
      select jsonb_agg(row_to_json(m))
      from (
        select word, source_lang as source, hits, first_seen as "firstSeen", last_seen as "lastSeen"
        from public.missing_words
        where not dismissed
        order by hits desc, last_seen desc
        limit 200
      ) m
    ), '[]'::jsonb),
    'corrections', (select count(*) from public.translation_corrections)
  );
end;
$$;

create or replace function public.admin_dismiss_missing_word(
  p_secret text,
  p_admin_user_id text,
  p_word text,
  p_source_lang text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
  update public.missing_words set dismissed = true
    where word = lower(trim(p_word)) and source_lang = p_source_lang;
  insert into public.admin_audit_log (action, user_id, details)
  values ('dismiss_missing_word', p_admin_user_id, jsonb_build_object('word', lower(trim(p_word))));
end;
$$;

revoke all on function public.list_translation_corrections(text) from public;
revoke all on function public.record_translation_signals(text, jsonb, jsonb) from public;
revoke all on function public.admin_upsert_correction(text, text, text, text, text, text, text, text) from public;
revoke all on function public.admin_delete_correction(text, text, bigint) from public;
revoke all on function public.admin_verified_coverage(text, text, integer) from public;
revoke all on function public.admin_dismiss_missing_word(text, text, text, text) from public;
grant execute on function public.list_translation_corrections(text) to anon, authenticated;
grant execute on function public.record_translation_signals(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.admin_upsert_correction(text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_delete_correction(text, text, bigint) to anon, authenticated;
grant execute on function public.admin_verified_coverage(text, text, integer) to anon, authenticated;
grant execute on function public.admin_dismiss_missing_word(text, text, text, text) to anon, authenticated;
