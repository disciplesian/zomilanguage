-- Contact inbox: staff replies, and email delivery that is retried until it
-- reaches the owner. Builds on moderation.sql and submissions-push.sql.
-- Every function checks the backend secret; staff functions re-check roles.

-- 1. Columns. Rows that already exist were emailed (or never will be), so they
--    start as emailed; new rows start as not emailed until the backend marks them.
alter table public.feedback add column if not exists emailed boolean not null default true;
alter table public.feedback alter column emailed set default false;
alter table public.feedback add column if not exists email_attempts integer not null default 0;
alter table public.feedback add column if not exists reply text not null default '';
alter table public.feedback add column if not exists replied_by text;
alter table public.feedback add column if not exists replied_at timestamptz;
create index if not exists feedback_unemailed_idx on public.feedback (created_at) where not emailed;

-- 2. The backend marks a message emailed, or counts a failed attempt.
create or replace function public.feedback_mark_emailed(p_secret text, p_id uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if p_ok then
    update feedback set emailed = true where id = p_id;
  else
    update feedback set email_attempts = email_attempts + 1 where id = p_id and not emailed;
  end if;
end; $$;

-- 3. Messages whose email has not gone out yet: from the last 3 days, at least a
--    minute old (the first send may still be running), and at most 6 attempts.
create or replace function public.feedback_pending_emails(p_secret text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'type', f.type, 'title', f.title,
      'content', f.content, 'email', f.contact_email) order by f.created_at)
    from (select * from feedback
          where not emailed and email_attempts < 6
            and created_at > now() - interval '3 days'
            and created_at < now() - interval '1 minute'
          order by created_at limit 20) f
  ), '[]'::jsonb);
end; $$;

-- 4. Staff reply. The reply is shown to the sender under My messages, and a
--    message that was still open is marked resolved.
create or replace function public.admin_reply_feedback(
  p_secret text, p_admin_user_id text, p_id uuid, p_reply text
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row feedback%rowtype;
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_admin_user_id, 'moderate') then raise exception 'forbidden'; end if;
  if length(trim(coalesce(p_reply, ''))) < 2 then raise exception 'missing_value'; end if;
  update feedback set
    reply = left(trim(p_reply), 4000),
    replied_by = p_admin_user_id,
    replied_at = now(),
    status = case when status in ('new', 'in_progress') then 'resolved' else status end,
    handled_by = p_admin_user_id,
    handled_at = now(),
    updated_at = now()
  where id = p_id
  returning * into v_row;
  if v_row.id is null then raise exception 'not_found'; end if;
  insert into moderation_action (moderator_id, target_type, target_id, action, reason)
  values (p_admin_user_id, 'feedback', p_id::text, 'replied', left(trim(p_reply), 300));
  insert into admin_audit_log (action, user_id, details)
  values ('feedback_replied', p_admin_user_id, jsonb_build_object('id', p_id));
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'email', v_row.contact_email);
end; $$;

-- 5. The staff queue now carries the reply and email delivery state.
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
        'reply', f.reply, 'repliedAt', f.replied_at, 'emailed', f.emailed,
        'createdAt', f.created_at) order by f.created_at desc)
      from (select * from feedback order by (status in ('new', 'in_progress')) desc, created_at desc limit 100) f
      left join portal_users p on p.user_id = f.user_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    'reports', case when v_review then coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'sourceText', r.source_text,
        'translatedText', r.translated_text, 'sourceLang', r.source_lang, 'targetLang', r.target_lang,
        'reason', r.reason, 'signedIn', r.signed_in, 'createdAt', r.created_at) order by r.created_at)
      from (select * from translation_reports where status = 'open' order by created_at limit 100) r
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end; $$;

-- 6. My messages: the sender sees the team's reply.
create or replace function public.my_submissions(p_secret text, p_user_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if length(trim(coalesce(p_user_id, ''))) = 0 or p_user_id like 'net:%' then
    raise exception 'missing_value';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(s) order by s."createdAt" desc)
    from (
      (select 'feedback' as kind, f.id::text as id,
              coalesce(nullif(f.title, ''), left(f.content, 80)) as title,
              f.type as detail, f.status as status,
              f.created_at as "createdAt", f.updated_at as "updatedAt",
              f.reply as reply, f.replied_at as "repliedAt"
       from feedback f where f.user_id = p_user_id order by f.created_at desc limit 30)
      union all
      (select 'report', r.id::text, left(r.source_text, 80), left(r.translated_text, 80),
              case r.status when 'open' then 'new' when 'fixed' then 'resolved' else 'closed' end,
              r.created_at, coalesce(r.handled_at, r.created_at), '', null::timestamptz
       from translation_reports r where r.reporter_id = p_user_id order by r.created_at desc limit 30)
      union all
      (select 'suggestion', w.id::text, w.zomi, w.english,
              case w.status when 'pending' then 'new' when 'approved' then 'resolved' else 'closed' end,
              w.created_at, w.updated_at, '', null::timestamptz
       from word_contribution w where w.user_id = p_user_id order by w.created_at desc limit 30)
    ) s
  ), '[]'::jsonb);
end; $$;

revoke all on function public.feedback_mark_emailed(text, uuid, boolean) from public;
revoke all on function public.feedback_pending_emails(text) from public;
revoke all on function public.admin_reply_feedback(text, text, uuid, text) from public;
grant execute on function public.feedback_mark_emailed(text, uuid, boolean) to anon, authenticated;
grant execute on function public.feedback_pending_emails(text) to anon, authenticated;
grant execute on function public.admin_reply_feedback(text, text, uuid, text) to anon, authenticated;
