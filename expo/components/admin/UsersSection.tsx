import React, { useMemo, useState } from 'react';
import {
  Pressable,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Check, ChevronDown, ChevronUp, Lock, Search, X } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import {
  decideAdminVerification,
  fetchAdminUsers,
  setAdminUserRole,
  setUserDocumentLimit,
  type AssignableRole,
  type PortalRole,
  type PortalUserRecord,
} from '@/lib/portal';
import {
  ActionButton,
  CountChip,
  Field,
  InlineError,
  LoadingRow,
  SectionHeader,
  errorText,
  tapFeedback,
  ui,
  type TokenGetter,
} from './adminUi';

export const ROLE_LABELS: Record<PortalRole, string> = {
  user: 'Member',
  viewer: 'Viewer',
  moderator: 'Moderator',
  editor: 'Editor',
  admin: 'Admin',
  superadmin: 'Super admin',
};

const ROLE_HINT: Record<AssignableRole, string> = {
  user: 'No staff tools',
  viewer: 'Read-only dashboards',
  moderator: 'Reports and blocking',
  editor: 'Dictionary and corrections',
  admin: 'Users, limits and roles',
};

const ROLES: AssignableRole[] = ['user', 'viewer', 'moderator', 'editor', 'admin'];

/** Verification queue, user search and role changes with a note. Needs 'manage'. */
export default function UsersSection({
  getToken,
  myRole,
  myUserId,
}: {
  getToken: TokenGetter;
  myRole: PortalRole;
  myUserId: string;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => fetchAdminUsers(await getToken()),
    retry: 1,
  });

  const verify = useMutation({
    mutationFn: async (v: { userId: string; decision: 'approve' | 'reject' }) =>
      decideAdminVerification(await getToken(), v.userId, v.decision),
    onSuccess: () => {
      tapFeedback('success');
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
      void qc.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (e) => setError(errorText(e, 'Could not update verification.')),
  });

  const users = useMemo(() => query.data ?? [], [query.data]);
  const pending = users.filter((u) => u.verificationStatus === 'pending');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? users.filter((u) => `${u.name ?? ''} ${u.email}`.toLowerCase().includes(q))
      : users;
    return list.slice(0, 50);
  }, [users, search]);

  return (
    <>
      <GlassCard variant="yellow" style={ui.card}>
        <SectionHeader title="Blue-check requests" right={<CountChip label={`${pending.length} waiting`} tone={pending.length ? 'warn' : 'default'} />} />
        <InlineError message={error} />
        {query.isLoading ? (
          <LoadingRow />
        ) : pending.length === 0 ? (
          <Text style={ui.body}>No requests waiting.</Text>
        ) : (
          pending.map((u) => (
            <View key={u.userId} style={ui.row}>
              <Text style={ui.bodyStrong}>{u.name || u.email}</Text>
              {u.verificationReason ? (
                <Text style={[ui.body, { fontStyle: 'italic', marginTop: 4 }]} numberOfLines={4}>
                  "{u.verificationReason}"
                </Text>
              ) : null}
              <View style={[ui.rowLine, { gap: 8, marginTop: 12 }]}>
                <View style={{ flex: 1 }}>
                  <ActionButton
                    label="Approve"
                    icon={<Check size={18} color={Colors.background} />}
                    busy={verify.isPending && verify.variables?.userId === u.userId}
                    onPress={() => verify.mutate({ userId: u.userId, decision: 'approve' })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <ActionButton
                    label="Decline"
                    tone="danger"
                    icon={<X size={18} color={Colors.error} />}
                    disabled={verify.isPending}
                    onPress={() => verify.mutate({ userId: u.userId, decision: 'reject' })}
                  />
                </View>
              </View>
            </View>
          ))
        )}
      </GlassCard>

      <GlassCard variant="purple" style={ui.card}>
        <SectionHeader title="People and roles" right={<CountChip label={`${users.length} total`} />} />
        <View style={[ui.input, ui.rowLine, { marginBottom: 12, paddingVertical: 0 }]}>
          <Search size={18} color={Colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name or email"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxFontSizeMultiplier={1.3}
            style={{ flex: 1, fontSize: 15, color: Colors.text, minHeight: 44 }}
            testID="admin-user-search"
          />
        </View>
        {query.isLoading ? (
          <LoadingRow />
        ) : query.error ? (
          <InlineError message={errorText(query.error, 'Could not load people.')} />
        ) : filtered.length === 0 ? (
          <Text style={ui.body}>No one matches that search.</Text>
        ) : (
          filtered.map((u) => (
            <UserRow
              key={u.userId}
              user={u}
              open={openId === u.userId}
              onToggle={() => setOpenId(openId === u.userId ? null : u.userId)}
              myRole={myRole}
              myUserId={myUserId}
              getToken={getToken}
            />
          ))
        )}
        {users.length > filtered.length && !search ? (
          <Text style={[ui.small, { marginTop: 4 }]}>Showing 50 of {users.length}. Search to find others.</Text>
        ) : null}
      </GlassCard>
    </>
  );
}

function UserRow({
  user,
  open,
  onToggle,
  myRole,
  myUserId,
  getToken,
}: {
  user: PortalUserRecord;
  open: boolean;
  onToggle: () => void;
  myRole: PortalRole;
  myUserId: string;
  getToken: TokenGetter;
}) {
  const qc = useQueryClient();
  const isSuper = myRole === 'superadmin';
  const lockReason =
    user.role === 'superadmin'
      ? 'Protected account'
      : user.userId === myUserId
        ? 'Your account'
        : user.role === 'admin' && !isSuper
          ? 'Only the super admin can change admins'
          : null;
  const options = ROLES.filter((r) => r !== 'admin' || isSuper);

  const [role, setRole] = useState<AssignableRole>(user.role === 'superadmin' ? 'admin' : user.role);
  const [note, setNote] = useState('');
  const [docLimit, setDocLimit] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const saveRole = useMutation({
    mutationFn: async () => setAdminUserRole(await getToken(), user.userId, role, note.trim()),
    onSuccess: () => {
      tapFeedback('success');
      setNote('');
      setMessage({ ok: true, text: `Now ${ROLE_LABELS[role]}. They see the change next time they open the app.` });
      void qc.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setMessage({ ok: false, text: errorText(e, 'Could not change the role.') });
    },
  });

  const saveLimit = useMutation({
    mutationFn: async (limit: number | null) => setUserDocumentLimit(await getToken(), user.userId, limit),
    onSuccess: (_d, limit) => {
      tapFeedback('success');
      setDocLimit('');
      setMessage({ ok: true, text: limit === null ? 'Back to the standard document limit.' : `Document limit set to ${limit} a week.` });
      void qc.invalidateQueries({ queryKey: ['admin-documents'] });
    },
    onError: (e) => setMessage({ ok: false, text: errorText(e, 'Could not save the limit.') }),
  });

  const parsedLimit = /^\d+$/.test(docLimit.trim()) ? Number(docLimit.trim()) : null;

  return (
    <View style={ui.row}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${user.name || user.email}, ${ROLE_LABELS[user.role]}`}
        accessibilityState={{ expanded: open }}
        style={[ui.rowLine, { minHeight: 44 }]}
      >
        <View style={{ flex: 1 }}>
          <View style={[ui.rowLine, { gap: 6 }]}>
            <Text style={[ui.bodyStrong, { flexShrink: 1 }]} numberOfLines={1}>
              {user.name || user.email}
            </Text>
            {user.verified ? <BadgeCheck size={15} color="#1D9BF0" /> : null}
          </View>
          {user.name ? <Text style={ui.small} numberOfLines={1}>{user.email}</Text> : null}
        </View>
        <CountChip label={ROLE_LABELS[user.role]} />
        {open ? <ChevronUp size={18} color={Colors.textMuted} /> : <ChevronDown size={18} color={Colors.textMuted} />}
      </Pressable>

      {open ? (
        <View style={{ marginTop: 12 }}>
          <Text style={[ui.small, { marginBottom: 12 }]}>
            {user.translationCount.toLocaleString()} translations
          </Text>
          {lockReason ? (
            <View style={[ui.rowLine, { gap: 8 }]}>
              <Lock size={16} color={Colors.textMuted} />
              <Text style={ui.body}>{lockReason}</Text>
            </View>
          ) : (
            <>
              <Text style={[ui.fieldLabel, { marginBottom: 8 }]}>Role</Text>
              {options.map((r) => {
                const active = role === r;
                return (
                  <Pressable
                    key={r}
                    onPress={() => {
                      tapFeedback();
                      setRole(r);
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    style={[
                      ui.rowLine,
                      {
                        minHeight: 48,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        marginBottom: 6,
                        borderWidth: 1,
                        borderColor: active ? Colors.primary : 'rgba(255,255,255,0.1)',
                        backgroundColor: active ? 'rgba(0,240,255,0.1)' : 'transparent',
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={ui.bodyStrong}>{ROLE_LABELS[r]}</Text>
                      <Text style={ui.small}>{ROLE_HINT[r]}</Text>
                    </View>
                    {active ? <Check size={18} color={Colors.primary} /> : null}
                  </Pressable>
                );
              })}
              <View style={{ height: 6 }} />
              <Field
                label="Note (optional, saved in the audit log)"
                value={note}
                onChangeText={setNote}
                placeholder="Why this change?"
                maxLength={300}
              />
              <ActionButton
                label="Save role"
                onPress={() => {
                  setMessage(null);
                  saveRole.mutate();
                }}
                busy={saveRole.isPending}
                disabled={role === user.role}
                testID={`role-save-${user.userId}`}
              />
            </>
          )}

          <View style={{ height: 16 }} />
          <Field
            label="Documents per week for this person"
            value={docLimit}
            onChangeText={setDocLimit}
            keyboardType="number-pad"
            placeholder="Leave blank to keep the standard limit"
            maxLength={4}
          />
          <View style={[ui.rowLine, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <ActionButton
                label="Set limit"
                tone="quiet"
                onPress={() => parsedLimit !== null && saveLimit.mutate(parsedLimit)}
                busy={saveLimit.isPending && saveLimit.variables !== null}
                disabled={parsedLimit === null}
              />
            </View>
            <View style={{ flex: 1 }}>
              <ActionButton
                label="Use standard"
                tone="quiet"
                onPress={() => saveLimit.mutate(null)}
                busy={saveLimit.isPending && saveLimit.variables === null}
              />
            </View>
          </View>

          {message ? (
            <Text
              style={[ui.label, { marginTop: 10, color: message.ok ? Colors.success : Colors.error }]}
              accessibilityLiveRegion="polite"
            >
              {message.text}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
