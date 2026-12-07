import React from 'react';
import {
  Pressable,
  View,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarDays, ChevronRight, FileText, Users } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { fetchAdminOverview, fetchDocumentOverview, fetchModeration, fetchVerifiedSummary } from '@/lib/portal';
import { CountChip, InlineError, LoadingRow, SectionHeader, Stat, errorText, formatDate, ui, type TokenGetter } from './adminUi';

export type AdminSectionId =
  | 'overview'
  | 'review'
  | 'missing'
  | 'feedback'
  | 'reports'
  | 'announcements'
  | 'users'
  | 'blocking'
  | 'documents';

/** Read-only numbers every staff role can see, plus what is waiting for action. */
export default function OverviewSection({
  getToken,
  canOpen,
  onOpen,
}: {
  getToken: TokenGetter;
  canOpen: (id: AdminSectionId) => boolean;
  onOpen: (id: AdminSectionId) => void;
}) {
  const overview = useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => fetchAdminOverview(await getToken()),
    retry: 1,
  });
  const verified = useQuery({
    queryKey: ['admin-verified', 7],
    queryFn: async () => fetchVerifiedSummary(await getToken(), 7),
    retry: 1,
  });
  const docs = useQuery({
    queryKey: ['admin-documents'],
    queryFn: async () => fetchDocumentOverview(await getToken()),
    retry: 1,
  });

  const moderation = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await getToken()),
    retry: 1,
  });

  const o = overview.data;
  const m = moderation.data?.counts;
  const a = verified.data?.answers;
  const answered = a ? a.correction + a.verified + a.memory + a.ai : 0;
  const verifiedShare = a && answered > 0 ? Math.round(((a.correction + a.verified) / answered) * 100) : null;

  const waiting: { id: AdminSectionId; label: string; count: number }[] = [
    { id: 'review', label: 'Word suggestions', count: m?.suggestions ?? 0 },
    { id: 'feedback', label: 'Open feedback', count: m?.feedback ?? 0 },
    { id: 'reports', label: 'Reported translations', count: m?.reports ?? 0 },
    { id: 'users', label: 'Verification requests', count: o?.pendingVerifications ?? 0 },
    { id: 'missing', label: 'Missing words', count: verified.data?.missing.length ?? 0 },
    { id: 'documents', label: 'Failed documents', count: docs.data?.totals.failed ?? 0 },
  ];

  return (
    <>
      <GlassCard variant="cyan" glow style={ui.card}>
        <SectionHeader title="Today at a glance" />
        {overview.isLoading ? (
          <LoadingRow />
        ) : o ? (
          <View style={ui.grid}>
            <Stat value={o.totalUsers} label="People" icon={<Users size={16} color={Colors.primary} />} />
            <Stat value={o.translationsToday} label="Translations today" icon={<CalendarDays size={16} color={Colors.accent} />} />
            <Stat value={o.totalTranslations} label="All translations" icon={<FileText size={16} color={Colors.success} />} />
            <Stat value={o.verifiedUsers} label="Blue-check members" icon={<BadgeCheck size={16} color="#1D9BF0" />} />
          </View>
        ) : (
          <InlineError message={errorText(overview.error, 'Could not load the overview.')} />
        )}
      </GlassCard>

      <GlassCard variant="yellow" style={ui.card}>
        <SectionHeader title="Waiting for action" />
        {waiting.map((w) => {
          const open = canOpen(w.id);
          return (
            <Pressable
              key={w.id}
              onPress={() => open && onOpen(w.id)}
              disabled={!open}
              accessibilityRole={open ? 'button' : 'text'}
              accessibilityLabel={`${w.label}: ${w.count}`}
              style={({ pressed }) => [ui.row, ui.rowLine, { minHeight: 52 }, pressed && { opacity: 0.8 }]}
            >
              <Text style={[ui.bodyStrong, { flex: 1 }]}>{w.label}</Text>
              <CountChip label={String(w.count)} tone={w.count > 0 ? 'warn' : 'default'} />
              {open ? <ChevronRight size={18} color={Colors.textMuted} /> : null}
            </Pressable>
          );
        })}
      </GlassCard>

      <GlassCard variant="green" style={ui.card}>
        <SectionHeader title="Verified answers, last 7 days" />
        {verified.isLoading ? (
          <LoadingRow />
        ) : a ? (
          <>
            <Text style={ui.statValue}>{verifiedShare === null ? '–' : `${verifiedShare}%`}</Text>
            <Text style={[ui.body, { marginBottom: 12 }]}>
              of {answered.toLocaleString()} answers came straight from the dictionary or a saved correction.
            </Text>
            <View style={ui.grid}>
              <Stat value={a.verified} label="Dictionary" />
              <Stat value={a.correction} label="Corrections" />
              <Stat value={a.memory} label="Remembered" />
              <Stat value={a.ai} label="AI" />
            </View>
          </>
        ) : (
          <InlineError message={errorText(verified.error, 'Could not load verified answers.')} />
        )}
      </GlassCard>

      <GlassCard variant="purple" style={ui.card}>
        <SectionHeader title="Recent translations" />
        {overview.isLoading ? (
          <LoadingRow />
        ) : !o || o.recentTranslations.length === 0 ? (
          <Text style={ui.body}>No translations logged yet.</Text>
        ) : (
          o.recentTranslations.slice(0, 6).map((t, i) => (
            <View key={`${t.userId}-${i}`} style={ui.row}>
              <View style={[ui.rowLine, { justifyContent: 'space-between', marginBottom: 4 }]}>
                <Text style={ui.label} numberOfLines={1}>{t.name || t.email || 'Member'}</Text>
                <Text style={ui.small}>{formatDate(t.createdAt)}</Text>
              </View>
              <Text style={ui.body} numberOfLines={2}>{t.sourceText}</Text>
              <Text style={[ui.body, { color: Colors.primary }]} numberOfLines={2}>{t.translatedText}</Text>
            </View>
          ))
        )}
      </GlassCard>
    </>
  );
}
