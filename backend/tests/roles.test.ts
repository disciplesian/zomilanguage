// Staff roles and the permanent super admin after roles.sql.
// The setup rebuilds the live tables and the old admin functions (admin-only
// checks and the "first user becomes admin" sign-in), then replays roles.sql.
// `bun test`.
import { afterAll, expect, test } from "bun:test";
import { join } from "path";

import { createTestDatabase } from "./rls-harness";

const LIVE = `
create table public.backend_config (key text primary key, value text not null);
insert into public.backend_config (key, value) values ('backend_secret', 'right-secret');
alter table public.backend_config enable row level security;
create function public.zomi_verify(p_secret text) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_secret is null or p_secret <> (select value from backend_config where key = 'backend_secret') then
    raise exception 'invalid backend secret';
  end if;
end; $$;

create table public.portal_users (
  user_id text primary key, email text not null default '', name text, role text not null default 'user',
  verified boolean not null default false, verification_status text not null default 'none',
  verification_reason text not null default '', requested_at timestamptz, created_at timestamptz default now(),
  constraint portal_users_role_check check (role in ('user', 'moderator', 'admin'))
);
alter table public.portal_users enable row level security;
create table public.admin_audit_log (id uuid primary key default gen_random_uuid(), action text not null, user_id text not null, email text not null default '', details jsonb not null default '{}', created_at timestamptz default now());
alter table public.admin_audit_log enable row level security;
create table public.blocked_clients (value text primary key);

create function public.zomi_is_admin(p_user_id text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from portal_users where user_id = p_user_id and role = 'admin');
$$;

-- The old sign-in: the first person to register became the admin.
create function public.ensure_portal_user(p_secret text, p_user_id text, p_email text, p_name text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_row portal_users%rowtype;
begin
  perform zomi_verify(p_secret);
  select * into v_row from portal_users where user_id = p_user_id;
  if v_row.user_id is null then
    insert into portal_users (user_id, email, name, role)
    values (p_user_id, p_email, p_name, case when not exists (select 1 from portal_users) then 'admin' else 'user' end)
    returning * into v_row;
  end if;
  return to_jsonb(v_row);
end; $$;

create function public.admin_set_role(p_secret text, p_admin_user_id text, p_target_user_id text, p_role text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_is_admin(p_admin_user_id) then raise exception 'forbidden'; end if;
  update portal_users set role = p_role where user_id = p_target_user_id;
end; $$;

create function public.admin_overview(p_secret text, p_admin_user_id text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  IF NOT zomi_is_admin(p_admin_user_id) THEN raise exception 'forbidden'; END IF;
  return jsonb_build_object('users', (select count(*) from portal_users));
end; $$;

create function public.admin_block_client(p_secret text, p_admin_user_id text, p_value text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  if not zomi_is_admin(p_admin_user_id) then raise exception 'forbidden'; end if;
  insert into blocked_clients (value) values (p_value) on conflict do nothing;
end; $$;

create function public.admin_upsert_correction(p_secret text, p_admin_user_id text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  if not exists (
    select 1 from public.portal_users
    where user_id = p_admin_user_id and role in ('admin', 'moderator')
  ) then
    raise exception 'forbidden';
  end if;
end; $$;

create function public.admin_users(p_secret text, p_admin_user_id text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  IF NOT zomi_is_admin(p_admin_user_id) THEN raise exception 'forbidden'; END IF;
  return '[]'::jsonb;
end; $$;

create function public.admin_audit_log(p_secret text, p_admin_user_id text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
begin
  perform zomi_verify(p_secret);
  IF NOT zomi_is_admin(p_admin_user_id) THEN raise exception 'forbidden'; END IF;
  return '[]'::jsonb;
end; $$;

grant execute on all functions in schema public to anon, authenticated;
`;

const db = await createTestDatabase({
  auth: "supabase",
  setup: LIVE,
  migrationsDir: join(import.meta.dir, "..", "sql"),
  only: ["roles.sql"],
});

afterAll(() => db.close());

const SUPER_EMAIL = "sianpu@zomi.net";

