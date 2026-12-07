import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { BookMarked, ChevronRight, Download, FileText, Flame, Languages, MessageSquareHeart, Sparkles } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { MY_SUBMISSIONS_KEY } from '@/components/MySubmissions';
import { listName } from '@/components/library/ListEditor';
import { NIGHT, NightBackground, PressScale, native, tap, useReduceMotion } from '@/components/library/ui';
import { exportMyData, sourceFromModel } from '@/lib/libraryExport';
import { useAuth } from '@/contexts/AuthContext';
import { useCollections } from '@/contexts/CollectionsContext';
import { useLearn } from '@/contexts/LearnContext';
import { useTranslationCache } from '@/contexts/TranslationCacheContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { getAnonymousId } from '@/lib/anonymousId';
import { fetchDocuments } from '@/lib/documents';
import { fetchMySubmissions, type SubmissionStatus } from '@/lib/portal';

const DAY = 86_400_000;

function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Profile dashboard: everything here is computed from this person's own history, Learn progress, lists, documents and submissions. */
export default function ProfileDashboard() {
  const { t, language } = useUiLanguage();
  const router = useRouter();
  const [dataBusy, setDataBusy] = useState(false);
  const [dataNote, setDataNote] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { user, getAccessToken } = useAuth();
  const { entries } = useTranslationCache();
  const { streak, learnedCount, week, progress } = useLearn();
  const { lists, totalItems } = useCollections();

  const docs = useQuery({
    queryKey: ['documents', user?.id ?? 'guest'],
    enabled: !!user,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) return null;
      return fetchDocuments(token);
    },
    staleTime: 60_000,
  });

  const subs = useQuery({
    queryKey: [MY_SUBMISSIONS_KEY, user?.id ?? 'guest'],
    queryFn: async () => fetchMySubmissions({ authToken: await getAccessToken(), anonymousId: await getAnonymousId() }),
    staleTime: 30_000,
  });

  const wordsTranslated = useMemo(() => entries.reduce((n, e) => n + countWords(e.sourceText), 0), [entries]);

  /** Translations per day for the last 7 days, oldest first. */
  const days = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const buckets = Array.from({ length: 7 }, (_, i) => {
      const ms = start - (6 - i) * DAY;
      return { key: localDayKey(ms), label: new Date(ms).toLocaleDateString(undefined, { weekday: 'narrow' }), count: 0 };
    });
    const index = new Map(buckets.map((b, i) => [b.key, i]));
    for (const e of entries) {
      const i = index.get(localDayKey(e.createdAt));
      if (i !== undefined) buckets[i].count += 1;
    }
    return buckets;
  }, [entries]);
  const weekTotal = days.reduce((n, d) => n + d.count, 0);
  const maxDay = Math.max(1, ...days.map((d) => d.count));

  const statusCounts = useMemo(() => {
    const c: Record<SubmissionStatus, number> = { new: 0, in_progress: 0, resolved: 0, closed: 0 };
    for (const s of subs.data ?? []) c[s.status] = (c[s.status] ?? 0) + 1;
    return c;
  }, [subs.data]);

  const fade = useState0();
  useEffect(() => {
    if (reduce) {
      fade.setValue(1);
      return;
    }
    Animated.timing(fade, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [fade, reduce]);

  const downloadData = async () => {
    if (dataBusy) return;
    tap('light');
    setDataBusy(true);
    setDataNote(null);
    try {
      await exportMyData({
        account: user ? { email: user.email, name: user.name ?? null } : null,
        settings: { interfaceLanguage: language === 'zo' ? 'Zomi' : 'English' },
        history: entries.map((e) => ({
          text: e.sourceText,
          translation: e.translatedText,
          from: e.sourceLanguage,
          to: e.targetLanguage,
          source: sourceFromModel(e.model),
          favorite: !!e.isFavorite,
          date: new Date(e.createdAt).toISOString(),
        })),
        collections: lists.map((l) => ({
          name: listName(l.name, t),
          words: l.list.map((i) => ({ text: i.front, translation: i.back, from: i.from, to: i.to, source: i.source, added: new Date(i.addedAt).toISOString() })),
        })),
        learning: { streak, wordsLearned: learnedCount, xp: progress.xp, bestStreak: progress.best, bestQuiz: progress.quizBest, days: progress.days, cards: progress.cards },
        documents: (docs.data?.documents ?? []).map((d) => ({
          title: d.title,
          from: d.source,
          to: d.target,
          words: d.wordCount,
          verifiedWords: `${d.wordsVerified} of ${d.wordsTotal}`,
          status: d.status,
          created: d.createdAt,
        })),
        contributions: (subs.data ?? []).map((s) => ({ kind: s.kind, title: s.title, detail: s.detail, status: s.status, created: s.createdAt })),
      });
      tap('success');
      setDataNote(t('Your data file is ready.'));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (!/cancel/i.test(msg)) setDataNote(t('Export failed. Please try again.'));
    } finally {
      setDataBusy(false);
    }
  };

  const docCount = docs.data?.documents.length ?? 0;
  const allowance = docs.data?.allowance ?? null;

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: t('My progress'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />
      <NightBackground />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 40 }]}>
        <Animated.View style={{ opacity: fade, gap: 14, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
          <View>
            <Text style={styles.title} accessibilityRole="header">
              {user?.name ? user.name : t('My progress')}
            </Text>
            <Text style={styles.lead}>{user ? t('Synced to all your devices') : t('Saved on this device. Sign in to keep it on every device.')}</Text>
          </View>

          <View style={styles.tiles}>
            <Tile icon={<Languages size={20} color={NIGHT.cyan} />} value={wordsTranslated} label={t('Words translated')} />
            <Tile icon={<Flame size={20} color={NIGHT.amber} />} value={streak} label={t('Day streak')} />
            <Tile icon={<Sparkles size={20} color={NIGHT.mint} />} value={learnedCount} label={t('Words learned')} />
            <Tile icon={<BookMarked size={20} color={NIGHT.pink} />} value={totalItems} label={t('Saved words')} />
          </View>

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <Text style={styles.section}>{t('This week')}</Text>
              <Text style={styles.meta}>
                {weekTotal} {t('translations')}
              </Text>
            </View>
            <View style={styles.chart} accessible accessibilityLabel={`${t('This week')}: ${weekTotal} ${t('translations')}`}>
              {days.map((d, i) => (
                <Bar key={d.key} ratio={d.count / maxDay} label={d.label} count={d.count} delay={i * 60} reduce={reduce} today={i === 6} />
              ))}
            </View>
            <View style={styles.divider} />
            <View style={styles.cardHead}>
              <Text style={styles.metaStrong}>{t('Learning days')}</Text>
              <Text style={styles.meta}>
                {progress.xp} XP
              </Text>
            </View>
            <View style={styles.dots}>
              {week.map((w) => (
                <View key={w.day} style={[styles.dot, w.done && styles.dotOn]}>
                  {w.done && <Flame size={14} color={NIGHT.base} />}
                </View>
              ))}
            </View>
          </View>

          <LinkCard
            title={t('Collections')}
            detail={lists.length ? lists.slice(0, 3).map((l) => listName(l.name, t)).join(' · ') : t('Save words to your own lists.')}
            value={`${lists.length}`}
            icon={<BookMarked size={20} color={NIGHT.pink} />}
            onPress={() => router.push('/collections' as Href)}
          />

          {user ? (
            <LinkCard
              title={t('Documents')}
              detail={
                allowance
                  ? `${allowance.remaining} / ${allowance.limit} ${t('left this week')}`
                  : docs.isLoading
                    ? t('Loading…')
                    : t('Translate long texts and files.')
              }
              value={`${docCount}`}
              icon={<FileText size={20} color={NIGHT.cyan} />}
              onPress={() => router.push('/documents' as Href)}
            />
          ) : (
            <PressScale label={t('Sign in')} onPress={() => router.push('/(tabs)/settings' as Href)} style={styles.signIn}>
              <Text style={styles.signInText}>{t('Sign in for documents and sync')}</Text>
            </PressScale>
          )}

          <View style={styles.card}>
            <View style={styles.cardHead}>
              <View style={styles.row}>
                <MessageSquareHeart size={20} color={NIGHT.mint} />
                <Text style={styles.section}>{t('My contributions')}</Text>
              </View>
              <Text style={styles.meta}>{subs.data?.length ?? 0}</Text>
            </View>
            {subs.isError ? (
              <Text style={styles.lead}>{t('Could not load right now.')}</Text>
            ) : (subs.data?.length ?? 0) === 0 ? (
              <Text style={styles.lead}>{subs.isLoading ? t('Loading…') : t('Suggestions and reports you send appear here with their status.')}</Text>
            ) : (
              <View style={styles.statusRow}>
                <Status label={t('New')} value={statusCounts.new} color={NIGHT.cyan} />
                <Status label={t('In progress')} value={statusCounts.in_progress} color={NIGHT.amber} />
                <Status label={t('Resolved')} value={statusCounts.resolved} color={NIGHT.mint} />
                <Status label={t('Closed')} value={statusCounts.closed} color={NIGHT.dim} />
              </View>
            )}
          </View>

          <Pressable
            onPress={() => void downloadData()}
            disabled={dataBusy}
            accessibilityRole="button"
            accessibilityLabel={t('Download my data')}
            accessibilityState={{ busy: dataBusy }}
            testID="download-my-data"
            style={({ pressed }) => [styles.card, styles.link, pressed && { opacity: 0.8 }]}
          >
            {dataBusy ? <ActivityIndicator color={NIGHT.yellow} /> : <Download size={20} color={NIGHT.yellow} />}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.section}>{t('Download my data')}</Text>
              <Text style={styles.meta}>
                {dataNote ?? t('History, collections, learning, documents and settings in one file.')}
              </Text>
            </View>
            <ChevronRight size={20} color={NIGHT.faint} />
          </Pressable>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function useState0() {
  return React.useState(() => new Animated.Value(0))[0];
}

function Tile({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      {icon}
      <Text style={styles.tileValue}>{value.toLocaleString()}</Text>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

function Bar({ ratio, label, count, delay, reduce, today }: { ratio: number; label: string; count: number; delay: number; reduce: boolean; today: boolean }) {
  const grow = useState0();
  useEffect(() => {
    if (reduce) {
      grow.setValue(ratio);
      return;
    }
    Animated.timing(grow, { toValue: ratio, duration: 560, delay, easing: Easing.out(Easing.back(1.2)), useNativeDriver: false }).start();
  }, [grow, ratio, delay, reduce]);
  const height = grow.interpolate({ inputRange: [0, 1], outputRange: ['4%', '100%'] });
  return (
    <View style={styles.barCol}>
      <Text style={styles.barCount}>{count > 0 ? count : ''}</Text>
      <View style={styles.barTrack}>
        <Animated.View style={[styles.barFill, { height, backgroundColor: today ? NIGHT.cyan : 'rgba(0,240,255,0.45)' }]} />
      </View>
      <Text style={[styles.barLabel, today && { color: NIGHT.text }]}>{label}</Text>
    </View>
  );
}

function LinkCard({ title, detail, value, icon, onPress }: { title: string; detail: string; value: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${value}. ${detail}`} style={({ pressed }) => [styles.card, styles.link, pressed && { opacity: 0.8 }]}>
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.section}>{title}</Text>
        <Text style={styles.meta} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <Text style={styles.linkValue}>{value}</Text>
      <ChevronRight size={20} color={NIGHT.faint} />
    </Pressable>
  );
}

function Status({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.status}>
      <Text style={[styles.statusValue, { color }]}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT.base },
  scroll: { paddingHorizontal: 20, maxWidth: 680, width: '100%', alignSelf: 'center' },
  title: { fontSize: 22, fontWeight: '600', color: NIGHT.text },
  lead: { fontSize: 15, color: NIGHT.dim, lineHeight: 21 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexBasis: '47%', flexGrow: 1, padding: 16, borderRadius: 22, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line, gap: 6 },
  tileValue: { fontSize: 22, fontWeight: '600', color: NIGHT.text, fontVariant: ['tabular-nums'] },
  tileLabel: { fontSize: 13, color: NIGHT.dim },
  card: { padding: 16, borderRadius: 22, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  section: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  meta: { fontSize: 13, color: NIGHT.dim },
  metaStrong: { fontSize: 15, fontWeight: '500', color: NIGHT.text },
  chart: { flexDirection: 'row', height: 140, gap: 8, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  barCount: { fontSize: 12, color: NIGHT.dim, fontVariant: ['tabular-nums'], minHeight: 16 },
  barTrack: { flex: 1, width: '100%', maxWidth: 30, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.05)', justifyContent: 'flex-end', overflow: 'hidden' },
  barFill: { width: '100%', borderRadius: 8 },
  barLabel: { fontSize: 12, color: NIGHT.faint },
  divider: { height: 1, backgroundColor: NIGHT.line },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: NIGHT.amber, borderColor: NIGHT.amber },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  linkValue: { fontSize: 17, fontWeight: '600', color: NIGHT.text, fontVariant: ['tabular-nums'] },
  signIn: { minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: NIGHT.cyan, paddingHorizontal: 20 },
  signInText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between' },
  status: { alignItems: 'center', gap: 2, flex: 1 },
  statusValue: { fontSize: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
});
