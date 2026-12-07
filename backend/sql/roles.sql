-- Staff roles and the permanent super admin.
--
-- Roles, most to least access:
--   superadmin  only sianpu@zomi.net, granted only when the server has confirmed a
--               Google identity in the zomi.net Workspace (p_super_verified).
--   admin       users, blocking, announcements, document limits; gives
--               editor / moderator / viewer, never admin.
--   editor      dictionary, corrections, word roots, phrasebook, content, review queue.
--   moderator   feedback, reported translations, suggestions, blocking abusers.
--   viewer      read-only dashboards.
--   user        everyone else.
--
-- Capabilities (zomi_can): view, content, moderate, manage, super.
-- Safe to run again.

-- 1. Allowed roles, and the super admin is only ever that one address, once.
alter table public.portal_users drop constraint if exists portal_users_role_check;
alter table public.portal_users add constraint portal_users_role_check
  check (role in ('user', 'viewer', 'moderator', 'editor', 'admin', 'superadmin'));

alter table public.portal_users drop constraint if exists portal_users_superadmin_email_check;
alter table public.portal_users add constraint portal_users_superadmin_email_check
  check (role <> 'superadmin' or lower(email) = 'sianpu@zomi.net');

create unique index if not exists portal_users_one_superadmin
  on public.portal_users ((role)) where role = 'superadmin';

-- 2. Role and capability helpers.
create or replace function public.zomi_role(p_user_id text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select role from public.portal_users where user_id = p_user_id), 'user');
$$;

