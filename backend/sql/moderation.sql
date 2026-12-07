-- Moderation: review queue (word suggestions), feedback inbox, reported
-- translations and announcements. Runs after roles.sql (zomi_can, zomi_verify).
-- Every table is locked (RLS on, no policies); the backend reaches them only
-- through these SECURITY DEFINER functions, which check the backend secret and
-- the caller's capability, and log each staff action.
-- Capabilities: suggestions approve = content, reject = content or moderate;
-- feedback and reports = moderate (a report fixed as a correction also needs
-- content, which the correction function checks); announcements = manage.
-- Safe to run again.

-- 1. Tables and columns.
alter table public.feedback add column if not exists contact_email text not null default '';
alter table public.feedback add column if not exists staff_note text not null default '';
alter table public.feedback add column if not exists handled_by text;
alter table public.feedback add column if not exists handled_at timestamptz;
alter table public.feedback enable row level security;

alter table public.word_contribution enable row level security;
alter table public.moderation_action enable row level security;

create table if not exists public.translation_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id text not null,
  signed_in boolean not null default false,
  source_text text not null,
  translated_text text not null,
  source_lang text not null default 'zomi',
  target_lang text not null default 'english',
  reason text not null default '',
  status text not null default 'open' check (status in ('open', 'fixed', 'dismissed')),
  handled_by text,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists translation_reports_status_idx on public.translation_reports (status, created_at desc);
create index if not exists translation_reports_reporter_idx on public.translation_reports (reporter_id, created_at desc);
alter table public.translation_reports enable row level security;

create index if not exists word_contribution_user_idx on public.word_contribution (user_id, created_at desc);
create index if not exists feedback_user_idx on public.feedback (user_id, created_at desc);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  platform text not null default 'all' check (platform in ('all', 'ios', 'android', 'web')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.announcements enable row level security;

-- 2. Public submissions, capped per person per day so they can't flood the queue.
create or replace function public.submit_translation_report(
  p_secret text, p_reporter_id text, p_signed_in boolean,
  p_source_text text, p_translated_text text, p_source_lang text, p_target_lang text, p_reason text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform zomi_verify(p_secret);
  if length(trim(coalesce(p_reporter_id, ''))) = 0
     or length(trim(coalesce(p_source_text, ''))) = 0
     or length(trim(coalesce(p_translated_text, ''))) = 0 then
    raise exception 'missing_value';
  end if;
  if (select count(*) from translation_reports
      where reporter_id = p_reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'daily_limit';
  end if;
  insert into translation_reports (reporter_id, signed_in, source_text, translated_text, source_lang, target_lang, reason)
  values (left(p_reporter_id, 128), coalesce(p_signed_in, false), left(trim(p_source_text), 2000),
          left(trim(p_translated_text), 4000), left(coalesce(p_source_lang, 'zomi'), 24),
          left(coalesce(p_target_lang, 'english'), 24), left(coalesce(p_reason, ''), 500))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.submit_word_suggestion(
  p_secret text, p_user_id text, p_zomi text, p_english text, p_example text, p_part_of_speech text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform zomi_verify(p_secret);
  if length(trim(coalesce(p_user_id, ''))) = 0
     or length(trim(coalesce(p_zomi, ''))) = 0
     or length(trim(coalesce(p_english, ''))) = 0 then
    raise exception 'missing_value';
  end if;
  if (select count(*) from word_contribution
      where user_id = p_user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'daily_limit';
  end if;
  insert into word_contribution (user_id, zomi, english, example, part_of_speech, status, votes)
  values (left(p_user_id, 128), left(trim(p_zomi), 100), left(trim(p_english), 200),
          nullif(left(trim(coalesce(p_example, '')), 500), ''),
          nullif(left(trim(coalesce(p_part_of_speech, '')), 50), ''), 'pending', 0)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.submit_feedback(
  p_secret text, p_user_id text, p_contact_email text, p_type text, p_title text,
  p_content text, p_device_info text, p_app_version text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform zomi_verify(p_secret);
  if length(trim(coalesce(p_user_id, ''))) = 0 or length(trim(coalesce(p_content, ''))) = 0 then
    raise exception 'missing_value';
  end if;
  if (select count(*) from feedback
      where user_id = p_user_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'daily_limit';
  end if;
  insert into feedback (user_id, contact_email, type, title, content, device_info, app_version, status)
  values (left(p_user_id, 128), left(coalesce(p_contact_email, ''), 200),
          case when p_type in ('bug', 'feature', 'translation', 'general') then p_type else 'general' end,
          left(trim(coalesce(p_title, '')), 200), left(trim(p_content), 4000),
          left(coalesce(p_device_info, ''), 300), left(coalesce(p_app_version, ''), 40), 'new')
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.list_announcements(p_secret text, p_platform text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'platform', platform,
                                        'startsAt', starts_at, 'endsAt', ends_at) order by starts_at desc)
    from (select * from announcements
          where starts_at <= now() and (ends_at is null or ends_at > now())
            and (platform = 'all' or platform = coalesce(p_platform, 'all'))
          order by starts_at desc limit 5) a
  ), '[]'::jsonb);
end; $$;

-- 3. Staff: everything waiting, in one call. Lists are filtered by capability.
create or replace function public.admin_moderation(p_secret text, p_admin_user_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_review boolean := zomi_can(p_admin_user_id, 'content') or zomi_can(p_admin_user_id, 'moderate');
  v_moderate boolean := zomi_can(p_admin_user_id, 'moderate');
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'view') then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'counts', jsonb_build_object(
      'suggestions', (select count(*) from word_contribution where status = 'pending'),
      'feedback', (select count(*) from feedback where status in ('new', 'in_progress')),
      'reports', (select count(*) from translation_reports where status = 'open')
    ),
    'suggestions', case when v_review then coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'zomi', w.zomi, 'english', w.english,
        'example', w.example, 'partOfSpeech', w.part_of_speech, 'createdAt', w.created_at,
        'by', coalesce(p.name, p.email, 'Guest')) order by w.created_at)
      from (select * from word_contribution where status = 'pending' order by created_at limit 100) w
      left join portal_users p on p.user_id = w.user_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'feedback', case when v_moderate then coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'type', f.type, 'title', f.title, 'content', f.content,
        'status', f.status, 'staffNote', f.staff_note, 'appVersion', f.app_version, 'deviceInfo', f.device_info,
        'email', coalesce(nullif(f.contact_email, ''), p.email, ''), 'name', p.name,
        'createdAt', f.created_at) order by f.created_at desc)
      from (select * from feedback order by (status in ('new', 'in_progress')) desc, created_at desc limit 100) f
      left join portal_users p on p.user_id = f.user_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'reports', case when v_moderate then coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'sourceText', r.source_text,
        'translatedText', r.translated_text, 'sourceLang', r.source_lang, 'targetLang', r.target_lang,
        'reason', r.reason, 'signedIn', r.signed_in, 'createdAt', r.created_at) order by r.created_at)
      from (select * from translation_reports where status = 'open' order by created_at limit 100) r
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end; $$;