async function signIn(userId: string, email: string, superVerified: boolean | null = false) {
  const rows =
    superVerified === null
      ? await db.admin<{ r: { role: string } }>(
          `select ensure_portal_user('right-secret', $1, $2, 'Name') as r`,
          [userId, email]
        )
      : await db.admin<{ r: { role: string } }>(
          `select ensure_portal_user('right-secret', $1, $2, 'Name', $3) as r`,
          [userId, email, superVerified]
        );
  return rows[0].r.role;
}

async function setRole(caller: string, target: string, role: string, note = "") {
  const [row] = await db.admin<{ r: Record<string, unknown> }>(
    `select admin_set_role('right-secret', $1, $2, $3, $4) as r`,
    [caller, target, role, note]
  );
  return row.r;
}

async function roleOf(userId: string) {
  const [row] = await db.admin<{ role: string }>(`select role from portal_users where user_id = $1`, [userId]);
  return row?.role;
}

test("the first person to register no longer becomes an admin", async () => {
  expect(await signIn("first", "first@example.com", null)).toBe("user");
  expect(await signIn("second", "second@example.com", false)).toBe("user");
});

test("the super admin needs both the confirmed Google Workspace sign-in and the exact address", async () => {
  // The right address without the server's Google check (Apple, Facebook, email) gets nothing.
  expect(await signIn("super", SUPER_EMAIL, false)).toBe("user");
  expect(await signIn("super", SUPER_EMAIL, null)).toBe("user");
  // A confirmed Workspace sign-in with any other address gets nothing.
  expect(await signIn("lookalike", "sianpu@zomi.net.evil.com", true)).toBe("user");
  expect(await signIn("gmail", "sianpu@gmail.com", true)).toBe("user");
  // Both together make the super admin, and it is logged.
  expect(await signIn("super", SUPER_EMAIL, true)).toBe("superadmin");
  const audit = await db.admin(`select * from admin_audit_log where action = 'superadmin_confirmed'`);
  expect(audit.length).toBe(1);
  // A later sign-in through another method keeps the role.
  expect(await signIn("super", SUPER_EMAIL, false)).toBe("superadmin");
});

test("nobody can write the super admin role directly, and there is only one", async () => {
  await expect(db.admin(`update portal_users set role = 'superadmin' where user_id = 'first'`)).rejects.toThrow();
  await expect(
    db.admin(`insert into portal_users (user_id, email, role) values ('x', '${SUPER_EMAIL}', 'superadmin')`)
  ).rejects.toThrow();
  // A second account with the same address and a confirmed sign-in still can't be a second super admin.
  await expect(signIn("super-2", SUPER_EMAIL, true)).rejects.toThrow();
  expect(await roleOf("super-2")).toBeUndefined();
});

test("the super admin can't be demoted, renamed or deleted, even by themselves or the database owner", async () => {
  await expect(db.admin(`update portal_users set role = 'user' where user_id = 'super'`)).rejects.toThrow(/superadmin_protected/);
  await expect(db.admin(`update portal_users set email = 'x@x.com' where user_id = 'super'`)).rejects.toThrow(/superadmin_protected/);
  await expect(db.admin(`delete from portal_users where user_id = 'super'`)).rejects.toThrow(/superadmin_protected/);
  await expect(setRole("super", "super", "user")).rejects.toThrow(/superadmin_protected/);
  expect(await roleOf("super")).toBe("superadmin");
});

