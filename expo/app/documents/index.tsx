import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  CloudDownload,
  FileText,
  FileType2,
  Image as ImageIcon,
  AlertTriangle,
} from 'lucide-react-native';
import { Text } from '@/components/ScaledText';
import AuthCard from '@/components/AuthCard';
import PageBottomNav, { PAGE_BOTTOM_NAV_SPACING } from '@/components/PageBottomNav';
import HornbillLoader from '@/components/HornbillLoader';
import AllowanceRing from '@/components/documents/AllowanceRing';
import NewDocumentSheet, { type DocumentDraft } from '@/components/documents/NewDocumentSheet';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { DocumentError, fetchDocuments, deleteDocument, resetLabel, type DocumentSummary } from '@/lib/documents';
import { importDocument, type ImportKind } from '@/lib/documentImport';
import { runDocument, useDocumentRuns } from '@/lib/documentRunner';

const BG = ['#0B0F24', '#1A1F4A', '#2A1F55'] as const;

const KIND_STYLE: Record<string, { color: string; Icon: typeof FileText }> = {
  pdf: { color: '#FF4D6A', Icon: FileText },
  word: { color: '#4F8BFF', Icon: FileType2 },
  photo: { color: '#FFC83D', Icon: Camera },
  paste: { color: '#4DE8C2', Icon: ClipboardPaste },
};