create or replace function public.admin_decide_suggestion(
  p_secret text, p_admin_user_id text, p_id uuid, p_decision text, p_zomi text, p_english text, p_note text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row word_contribution%rowtype;
begin
  perform zomi_verify(p_secret);
  if p_decision = 'approved' then
    if not zomi_can(p_admin_user_id, 'content') then raise exception 'forbidden'; end if;
  elsif p_decision = 'rejected' then
    if not (zomi_can(p_admin_user_id, 'content') or zomi_can(p_admin_user_id, 'moderate')) then
      raise exception 'forbidden';
    end if;
  else
    raise exception 'invalid_decision';
  end if;
  update word_contribution set
    status = p_decision,
    zomi = coalesce(nullif(left(trim(coalesce(p_zomi, '')), 100), ''), zomi),
    english = coalesce(nullif(left(trim(coalesce(p_english, '')), 200), ''), english),
    moderator_note = left(coalesce(p_note, ''), 300),
    moderator_id = p_admin_user_id,
    updated_at = now()
  where id = p_id and status = 'pending'
  returning * into v_row;
  if v_row.id is null then raise exception 'not_pending'; end if;
  insert into moderation_action (moderator_id, target_type, target_id, action, reason)
  values (p_admin_user_id, 'word_contribution', p_id::text, p_decision, left(coalesce(p_note, ''), 300));
  insert into admin_audit_log (action, user_id, details)
  values ('suggestion_' || p_decision, p_admin_user_id,
          jsonb_build_object('id', p_id, 'zomi', v_row.zomi, 'english', v_row.english));
  return jsonb_build_object('id', v_row.id, 'zomi', v_row.zomi, 'english', v_row.english, 'status', v_row.status);
end; $$;

create or replace function public.admin_update_feedback(
  p_secret text, p_admin_user_id text, p_id uuid, p_status text, p_note text
)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'moderate') then raise exception 'forbidden'; end if;
  if p_status not in ('new', 'in_progress', 'resolved', 'closed') then raise exception 'invalid_status'; end if;
  update feedback set status = p_status, staff_note = left(coalesce(p_note, staff_note), 1000),
    handled_by = p_admin_user_id, handled_at = now(), updated_at = now()
  where id = p_id;
  if not found then raise exception 'not_found'; end if;
  insert into moderation_action (moderator_id, target_type, target_id, action, reason)
  values (p_admin_user_id, 'feedback', p_id::text, p_status, left(coalesce(p_note, ''), 300));
  insert into admin_audit_log (action, user_id, details)
  values ('feedback_' || p_status, p_admin_user_id, jsonb_build_object('id', p_id));