create or replace function public.zomi_can(p_user_id text, p_cap text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case p_cap
    when 'view'     then r in ('viewer', 'moderator', 'editor', 'admin', 'superadmin')
    when 'content'  then r in ('editor', 'admin', 'superadmin')
    when 'moderate' then r in ('moderator', 'admin', 'superadmin')
    when 'manage'   then r in ('admin', 'superadmin')
    when 'super'    then r = 'superadmin'
    else false
  end
  from (select public.zomi_role(p_user_id) as r) s;
$$;

create or replace function public.zomi_is_admin(p_user_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.zomi_can(p_user_id, 'manage');
$$;

revoke all on function public.zomi_role(text) from public, anon, authenticated;
revoke all on function public.zomi_can(text, text) from public, anon, authenticated;
revoke all on function public.zomi_is_admin(text) from public, anon, authenticated;

-- 3. Nobody can demote, rename or delete the super admin, and the role can only
--    be granted from inside ensure_portal_user after the server's Google check.
create or replace function public.zomi_guard_superadmin()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'superadmin' then
      raise exception 'superadmin_protected';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.role = 'superadmin'
     and (new.role <> 'superadmin' or lower(new.email) <> lower(old.email) or new.user_id <> old.user_id) then
    raise exception 'superadmin_protected';
  end if;
  if new.role = 'superadmin'
     and (tg_op = 'INSERT' or old.role <> 'superadmin')
     and coalesce(current_setting('zomi.grant_superadmin', true), '') <> 'on' then
    raise exception 'superadmin_grant_forbidden';
  end if;
  return new;
end;
$$;

drop trigger if exists portal_users_guard_superadmin on public.portal_users;
create trigger portal_users_guard_superadmin
  before insert or update or delete on public.portal_users
  for each row execute function public.zomi_guard_superadmin();

-- 4. Sign-in: no more "first user becomes admin". The super admin role is set
--    only when the server confirmed the Google Workspace identity.
create or replace function public.ensure_portal_user(
  p_secret text,
  p_user_id text,
  p_email text,
  p_name text,
  p_super_verified boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row portal_users%rowtype;
  v_super boolean := coalesce(p_super_verified, false)
                     and lower(trim(coalesce(p_email, ''))) = 'sianpu@zomi.net';
begin
  perform zomi_verify(p_secret);
  select * into v_row from portal_users where user_id = p_user_id;
  if v_row.user_id is null then
    insert into portal_users (user_id, email, name, role, verified, verification_status, verification_reason, requested_at, created_at)
    values (
      p_user_id,
      left(coalesce(p_email, ''), 200),
      nullif(left(coalesce(p_name, ''), 120), ''),
      'user',
      false, 'none', '', null, now()
    )
    on conflict (user_id) do nothing
    returning * into v_row;
    if v_row.user_id is null then
      select * into v_row from portal_users where user_id = p_user_id;
    end if;
  end if;

  if v_super and v_row.role <> 'superadmin' then
    perform set_config('zomi.grant_superadmin', 'on', true);
    update portal_users
      set role = 'superadmin', email = lower(trim(p_email))
      where user_id = p_user_id
      returning * into v_row;
    perform set_config('zomi.grant_superadmin', '', true);
    insert into admin_audit_log (action, user_id, email, details)
    values ('superadmin_confirmed', p_user_id, lower(trim(p_email)),
            jsonb_build_object('source', 'google_workspace'));
  end if;
  return to_jsonb(v_row);
end;
$$;

-- The previous signature stays for servers still running the old code, without
-- the first-user rule: it never grants the super admin.
create or replace function public.ensure_portal_user(p_secret text, p_user_id text, p_email text, p_name text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select public.ensure_portal_user(p_secret, p_user_id, p_email, p_name, false);
$$;

-- Callable only with the backend secret (zomi_verify), like every other backend RPC.
revoke all on function public.ensure_portal_user(text, text, text, text, boolean) from public;
revoke all on function public.ensure_portal_user(text, text, text, text) from public;
grant execute on function public.ensure_portal_user(text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.ensure_portal_user(text, text, text, text) to anon, authenticated;

-- 5. Role changes: admins give viewer / moderator / editor (or back to user);
--    only the super admin makes or removes admins; nobody touches the super admin
--    or their own role. Every change is written to the audit log.
drop function if exists public.admin_set_role(text, text, text, text);
create or replace function public.admin_set_role(
  p_secret text,
  p_admin_user_id text,
  p_target_user_id text,
  p_role text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller portal_users%rowtype;
  v_target portal_users%rowtype;
begin
  perform zomi_verify(p_secret);
  select * into v_caller from portal_users where user_id = p_admin_user_id;
  if v_caller.user_id is null or v_caller.role not in ('admin', 'superadmin') then
    raise exception 'forbidden';
  end if;
  if p_role is null or p_role not in ('user', 'viewer', 'moderator', 'editor', 'admin') then
    raise exception 'invalid role';
  end if;
  select * into v_target from portal_users where user_id = p_target_user_id;
  if v_target.user_id is null then
    raise exception 'not_found';
  end if;
  if v_target.role = 'superadmin' then
    raise exception 'superadmin_protected';
  end if;
  if v_target.user_id = v_caller.user_id then
    raise exception 'own_role';
  end if;
  if (p_role = 'admin' or v_target.role = 'admin') and v_caller.role <> 'superadmin' then
    raise exception 'superadmin_only';
  end if;
  if v_target.role = p_role then
    return jsonb_build_object('userId', v_target.user_id, 'email', v_target.email,
                              'from', v_target.role, 'to', p_role, 'changed', false);
  end if;

  update portal_users set role = p_role where user_id = v_target.user_id;
  insert into admin_audit_log (action, user_id, email, details)
  values ('role_change', v_caller.user_id, coalesce(v_caller.email, ''),
          jsonb_build_object('targetUserId', v_target.user_id, 'targetEmail', v_target.email,
                             'from', v_target.role, 'to', p_role,
                             'note', left(coalesce(p_note, ''), 300)));
  return jsonb_build_object('userId', v_target.user_id, 'email', v_target.email,
                            'from', v_target.role, 'to', p_role, 'changed', true);
end;
$$;

revoke all on function public.admin_set_role(text, text, text, text, text) from public;
grant execute on function public.admin_set_role(text, text, text, text, text) to anon, authenticated;

-- 6. Point every existing admin function at the capability its job needs.
--    Rewrites the live definitions in place (whatever file created them), so the
--    old "admin only" / "admin or moderator" checks become role-aware.
do $$
declare
  v_map jsonb := jsonb_build_object(
    'admin_overview', 'view',
    'admin_gemini_usage', 'view',
    'admin_client_problems', 'view',
    'admin_dictionary_history', 'view',
    'admin_verified_coverage', 'view',
    'admin_document_overview', 'view',
    'admin_upsert_correction', 'content',
    'admin_delete_correction', 'content',
    'admin_dismiss_missing_word', 'content',
    'admin_publish_dictionary', 'content',
    'admin_log_dictionary_export', 'content',
    'admin_block_client', 'moderate',
    'admin_unblock_client', 'moderate',
    'admin_users', 'manage',
    'admin_set_verification', 'manage',
    'admin_set_document_settings', 'manage',
    'admin_set_user_document_limit', 'manage',
    'admin_audit_log', 'super'
  );
  v_fn record;
  v_def text;
  v_new text;
  v_cap text;
begin
  for v_fn in
    select p.oid, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and v_map ? p.proname
  loop
    v_cap := v_map ->> v_fn.proname;
    v_def := pg_get_functiondef(v_fn.oid);
    v_new := regexp_replace(v_def, 'zomi_is_admin\(p_admin_user_id\)',
                            format('zomi_can(p_admin_user_id, %L)', v_cap), 'gi');
    v_new := regexp_replace(
      v_new,
      'exists\s*\(\s*select 1 from (public\.)?portal_users\s+where user_id = p_admin_user_id and role (in \([^)]*\)|= ''[a-z]+'')\s*\)',
      format('zomi_can(p_admin_user_id, %L)', v_cap),
      'gi'
    );
    -- An already rewritten function keeps its capability up to date too.
    v_new := regexp_replace(v_new, 'zomi_can\(p_admin_user_id, ''[a-z]+''\)',
                            format('zomi_can(p_admin_user_id, %L)', v_cap), 'gi');
    if v_new <> v_def then
      execute v_new;
    end if;
  end loop;
end;
$$;
