import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Loader2, Lock, Search, ShieldCheck, ShieldOff, Shield } from 'lucide-react';

import { GlassCard, RoleBadge } from '@/components/SiteLayout';
import {
  decideAdminVerification,
  setAdminUserRole,
  type AssignableRole,
  type PortalProfile,
  type PortalUserRecord,
} from '@/lib/portalApi';

const ROLE_OPTIONS: { role: AssignableRole; label: string; hint: string }[] = [
  { role: 'user', label: 'Member', hint: 'No staff tools' },
  { role: 'viewer', label: 'Viewer', hint: 'Read-only dashboards' },
  { role: 'moderator', label: 'Moderator', hint: 'Reports, suggestions, blocking' },
  { role: 'editor', label: 'Editor', hint: 'Dictionary and content' },
  { role: 'admin', label: 'Admin', hint: 'Users, roles, limits' },
];

interface Props {
  token: () => Promise<string>;
  me: PortalProfile;
  users: PortalUserRecord[];
  isLoading: boolean;
  error: unknown;
}

/** Search users, assign staff roles with a note, and manage verification. */
export default function RolesManager({ token, me, users, isLoading, error }: Props) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState<string>('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draftRole, setDraftRole] = useState<AssignableRole>('user');
  const [note, setNote] = useState<string>('');
  const [savedFor, setSavedFor] = useState<string | null>(null);

  const isSuper = me.role === 'superadmin';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? users.filter(
          (u) => u.email.toLowerCase().includes(q) || (u.name ?? '').toLowerCase().includes(q)
        )
      : users;
    const rank: Record<string, number> = { superadmin: 0, admin: 1, editor: 2, moderator: 3, viewer: 4, user: 5 };
    return [...list].sort((a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9)).slice(0, 100);
  }, [users, query]);

  const invalidate = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
  };

  const roleMutation = useMutation({
    mutationFn: async (vars: { userId: string; role: AssignableRole; note: string }) => {
      await setAdminUserRole(await token(), vars.userId, vars.role, vars.note);
    },
    onSuccess: (_data, vars) => {
      setSavedFor(vars.userId);
      setEditing(null);
      setNote('');
      invalidate();
    },
  });

  const verificationMutation = useMutation({
    mutationFn: async (vars: { userId: string; decision: 'approve' | 'reject' }) => {
      await decideAdminVerification(await token(), vars.userId, vars.decision);
    },
    onSuccess: invalidate,
  });

  const pending = users.filter((u) => u.verificationStatus === 'pending');

  return (
    <>
      {/* Verification queue */}
      <GlassCard className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">Verification queue</h2>
          {pending.length > 0 && (
            <span className="rounded-full bg-[#ffd000]/15 px-2.5 py-0.5 text-xs font-medium text-[#ffe066]">
              {pending.length} pending
            </span>
          )}
        </div>
        {pending.length === 0 ? (
          <p className="mt-4 text-[15px] text-white/45">No verification requests are waiting.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {pending.map((record) => (
              <div key={record.userId} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <p className="font-medium">{record.name ?? record.email}</p>
                <p className="text-xs text-white/45">{record.email}</p>
                {record.verificationReason && (
                  <p className="mt-2.5 rounded-lg border border-white/10 bg-black/20 p-3 text-[15px] leading-relaxed text-white/70">
                    {record.verificationReason}
                  </p>
                )}
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={verificationMutation.isPending}
                    onClick={() => verificationMutation.mutate({ userId: record.userId, decision: 'approve' })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#00ff88] px-4 text-[15px] font-semibold text-[#10131f] disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" /> Approve
                  </button>
                  <button
                    type="button"
                    disabled={verificationMutation.isPending}
                    onClick={() => verificationMutation.mutate({ userId: record.userId, decision: 'reject' })}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/20 px-4 text-[15px] font-semibold text-white/70 hover:text-[#ff8a8a] disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>

      {/* Users and roles */}
      <GlassCard className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold">Users and roles</h2>
            <p className="mt-1 text-[13px] text-white/45">
              {isSuper
                ? 'You can give any role, including Admin.'
                : 'You can give Editor, Moderator or Viewer. Only the super admin makes admins.'}
            </p>
          </div>
          <label className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by email or name"
              className="h-11 w-full rounded-xl border border-white/15 bg-black/25 pl-9 pr-3 text-[15px] text-white placeholder:text-white/35 focus:border-[#00f0ff]/60 focus:outline-none"
            />
          </label>
        </div>

        {roleMutation.isError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#ff5e5e]/30 bg-[#ff5e5e]/10 p-3.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#ff8a8a]" />
            <p className="text-[15px] text-[#ffb3b3]">
              {roleMutation.error instanceof Error ? roleMutation.error.message : 'Could not change the role.'}
            </p>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-[#00f0ff]" />
          </div>
        ) : error ? (
          <p className="mt-4 text-[15px] text-[#ffb3b3]">
            {error instanceof Error ? error.message : 'Could not load users.'}
          </p>
        ) : filtered.length === 0 ? (
          <p className="mt-4 text-[15px] text-white/45">No users match that search.</p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {filtered.map((record) => {
              const isSelf = record.userId === me.userId;
              const isProtected = record.role === 'superadmin';
              const adminTarget = record.role === 'admin' && !isSuper;
              const locked = isSelf || isProtected || adminTarget;
              const open = editing === record.userId;
              return (
                <div key={record.userId} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[15px] font-medium">{record.name ?? record.email}</p>
                        <RoleBadge role={record.role} verified={record.verified} />
                        {savedFor === record.userId && (
                          <span className="text-xs font-medium text-[#00ff88]">Saved</span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-white/45">
                        {record.email} · {record.translationCount.toLocaleString()} translations
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {locked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-white/40">
                          {isProtected ? <ShieldCheck className="h-3.5 w-3.5 text-[#ffe066]" /> : <Lock className="h-3.5 w-3.5" />}
                          {isProtected ? 'Protected' : isSelf ? 'Your account' : 'Super admin only'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(open ? null : record.userId);
                            setDraftRole(record.role === 'superadmin' ? 'admin' : record.role);
                            setNote('');
                            roleMutation.reset();
                          }}
                          className="inline-flex min-h-11 items-center rounded-lg border border-white/15 px-4 text-[15px] font-semibold text-white/80 hover:border-[#00f0ff]/50 hover:text-white"
                        >
                          {open ? 'Cancel' : 'Change role'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={verificationMutation.isPending}
                        onClick={() =>
                          verificationMutation.mutate({
                            userId: record.userId,
                            decision: record.verified ? 'reject' : 'approve',
                          })
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/15 px-3.5 text-[15px] font-semibold text-white/65 hover:text-[#63c0ff] disabled:opacity-50"
                      >
                        {record.verified ? <ShieldOff className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                        {record.verified ? 'Revoke' : 'Verify'}
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="mt-4 border-t border-white/10 pt-4">
                      <div className="grid gap-2 sm:grid-cols-5">
                        {ROLE_OPTIONS.filter((o) => o.role !== 'admin' || isSuper).map((option) => (
                          <button
                            key={option.role}
                            type="button"
                            onClick={() => setDraftRole(option.role)}
                            className={`rounded-xl border p-3 text-left transition-colors ${
                              draftRole === option.role
                                ? 'border-[#00f0ff]/60 bg-[#00f0ff]/10'
                                : 'border-white/10 hover:border-white/25'
                            }`}
                          >
                            <p className="text-[15px] font-semibold">{option.label}</p>
                            <p className="mt-0.5 text-xs text-white/45">{option.hint}</p>
                          </button>
                        ))}
                      </div>
                      <input
                        value={note}
                        maxLength={300}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Note for the audit log (optional)"
                        className="mt-3 h-11 w-full rounded-xl border border-white/15 bg-black/25 px-3 text-[15px] text-white placeholder:text-white/35 focus:border-[#00f0ff]/60 focus:outline-none"
                      />
                      <div className="mt-3 flex items-center justify-end gap-3">
                        {draftRole === 'admin' && (
                          <p className="text-xs text-[#ffe066]">Admins can manage users and give staff roles.</p>
                        )}
                        <button
                          type="button"
                          disabled={roleMutation.isPending || draftRole === record.role}
                          onClick={() => roleMutation.mutate({ userId: record.userId, role: draftRole, note })}
                          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#00f0ff] px-5 text-base font-semibold text-[#10131f] disabled:opacity-40"
                        >
                          {roleMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                          Save role
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </>
  );
}
