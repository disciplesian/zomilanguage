import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { BookPlus, Flag, MessageSquare, RefreshCw } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { getAnonymousId } from '@/lib/anonymousId';
import { fetchMySubmissions, type MySubmission, type SubmissionStatus } from '@/lib/portal';

export const MY_SUBMISSIONS_KEY = 'my-submissions';

const STATUS: Record<SubmissionStatus, { label: string; color: string; bg: string }> = {
  new: { label: 'New', color: '#7DF6FF', bg: 'rgba(0, 240, 255, 0.14)' },
  in_progress: { label: 'In progress', color: '#FFE36B', bg: 'rgba(255, 208, 0, 0.16)' },
  resolved: { label: 'Resolved', color: '#7DFFBE', bg: 'rgba(0, 224, 138, 0.16)' },
  closed: { label: 'Closed', color: 'rgba(255,255,255,0.7)', bg: 'rgba(255,255,255,0.10)' },
};

const KIND = {
  feedback: { label: 'Feedback', Icon: MessageSquare },
  report: { label: 'Reported translation', Icon: Flag },
  suggestion: { label: 'Word suggestion', Icon: BookPlus },
} as const;

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function Row({ item }: { item: MySubmission }) {
  const { t } = useUiLanguage();
  const kind = KIND[item.kind] ?? KIND.feedback;
  const status = STATUS[item.status] ?? STATUS.new;
  const Icon = kind.Icon;
  return (
    <View style={styles.row} accessible accessibilityLabel={`${t(kind.label)}: ${item.title}. ${t(status.label)}`}>
      <View style={styles.rowIcon}>
        <Icon size={18} color={Colors.primary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {item.kind === 'suggestion' && item.detail ? `${item.title} – ${item.detail}` : item.title}
        </Text>
        <Text style={styles.rowMeta} numberOfLines={1}>
          {t(kind.label)} · {when(item.createdAt)}
        </Text>
        {item.reply ? (
          <View style={styles.reply}>
            <Text style={styles.replyLabel}>
              {t('Reply from the team')}
              {item.repliedAt ? ` · ${when(item.repliedAt)}` : ''}
            </Text>
            <Text style={styles.replyText}>{item.reply}</Text>
          </View>
        ) : null}
      </View>
      <View style={[styles.chip, { backgroundColor: status.bg }]}>
        <Text style={[styles.chipText, { color: status.color }]}>{t(status.label)}</Text>
      </View>
    </View>
  );
}

/** "My reports and feedback": what this person (or this device, as a guest) sent, with its status. */
export default function MySubmissions() {
  const { user, getAccessToken } = useAuth();
  const { t } = useUiLanguage();
  const query = useQuery({
    queryKey: [MY_SUBMISSIONS_KEY, user?.id ?? 'guest'],
    queryFn: async () => fetchMySubmissions({ authToken: await getAccessToken(), anonymousId: await getAnonymousId() }),
    staleTime: 30_000,
  });
  const items = query.data ?? [];

  return (
    <GlassCard style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {t('My reports and feedback')}
        </Text>
        <Pressable
          onPress={() => void query.refetch()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('Refresh')}
          style={({ pressed }) => [styles.refresh, pressed && { opacity: 0.6 }]}
        >
          {query.isFetching ? (
            <ActivityIndicator size="small" color={Colors.primary} />
          ) : (
            <RefreshCw size={18} color={Colors.textSecondary} />
          )}
        </Pressable>
      </View>
      <Text style={styles.subtitle}>
        {user
          ? t('Everything you sent from your account, on any device.')
          : t('What you sent from this phone. Sign in to see it everywhere.')}
      </Text>

      {query.isLoading ? (
        <ActivityIndicator style={styles.loading} color={Colors.primary} />
      ) : query.isError ? (
        <Text style={styles.empty}>{t('Could not load your reports. Tap refresh to try again.')}</Text>
      ) : items.length === 0 ? (
        <Text style={styles.empty}>{t('Nothing sent yet. Your reports and feedback will appear here.')}</Text>
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <Row key={`${item.kind}:${item.id}`} item={item} />
          ))}
        </View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, marginTop: 20 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontWeight: '600', color: Colors.text },
  refresh: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  subtitle: { fontSize: 13, color: Colors.textSecondary, marginTop: 2, lineHeight: 18 },
  loading: { marginVertical: 20 },
  empty: { fontSize: 15, color: Colors.textSecondary, marginTop: 16, lineHeight: 21 },
  list: { marginTop: 12, gap: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 240, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 15, color: Colors.text, lineHeight: 20 },
  rowMeta: { fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  reply: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#7DFFBE',
    backgroundColor: 'rgba(0, 224, 138, 0.08)',
  },
  replyLabel: { fontSize: 12, fontWeight: '600', color: '#7DFFBE' },
  replyText: { fontSize: 15, color: Colors.text, lineHeight: 21, marginTop: 2 },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 12, fontWeight: '600' },
});
