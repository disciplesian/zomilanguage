-- "My reports and feedback" status list and staff push alerts.
-- Runs after moderation.sql. Tables are locked (RLS on, no policies); the
-- backend reaches them only through these SECURITY DEFINER functions, which
-- check the backend secret. Safe to run again.

-- 1. Staff devices that get an alert for each new suggestion, report or feedback.
create table if not exists public.staff_push_devices (
  device_token text primary key,
  user_id text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists staff_push_devices_user_idx on public.staff_push_devices (user_id);
alter table public.staff_push_devices enable row level security;

-- 2. A person's own submissions, newest first, with one shared status:
-- new, in_progress, resolved or closed. Staff notes stay internal.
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
              f.created_at as "createdAt", f.updated_at as "updatedAt"
       from feedback f where f.user_id = p_user_id order by f.created_at desc limit 30)
      union all
      (select 'report', r.id::text, left(r.source_text, 80), left(r.translated_text, 80),
              case r.status when 'open' then 'new' when 'fixed' then 'resolved' else 'closed' end,
              r.created_at, coalesce(r.handled_at, r.created_at)
       from translation_reports r where r.reporter_id = p_user_id order by r.created_at desc limit 30)
      union all
      (select 'suggestion', w.id::text, w.zomi, w.english,
              case w.status when 'pending' then 'new' when 'approved' then 'resolved' else 'closed' end,
              w.created_at, w.updated_at
       from word_contribution w where w.user_id = p_user_id order by w.created_at desc limit 30)
    ) s
  ), '[]'::jsonb);
end; $$;

-- 3. Staff register a device; p_enabled null keeps the current choice.
create or replace function public.register_staff_push(
  p_secret text, p_user_id text, p_device_token text, p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_enabled boolean;
begin
  perform zomi_verify(p_secret);
  if not zomi_can(p_user_id, 'view') then raise exception 'forbidden'; end if;
  if coalesce(p_device_token, '') !~ '^[0-9a-fA-F]{32,200}$' then raise exception 'invalid_token'; end if;
  insert into staff_push_devices (device_token, user_id, enabled)
  values (lower(p_device_token), p_user_id, coalesce(p_enabled, true))
  on conflict (device_token) do update set
    user_id = excluded.user_id,
    enabled = case
      when p_enabled is not null then p_enabled
      when staff_push_devices.user_id = excluded.user_id then staff_push_devices.enabled
      else true end,
    updated_at = now()
  returning enabled into v_enabled;
  return jsonb_build_object('enabled', v_enabled);
end; $$;

-- Sign-out: the device stops getting staff alerts.
create or replace function public.forget_push_device(p_secret text, p_device_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  delete from staff_push_devices where device_token = lower(coalesce(p_device_token, ''));
end; $$;

-- Devices to alert. review = suggestions and reports (content or moderate);
-- feedback = moderate. Roles are checked now, so a removed role stops alerts.
create or replace function public.staff_push_targets(p_secret text, p_kind text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform zomi_verify(p_secret);
  if p_kind not in ('review', 'feedback') then raise exception 'invalid_kind'; end if;
  return coalesce((
    select jsonb_agg(d.device_token)
    from (select device_token, user_id from staff_push_devices
          where enabled order by updated_at desc limit 200) d
    where case p_kind
      when 'review' then zomi_can(d.user_id, 'content') or zomi_can(d.user_id, 'moderate')
      else zomi_can(d.user_id, 'moderate') end
  ), '[]'::jsonb);
end; $$;

-- 4. Grants: the backend calls these with the public key plus the secret.
revoke all on function public.my_submissions(text, text) from public;
revoke all on function public.register_staff_push(text, text, text, boolean) from public;
revoke all on function public.forget_push_device(text, text) from public;
revoke all on function public.staff_push_targets(text, text) from public;
grant execute on function public.my_submissions(text, text) to anon, authenticated;
grant execute on function public.register_staff_push(text, text, text, boolean) to anon, authenticated;
grant execute on function public.forget_push_device(text, text) to anon, authenticated;
grant execute on function public.staff_push_targets(text, text) to anon, authenticated;