/** Laimai: the person's translated documents and the week's allowance. */
export default function DocumentsScreen() {
  const { t } = useUiLanguage();
  const { user, getAccessToken } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const runs = useDocumentRuns();
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [importing, setImporting] = useState<ImportKind | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const query = useQuery({
    queryKey: ['documents', user?.id],
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new DocumentError('unauthorized', 'Sign in to translate documents.', 401, {});
      return fetchDocuments(token);
    },
    enabled: !!user,
    staleTime: 10_000,
  });

  const allowance = query.data?.allowance ?? null;
  const documents = useMemo(() => query.data?.documents ?? [], [query.data]);

  // Resume documents that stopped half way (closed app, lost signal).
  const resumed = useRef(new Set<string>());
  useEffect(() => {
    for (const d of documents) {
      if (d.status === 'translating' && !resumed.current.has(d.id) && !runs[d.id]?.running) {
        resumed.current.add(d.id);
        runDocument(d.id, getAccessToken, { sectionsDone: d.sectionsDone, sectionCount: d.sectionCount });
      }
    }
  }, [documents, runs, getAccessToken]);

  // Refresh the list when a run finishes.
  const runningCount = Object.values(runs).filter((r) => r.running).length;
  const prevRunning = useRef(runningCount);
  useEffect(() => {
    if (runningCount < prevRunning.current) void qc.invalidateQueries({ queryKey: ['documents'] });
    prevRunning.current = runningCount;
  }, [runningCount, qc]);

  const onRefresh = async () => {
    setRefreshing(true);
    await query.refetch();
    setRefreshing(false);
  };

  const startImport = useCallback(
    async (kind: ImportKind) => {
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const token = await getAccessToken();
      if (!token) return;
      setImporting(kind);
      try {
        const result = await importDocument(kind, token);
        if (result) {
          if (!result.text.trim()) throw new DocumentError('no_text', 'No text was found in this file.', 0, {});
          setDraft({ text: result.text, title: result.title });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'The file could not be opened.';
        const denied = err instanceof DocumentError && err.code === 'camera_denied';
        Alert.alert(t('Could not open'), t(message), denied
          ? [{ text: t('Cancel'), style: 'cancel' }, { text: t('Settings'), onPress: () => Linking.openSettings() }]
          : undefined);
      } finally {
        setImporting(null);
      }
    },
    [getAccessToken, t]
  );

  const pickPhoto = () => {
    if (Platform.OS === 'web') return startImport('library');
    Alert.alert(t('Photo of a page'), undefined, [
      { text: t('Take a photo'), onPress: () => startImport('camera') },
      { text: t('Choose from photos'), onPress: () => startImport('library') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  };

  const pasteText = async () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    let text = '';
    try {
      text = (await Clipboard.getStringAsync()) ?? '';
    } catch {
      text = '';
    }
    setDraft({ text, title: '' });
  };

  const confirmDelete = (doc: DocumentSummary) => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(t('Delete this document?'), `${doc.title}\n\n${t('This does not give back a document for this week.')}`, [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: async () => {
          const token = await getAccessToken();
          if (!token) return;
          try {
            await deleteDocument(token, doc.id);
            await qc.invalidateQueries({ queryKey: ['documents'] });
          } catch (err) {
            Alert.alert(t('Could not delete'), err instanceof Error ? t(err.message) : '');
          }
        },
      },
    ]);
  };

  const header = <Stack.Screen options={{ title: t('Documents'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />;

  if (!user) {
    return (
      <View style={styles.container}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}>
          <View style={styles.introCard}>
            <View style={styles.introIcons}>
              {(['pdf', 'word', 'photo'] as const).map((k) => {
                const { color, Icon } = KIND_STYLE[k];
                return (
                  <View key={k} style={[styles.introIcon, { backgroundColor: `${color}22`, borderColor: `${color}66` }]}>
                    <Icon size={22} color={color} />
                  </View>
                );
              })}
            </View>
            <Text style={styles.introTitle}>{t('Translate whole documents')}</Text>
            <Text style={styles.introBody}>
              {t('PDF, Word, photos of pages or pasted text, up to 7,000 words. 3 documents a week, free. Sign in to start.')}
            </Text>
          </View>
          <AuthCard />
        </ScrollView>
        <PageBottomNav />
      </View>
    );
  }

  const left = allowance?.remaining ?? 0;
  const limit = allowance?.limit ?? 3;

  return (
    <View style={styles.container}>
      {header}
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.allowanceCard} testID="doc-allowance">
          <AllowanceRing remaining={left} limit={limit} />
          <View style={{ flex: 1 }}>
            {query.isLoading ? (
              <ActivityIndicator color={Colors.primary} style={{ alignSelf: 'flex-start' }} />
            ) : (
              <>
                <Text style={styles.allowanceTitle}>
                  {left} {t('of')} {limit} {t('left this week')}
                </Text>
                <Text style={styles.allowanceSub}>
                  {t('Resets')} {resetLabel(allowance?.resetAt, 'en')} · {t('up to')}{' '}
                  {(allowance?.maxWords ?? 7000).toLocaleString()} {t('words')}
                </Text>
              </>
            )}
          </View>
        </View>

        <View style={styles.tiles}>
          <Tile kind="pdf" label={t('PDF')} busy={importing === 'pdf'} onPress={() => startImport('pdf')} />
          <Tile kind="word" label={t('Word')} busy={importing === 'word'} onPress={() => startImport('word')} />
          <Tile kind="photo" label={t('Photo')} busy={importing === 'camera' || importing === 'library'} onPress={pickPhoto} />
          <Tile kind="paste" label={t('Paste')} busy={false} onPress={pasteText} />
        </View>
        <Pressable onPress={() => startImport('text')} style={styles.textFileLink} hitSlop={8}>
          <Text style={styles.textFileText}>{importing === 'text' ? t('Opening...') : t('Open a text file')}</Text>
        </Pressable>

        {importing === 'pdf' || importing === 'camera' || importing === 'library' ? (
          <View style={styles.reading}>
            <HornbillLoader size={56} caption={t('Reading the text...')} />
          </View>
        ) : null}

        {query.error ? (
          <Pressable onPress={() => query.refetch()} style={styles.errorBox}>
            <AlertTriangle size={18} color={Colors.error} />
            <Text style={styles.errorText}>{t((query.error as Error).message)} {t('Tap to try again.')}</Text>
          </Pressable>
        ) : null}

        {documents.length === 0 && !query.isLoading && !query.error ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('No documents yet')}</Text>
            <Text style={styles.emptyBody}>{t('Add a letter from school, a form or a notice above. You check it before anything is sent.')}</Text>
          </View>
        ) : null}

        <View style={{ gap: 12 }}>
          {documents.map((doc) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              run={runs[doc.id]}
              onPress={() => router.push({ pathname: '/documents/[id]', params: { id: doc.id } })}
              onLongPress={() => confirmDelete(doc)}
            />
          ))}
        </View>

        <View style={styles.footerNote}>
          <CloudDownload size={18} color={Colors.primary} />
          <Text style={styles.footerText}>{t('Opened documents stay readable offline · Download as PDF, Word or text')}</Text>
        </View>
      </ScrollView>

      <NewDocumentSheet
        draft={draft}
        allowance={allowance}
        getToken={getAccessToken}
        onClose={() => setDraft(null)}
        onCreated={({ id, sectionCount, allowance: next }) => {
          setDraft(null);
          qc.setQueryData(['documents', user.id], (prev: typeof query.data) =>
            prev ? { ...prev, allowance: next } : prev
          );
          void qc.invalidateQueries({ queryKey: ['documents'] });
          runDocument(id, getAccessToken, { sectionsDone: 0, sectionCount });
          router.push({ pathname: '/documents/[id]', params: { id } });
        }}
      />
      <PageBottomNav />
    </View>
  );
}

