-- Document translation (Zomi Translator 2.0).
--  * user_documents: each signed-in user's translated documents, section by
--    section (original + translation + how each section was answered).
--  * document_usage: documents started per user per week. Deleting a document
--    does not give the allowance back.
--  * document_settings: the weekly limit and the longest document (admins).
--  * document_user_limits: a per-user weekly limit set by an admin.
-- Every table is locked (RLS on, no policies); only SECURITY DEFINER RPCs
-- that verify the backend secret reach them. Weeks start Monday 00:00 UTC.
-- Safe to re-run.

create table if not exists public.document_settings (
  id integer primary key default 1 check (id = 1),
  weekly_limit integer not null default 3 check (weekly_limit between 0 and 1000),
  max_words integer not null default 7000 check (max_words between 100 and 100000),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
insert into public.document_settings (id) values (1) on conflict (id) do nothing;
alter table public.document_settings enable row level security;
revoke all on public.document_settings from anon, authenticated;

create table if not exists public.document_user_limits (
  user_id text primary key,
  weekly_limit integer not null check (weekly_limit between 0 and 1000),
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.document_user_limits enable row level security;
revoke all on public.document_user_limits from anon, authenticated;

create table if not exists public.document_usage (
  user_id text not null,
  week_start date not null,
  count integer not null default 0,
  words integer not null default 0,
  primary key (user_id, week_start)
);
alter table public.document_usage enable row level security;
revoke all on public.document_usage from anon, authenticated;

create table if not exists public.user_documents (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  title text not null default '',
  source_lang text not null,
  target_lang text not null,
  word_count integer not null default 0,
  section_count integer not null default 0,
  sections_done integer not null default 0,
  sections jsonb not null default '[]'::jsonb,
  status text not null default 'translating' check (status in ('translating', 'done', 'failed')),
  words_total integer not null default 0,
  words_verified integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists user_documents_user_idx on public.user_documents (user_id, created_at desc);
alter table public.user_documents enable row level security;
revoke all on public.user_documents from anon, authenticated;

-- Start of the current allowance week (Monday 00:00 UTC).
create or replace function public.document_week_start()
returns date
language sql
stable
as $$ select (date_trunc('week', now() at time zone 'utc'))::date $$;

-- Internal: the allowance for one user (no secret check; not granted).
create or replace function public.document_allowance_for(p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date := document_week_start();
  v_limit integer;
  v_max integer;
  v_used integer;
begin
  select weekly_limit, max_words into v_limit, v_max from document_settings where id = 1;
  v_limit := coalesce((select weekly_limit from document_user_limits where user_id = p_user_id), v_limit, 3);
  v_max := coalesce(v_max, 7000);
  v_used := coalesce((select count from document_usage where user_id = p_user_id and week_start = v_week), 0);
  return jsonb_build_object(
    'limit', v_limit,
    'used', v_used,
    'remaining', greatest(0, v_limit - v_used),
    'maxWords', v_max,
    'resetAt', ((v_week + 7)::timestamp at time zone 'utc')
  );
end;
$$;

create or replace function public.document_allowance(p_secret text, p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return document_allowance_for(p_user_id);
end;
$$;

-- Backend: claim one document from the week's allowance and save it.
-- Returns {id, allowance} or {error: 'limit_reached'|'too_long', allowance}.
create or replace function public.create_user_document(
  p_secret text,
  p_user_id text,
  p_title text,
  p_source_lang text,
  p_target_lang text,
  p_word_count integer,
  p_sections jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date := document_week_start();
  v_allow jsonb;
  v_id uuid;
  v_count integer;
begin
  perform zomi_verify(p_secret);
  if coalesce(length(trim(p_user_id)), 0) = 0 then
    raise exception 'missing user';
  end if;
  v_count := coalesce(jsonb_array_length(p_sections), 0);
  if v_count = 0 or v_count > 400 then
    raise exception 'invalid sections';
  end if;
  -- Lock this user's week so two uploads at once can't both take the last slot.
  insert into document_usage (user_id, week_start) values (p_user_id, v_week)
    on conflict (user_id, week_start) do nothing;
  perform 1 from document_usage where user_id = p_user_id and week_start = v_week for update;
  v_allow := document_allowance_for(p_user_id);
  if coalesce(p_word_count, 0) > (v_allow->>'maxWords')::int then
    return jsonb_build_object('error', 'too_long', 'allowance', v_allow);
  end if;
  if (v_allow->>'remaining')::int <= 0 then
    return jsonb_build_object('error', 'limit_reached', 'allowance', v_allow);
  end if;
  update document_usage
    set count = count + 1, words = words + greatest(0, coalesce(p_word_count, 0))
    where user_id = p_user_id and week_start = v_week;
  insert into user_documents (user_id, title, source_lang, target_lang, word_count, section_count, sections)
  values (
    p_user_id,
    left(coalesce(nullif(trim(p_title), ''), 'Document'), 160),
    left(coalesce(p_source_lang, 'english'), 24),
    left(coalesce(p_target_lang, 'zomi'), 24),
    greatest(0, coalesce(p_word_count, 0)),
    v_count,
    p_sections
  )
  returning id into v_id;
  delete from document_usage where week_start < v_week - 400;
  return jsonb_build_object('id', v_id, 'allowance', document_allowance_for(p_user_id));
end;
$$;

-- Backend: store one translated section of the caller's own document.
create or replace function public.save_document_section(
  p_secret text,
  p_user_id text,
  p_id uuid,
  p_index integer,
  p_translation text,
  p_kind text,
  p_words_total integer,
  p_words_verified integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_doc user_documents%rowtype;
  v_section jsonb;
  v_was_done boolean;
  v_done integer;
  v_total integer;
  v_verified integer;
  v_status text;
begin
  perform zomi_verify(p_secret);
  select * into v_doc from user_documents where id = p_id and user_id = p_user_id for update;
  if not found then
    raise exception 'not found';
  end if;
  if p_index < 0 or p_index >= v_doc.section_count then
    raise exception 'invalid section';
  end if;
  v_section := v_doc.sections -> p_index;
  v_was_done := (v_section ? 'translation') and v_section->>'translation' is not null;
  v_section := v_section || jsonb_build_object(
    'translation', left(coalesce(p_translation, ''), 200000),
    'kind', case when p_kind in ('correction', 'verified', 'memory', 'ai') then p_kind else 'ai' end,
    'wordsTotal', greatest(0, coalesce(p_words_total, 0)),
    'wordsVerified', greatest(0, least(coalesce(p_words_verified, 0), coalesce(p_words_total, 0)))
  );
  update user_documents set sections = jsonb_set(sections, array[p_index::text], v_section)
    where id = p_id;
  select
    count(*) filter (where s->>'translation' is not null),
    coalesce(sum((s->>'wordsTotal')::int), 0),
    coalesce(sum((s->>'wordsVerified')::int), 0)
  into v_done, v_total, v_verified
  from user_documents d, jsonb_array_elements(d.sections) s
  where d.id = p_id;
  v_status := case when v_done >= v_doc.section_count then 'done' else 'translating' end;
  update user_documents
    set sections_done = v_done, words_total = v_total, words_verified = v_verified,
        status = v_status, updated_at = now()
    where id = p_id;
  return jsonb_build_object(
    'status', v_status, 'sectionsDone', v_done, 'sectionCount', v_doc.section_count,
    'wordsTotal', v_total, 'wordsVerified', v_verified, 'replaced', v_was_done
  );
end;
$$;

-- Backend: the caller's documents (newest first, without the text).
create or replace function public.list_user_documents(p_secret text, p_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'title', title, 'source', source_lang, 'target', target_lang,
      'wordCount', word_count, 'sectionCount', section_count, 'sectionsDone', sections_done,
      'status', status, 'wordsTotal', words_total, 'wordsVerified', words_verified,
      'createdAt', created_at, 'updatedAt', updated_at
    ) order by created_at desc)
    from (select * from user_documents where user_id = p_user_id order by created_at desc limit 500) d
  ), '[]'::jsonb);
end;
$$;

-- Backend: one of the caller's documents, with every section.
create or replace function public.get_user_document(p_secret text, p_user_id text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  return (
    select jsonb_build_object(
      'id', id, 'title', title, 'source', source_lang, 'target', target_lang,
      'wordCount', word_count, 'sectionCount', section_count, 'sectionsDone', sections_done,
      'status', status, 'wordsTotal', words_total, 'wordsVerified', words_verified,
      'sections', sections, 'createdAt', created_at, 'updatedAt', updated_at
    )
    from user_documents where id = p_id and user_id = p_user_id
  );
end;
$$;

create or replace function public.rename_user_document(p_secret text, p_user_id text, p_id uuid, p_title text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  update user_documents
    set title = left(coalesce(nullif(trim(p_title), ''), 'Document'), 160), updated_at = now()
    where id = p_id and user_id = p_user_id;
  return found;
end;
$$;

create or replace function public.mark_user_document_failed(p_secret text, p_user_id text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  update user_documents set status = 'failed', updated_at = now()
    where id = p_id and user_id = p_user_id and status = 'translating';
end;
$$;

create or replace function public.delete_user_document(p_secret text, p_user_id text, p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  delete from user_documents where id = p_id and user_id = p_user_id;
  return found;
end;
$$;

-- Admin (admins and editors): limits and usage.
create or replace function public.admin_document_overview(p_secret text, p_admin_user_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_week date := document_week_start();
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('weeklyLimit', weekly_limit, 'maxWords', max_words,
                                           'updatedAt', updated_at) from document_settings where id = 1),
    'week', jsonb_build_object(
      'start', v_week,
      'documents', coalesce((select sum(count) from document_usage where week_start = v_week), 0),
      'words', coalesce((select sum(words) from document_usage where week_start = v_week), 0),
      'people', (select count(*) from document_usage where week_start = v_week and count > 0)
    ),
    'totals', jsonb_build_object(
      'documents', (select count(*) from user_documents),
      'done', (select count(*) from user_documents where status = 'done'),
      'translating', (select count(*) from user_documents where status = 'translating'),
      'failed', (select count(*) from user_documents where status = 'failed'),
      'wordsTotal', coalesce((select sum(words_total) from user_documents), 0),
      'wordsVerified', coalesce((select sum(words_verified) from user_documents), 0)
    ),
    'userLimits', coalesce((
      select jsonb_agg(jsonb_build_object('userId', l.user_id, 'weeklyLimit', l.weekly_limit,
                                          'email', p.email, 'updatedAt', l.updated_at)
                       order by l.updated_at desc)
      from document_user_limits l left join portal_users p on p.user_id = l.user_id
    ), '[]'::jsonb)
  );
end;
$$;

-- Admin only: change the weekly limit and the longest document.
create or replace function public.admin_set_document_settings(
  p_secret text,
  p_admin_user_id text,
  p_weekly_limit integer,
  p_max_words integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  if not exists (select 1 from public.portal_users where user_id = p_admin_user_id and role = 'admin') then
    raise exception 'forbidden';
  end if;
  update document_settings
    set weekly_limit = greatest(0, least(coalesce(p_weekly_limit, weekly_limit), 1000)),
        max_words = greatest(100, least(coalesce(p_max_words, max_words), 100000)),
        updated_by = p_admin_user_id,
        updated_at = now()
    where id = 1;
  insert into public.admin_audit_log (action, user_id, details)
  values ('set_document_settings', p_admin_user_id,
          jsonb_build_object('weeklyLimit', p_weekly_limit, 'maxWords', p_max_words));
  return (select jsonb_build_object('weeklyLimit', weekly_limit, 'maxWords', max_words)
          from document_settings where id = 1);
end;
$$;

-- Admin only: a weekly limit for one person (null removes it).
create or replace function public.admin_set_user_document_limit(
  p_secret text,
  p_admin_user_id text,
  p_user_id text,
  p_weekly_limit integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform zomi_verify(p_secret);
  if not exists (select 1 from public.portal_users where user_id = p_admin_user_id and role = 'admin') then
    raise exception 'forbidden';
  end if;
  if p_weekly_limit is null then
    delete from document_user_limits where user_id = p_user_id;
  else
    insert into document_user_limits (user_id, weekly_limit, updated_by)
    values (p_user_id, greatest(0, least(p_weekly_limit, 1000)), p_admin_user_id)
    on conflict (user_id) do update
      set weekly_limit = excluded.weekly_limit, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into public.admin_audit_log (action, user_id, details)
  values ('set_user_document_limit', p_admin_user_id,
          jsonb_build_object('target', p_user_id, 'weeklyLimit', p_weekly_limit));
end;
$$;

revoke all on function public.document_week_start() from public;
revoke all on function public.document_allowance_for(text) from public, anon, authenticated;
revoke all on function public.document_allowance(text, text) from public;
revoke all on function public.create_user_document(text, text, text, text, text, integer, jsonb) from public;
revoke all on function public.save_document_section(text, text, uuid, integer, text, text, integer, integer) from public;
revoke all on function public.list_user_documents(text, text) from public;
revoke all on function public.get_user_document(text, text, uuid) from public;
revoke all on function public.rename_user_document(text, text, uuid, text) from public;
revoke all on function public.mark_user_document_failed(text, text, uuid) from public;
revoke all on function public.delete_user_document(text, text, uuid) from public;
revoke all on function public.admin_document_overview(text, text) from public;
revoke all on function public.admin_set_document_settings(text, text, integer, integer) from public;
revoke all on function public.admin_set_user_document_limit(text, text, text, integer) from public;
grant execute on function public.document_allowance(text, text) to anon, authenticated;
grant execute on function public.create_user_document(text, text, text, text, text, integer, jsonb) to anon, authenticated;
grant execute on function public.save_document_section(text, text, uuid, integer, text, text, integer, integer) to anon, authenticated;
grant execute on function public.list_user_documents(text, text) to anon, authenticated;
grant execute on function public.get_user_document(text, text, uuid) to anon, authenticated;
grant execute on function public.rename_user_document(text, text, uuid, text) to anon, authenticated;
grant execute on function public.mark_user_document_failed(text, text, uuid) to anon, authenticated;
grant execute on function public.delete_user_document(text, text, uuid) to anon, authenticated;
grant execute on function public.admin_document_overview(text, text) to anon, authenticated;
grant execute on function public.admin_set_document_settings(text, text, integer, integer) to anon, authenticated;
grant execute on function public.admin_set_user_document_limit(text, text, text, integer) to anon, authenticated;