test("only the super admin makes or removes admins; admins give the staff roles", async () => {
  await signIn("adm", "adm@example.com");
  await signIn("adm2", "adm2@example.com");
  await signIn("ed", "ed@example.com");
  await signIn("mod", "mod@example.com");
  await signIn("view", "view@example.com");

  expect((await setRole("super", "adm", "admin", "Runs the website")).changed).toBe(true);
  expect(await roleOf("adm")).toBe("admin");

  // An admin can't make another admin, demote an admin, or touch the super admin.
  await expect(setRole("adm", "adm2", "admin")).rejects.toThrow(/superadmin_only/);
  await setRole("super", "adm2", "admin");
  await expect(setRole("adm", "adm2", "user")).rejects.toThrow(/superadmin_only/);
  await expect(setRole("adm", "super", "user")).rejects.toThrow(/superadmin_protected/);
  await expect(setRole("adm", "adm", "editor")).rejects.toThrow(/own_role/);

  // An admin gives editor, moderator and viewer, and takes them back.
  await setRole("adm", "ed", "editor");
  await setRole("adm", "mod", "moderator");
  await setRole("adm", "view", "viewer");
  await setRole("adm", "first", "editor");
  await setRole("adm", "first", "user");
  expect(await roleOf("first")).toBe("user");

  // Nobody can hand out the super admin role.
  await expect(setRole("super", "adm", "superadmin")).rejects.toThrow(/invalid role/);
  await expect(setRole("super", "ed", "owner")).rejects.toThrow(/invalid role/);

  // The super admin removes an admin.
  await setRole("super", "adm2", "user");
  expect(await roleOf("adm2")).toBe("user");
});

test("staff below admin and ordinary users can't change roles", async () => {
  for (const caller of ["ed", "mod", "view", "first"]) {
    await expect(setRole(caller, "second", "viewer")).rejects.toThrow(/forbidden/);
  }
  expect(await roleOf("second")).toBe("user");
});

test("every role change is in the audit log with who, from, to and the note", async () => {
  const rows = await db.admin<{ user_id: string; details: Record<string, string> }>(
    `select user_id, details from admin_audit_log where action = 'role_change' and details->>'targetUserId' = 'adm'`
  );
  expect(rows.length).toBe(1);
  expect(rows[0].user_id).toBe("super");
  expect(rows[0].details.from).toBe("user");
  expect(rows[0].details.to).toBe("admin");
  expect(rows[0].details.note).toBe("Runs the website");
});

test("each role reaches only the admin functions its job needs", async () => {
  const call = (fn: string, caller: string, extra = "") =>
    db.admin(`select ${fn}('right-secret', '${caller}'${extra})`);

  // Read-only dashboards: every staff role.
  for (const caller of ["super", "adm", "ed", "mod", "view"]) await call("admin_overview", caller);
  await expect(call("admin_overview", "first")).rejects.toThrow(/forbidden/);

  // Dictionary content: editors and up, not moderators or viewers.
  for (const caller of ["super", "adm", "ed"]) await call("admin_upsert_correction", caller);
  for (const caller of ["mod", "view", "first"]) {
    await expect(call("admin_upsert_correction", caller)).rejects.toThrow(/forbidden/);
  }

  // Blocking abusers: moderators and up, not editors or viewers.
  for (const caller of ["super", "adm", "mod"]) await call("admin_block_client", caller, ", 'device-1'");
  for (const caller of ["ed", "view", "first"]) {
    await expect(call("admin_block_client", caller, ", 'device-2'")).rejects.toThrow(/forbidden/);
  }

  // The user list: admins and the super admin.
  for (const caller of ["super", "adm"]) await call("admin_users", caller);
  for (const caller of ["ed", "mod", "view"]) await expect(call("admin_users", caller)).rejects.toThrow(/forbidden/);

  // The audit log: the super admin only.
  await call("admin_audit_log", "super");
  for (const caller of ["adm", "ed", "mod", "view"]) {
    await expect(call("admin_audit_log", caller)).rejects.toThrow(/forbidden/);
  }
});

test("apps and visitors can't read roles or skip the backend secret", async () => {
  for (const caller of ["anon", { userId: "11111111-1111-1111-1111-111111111111" }] as const) {
    await expect(db.as(caller, (q) => q(`select zomi_can('super', 'super')`))).rejects.toThrow(/permission denied/);
    await expect(db.as(caller, (q) => q(`select zomi_role('super')`))).rejects.toThrow(/permission denied/);
    await expect(
      db.as(caller, (q) => q(`select ensure_portal_user('wrong', 'evil', '${SUPER_EMAIL}', 'x', true)`))
    ).rejects.toThrow(/invalid backend secret/);
    await expect(
      db.as(caller, (q) => q(`select admin_set_role('wrong', 'super', 'evil', 'admin', '')`))
    ).rejects.toThrow(/invalid backend secret/);
  }
});