function Tile({ kind, label, busy, onPress }: { kind: keyof typeof KIND_STYLE; label: string; busy: boolean; onPress: () => void }) {
  const { color, Icon } = KIND_STYLE[kind];
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Animated.View style={[styles.tileWrap, { transform: [{ scale }] }]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => to(0.94)}
        onPressOut={() => to(1)}
        disabled={busy}
        style={styles.tile}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={`doc-add-${kind}`}
      >
        <View style={[styles.tileIcon, { backgroundColor: `${color}22` }]}>
          {busy ? <ActivityIndicator color={color} /> : kind === 'photo' ? <ImageIcon size={26} color={color} /> : <Icon size={26} color={color} />}
        </View>
        <Text style={styles.tileLabel} numberOfLines={1}>
          + {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

function DocumentRow({
  doc,
  run,
  onPress,
  onLongPress,
}: {
  doc: DocumentSummary;
  run?: { running: boolean; sectionsDone: number; sectionCount: number; error: string | null };
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t } = useUiLanguage();
  const done = run?.sectionsDone ?? doc.sectionsDone;
  const count = run?.sectionCount || doc.sectionCount || 1;
  const finished = doc.status === 'done' || (done >= count && !run?.running);
  const pct = Math.round((done / count) * 100);
  const lang = (l: string) => (l === 'zomi' ? 'Zomi' : 'English');
  const verifiedPct = doc.wordsTotal > 0 ? Math.round((doc.wordsVerified / doc.wordsTotal) * 100) : null;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
      testID={`doc-row-${doc.id}`}
    >
      <View style={[styles.rowIcon, { backgroundColor: finished ? 'rgba(77,232,194,0.15)' : 'rgba(0,240,255,0.15)' }]}>
        <FileText size={22} color={finished ? '#4DE8C2' : Colors.primary} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {doc.title}
        </Text>
        {finished ? (
          <View style={styles.rowMeta}>
            <CheckCircle2 size={14} color="#4DE8C2" />
            <Text style={styles.rowMetaText}>
              {t('Done')} · {lang(doc.source)} → {lang(doc.target)}
              {verifiedPct !== null ? ` · ${verifiedPct}% ${t('verified')}` : ''}
            </Text>
          </View>
        ) : (
          <>
            <Text style={[styles.rowMetaText, run?.error ? { color: Colors.error } : null]}>
              {run?.error
                ? t('Paused. Open to continue.')
                : `${pct}% · ${t('Section')} ${Math.min(done + 1, count)} ${t('of')} ${count}`}
            </Text>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.max(4, pct)}%` }]} />
            </View>
          </>
        )}
      </View>
      <ChevronRight size={18} color="rgba(255,255,255,0.45)" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F24' },
  scroll: { paddingHorizontal: 18, paddingTop: Platform.OS === 'web' ? 72 : 110, gap: 0, maxWidth: 720, width: '100%', alignSelf: 'center' },
  introCard: {
    borderRadius: 22, borderWidth: 1, borderColor: 'rgba(0,240,255,0.3)', backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 20, marginBottom: 16, alignItems: 'center',
  },
  introIcons: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  introIcon: { width: 48, height: 48, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  introTitle: { fontSize: 22, fontWeight: '600', color: Colors.text, textAlign: 'center' },
  introBody: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  allowanceCard: {
    flexDirection: 'row', alignItems: 'center', gap: 16, borderRadius: 22, borderWidth: 1,
    borderColor: 'rgba(0,240,255,0.3)', backgroundColor: 'rgba(255,255,255,0.05)', padding: 18,
  },
  allowanceTitle: { fontSize: 20, fontWeight: '600', color: Colors.text },
  allowanceSub: { fontSize: 13, color: Colors.textSecondary, marginTop: 4 },
  tiles: { flexDirection: 'row', gap: 10, marginTop: 16 },
  tileWrap: { flex: 1 },
  tile: {
    minHeight: 104, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(0,240,255,0.25)',
    backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12,
  },
  tileIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 13, fontWeight: '600', color: Colors.text },
  textFileLink: { alignSelf: 'center', paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
  textFileText: { fontSize: 13, fontWeight: '500', color: Colors.primary },
  reading: { alignItems: 'center', paddingVertical: 8, marginBottom: 8 },
  errorBox: {
    flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: 14,
    backgroundColor: 'rgba(255,94,94,0.1)', borderWidth: 1, borderColor: 'rgba(255,94,94,0.3)', marginBottom: 12,
  },
  errorText: { fontSize: 15, color: Colors.error, flex: 1 },
  empty: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: Colors.text },
  emptyBody: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', marginTop: 6, lineHeight: 21 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)', padding: 14,
  },
  rowIcon: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 6 },
  rowTitle: { fontSize: 17, fontWeight: '600', color: Colors.text },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowMetaText: { fontSize: 13, color: Colors.textSecondary },
  bar: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: Colors.primary },
  footerNote: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', marginTop: 24, paddingHorizontal: 8 },
  footerText: { fontSize: 13, color: Colors.textSecondary, flexShrink: 1 },
});