end; $$;

create or replace function public.admin_resolve_report(
  p_secret text, p_admin_user_id text, p_id uuid, p_status text
)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'moderate') and not (p_status = 'fixed' and zomi_can(p_admin_user_id, 'content')) then
    raise exception 'forbidden';
  end if;
  if p_status not in ('fixed', 'dismissed') then raise exception 'invalid_status'; end if;
  update translation_reports set status = p_status, handled_by = p_admin_user_id, handled_at = now()
  where id = p_id and status = 'open';
  if not found then raise exception 'not_open'; end if;
  insert into moderation_action (moderator_id, target_type, target_id, action, reason)
  values (p_admin_user_id, 'translation_report', p_id::text, p_status, '');
  insert into admin_audit_log (action, user_id, details)
  values ('report_' || p_status, p_admin_user_id, jsonb_build_object('id', p_id));
end; $$;

create or replace function public.admin_list_announcements(p_secret text, p_admin_user_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'view') then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'body', body, 'platform', platform,
      'startsAt', starts_at, 'endsAt', ends_at, 'createdAt', created_at) order by starts_at desc)
    from (select * from announcements order by starts_at desc limit 50) a
  ), '[]'::jsonb);
end; $$;

create or replace function public.admin_save_announcement(
  p_secret text, p_admin_user_id text, p_id uuid, p_title text, p_body text,
  p_platform text, p_starts_at timestamptz, p_ends_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'manage') then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 or length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'missing_value';
  end if;
  if p_platform not in ('all', 'ios', 'android', 'web') then raise exception 'invalid_platform'; end if;
  if p_ends_at is not null and p_ends_at <= coalesce(p_starts_at, now()) then raise exception 'invalid_dates'; end if;
  if p_id is null then
    insert into announcements (title, body, platform, starts_at, ends_at, created_by)
    values (left(trim(p_title), 120), left(trim(p_body), 1000), p_platform, coalesce(p_starts_at, now()), p_ends_at, p_admin_user_id)
    returning id into v_id;
  else
    update announcements set title = left(trim(p_title), 120), body = left(trim(p_body), 1000),
      platform = p_platform, starts_at = coalesce(p_starts_at, starts_at), ends_at = p_ends_at, updated_at = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'not_found'; end if;
  end if;
  insert into admin_audit_log (action, user_id, details)
  values ('save_announcement', p_admin_user_id,
          jsonb_build_object('id', v_id, 'title', left(trim(p_title), 120), 'platform', p_platform));
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.admin_delete_announcement(p_secret text, p_admin_user_id text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'manage') then raise exception 'forbidden'; end if;
  delete from announcements where id = p_id;
  insert into admin_audit_log (action, user_id, details)
  values ('delete_announcement', p_admin_user_id, jsonb_build_object('id', p_id));
end; $$;

-- 4. Grants: the backend calls these with the public key plus the secret.
revoke all on function public.submit_translation_report(text, text, boolean, text, text, text, text, text) from public;
revoke all on function public.submit_word_suggestion(text, text, text, text, text, text) from public;
revoke all on function public.submit_feedback(text, text, text, text, text, text, text, text) from public;
revoke all on function public.list_announcements(text, text) from public;
revoke all on function public.admin_moderation(text, text) from public;
revoke all on function public.admin_decide_suggestion(text, text, uuid, text, text, text, text) from public;
revoke all on function public.admin_update_feedback(text, text, uuid, text, text) from public;
revoke all on function public.admin_resolve_report(text, text, uuid, text) from public;
revoke all on function public.admin_list_announcements(text, text) from public;
revoke all on function public.admin_save_announcement(text, text, uuid, text, text, text, timestamptz, timestamptz) from public;
revoke all on function public.admin_delete_announcement(text, text, uuid) from public;
grant execute on function public.submit_translation_report(text, text, boolean, text, text, text, text, text) to anon, authenticated;
grant execute on function public.submit_word_suggestion(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.submit_feedback(text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.list_announcements(text, text) to anon, authenticated;
grant execute on function public.admin_moderation(text, text) to anon, authenticated;
grant execute on function public.admin_decide_suggestion(text, text, uuid, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_update_feedback(text, text, uuid, text, text) to anon, authenticated;
grant execute on function public.admin_resolve_report(text, text, uuid, text) to anon, authenticated;
grant execute on function public.admin_list_announcements(text, text) to anon, authenticated;
grant execute on function public.admin_save_announcement(text, text, uuid, text, text, text, timestamptz, timestamptz) to anon, authenticated;
grant execute on function public.admin_delete_announcement(text, text, uuid) to anon, authenticated;
