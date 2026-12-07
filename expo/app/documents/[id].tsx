import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import {
  AlertTriangle,
  CheckCircle2,
  Columns2,
  Copy,
  Download,
  FileText,
  FileType2,
  Pencil,
  Printer,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { Text, TextInput } from '@/components/ScaledText';
import HornbillLoader from '@/components/HornbillLoader';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { DocumentError, deleteDocument, fetchDocument, renameDocument, type StoredDocument } from '@/lib/documents';
import { exportDocument, type DocumentExportFormat } from '@/lib/documentExport';
import { runDocument, useDocumentRuns } from '@/lib/documentRunner';

const BG = ['#0B0F24', '#1A1F4A', '#2A1F55'] as const;
const MINT = '#4DE8C2';
const cacheKey = (id: string) => `@zomi_doc_${id}`;

type View_ = 'translation' | 'side';

/** Reads one document: progress while translating, then the translation or both side by side. */
export default function DocumentReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useUiLanguage();
  const { getAccessToken } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const runs = useDocumentRuns();
  const run = id ? runs[id] : undefined;
  const { width } = useWindowDimensions();
  const wide = width > 700;

  const [mode, setMode] = useState<View_>('translation');
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState<DocumentExportFormat | null>(null);
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [offline, setOffline] = useState(false);

  const query = useQuery({
    queryKey: ['document', id],
    enabled: !!id,
    queryFn: async (): Promise<StoredDocument> => {
      try {
        const token = await getAccessToken();
        if (!token) throw new DocumentError('unauthorized', 'Sign in to translate documents.', 401, {});
        const doc = await fetchDocument(token, id);
        setOffline(false);
        AsyncStorage.setItem(cacheKey(id), JSON.stringify(doc)).catch(() => {});
        return doc;
      } catch (err) {
        const cached = await AsyncStorage.getItem(cacheKey(id)).catch(() => null);
        if (cached) {
          setOffline(true);
          return JSON.parse(cached) as StoredDocument;
        }
        throw err;
      }
    },
  });

  const doc = query.data;

  // Refetch whenever the runner finishes another section.
  const version = run?.version ?? 0;
  const lastVersion = useRef(version);
  useEffect(() => {
    if (version !== lastVersion.current) {
      lastVersion.current = version;
      void query.refetch();
    }
  }, [version, query]);

  // When a run stops, refresh the list too.
  const running = !!run?.running;
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && !running) {
      void query.refetch();
      void qc.invalidateQueries({ queryKey: ['documents'] });
      if (Platform.OS !== 'web' && !run?.error) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    wasRunning.current = running;
  }, [running, run?.error, query, qc]);

  // Resume a document that stopped while the app was closed.
  const resumedOnce = useRef(false);
  useEffect(() => {
    if (!doc || resumedOnce.current || offline) return;
    if (doc.status === 'translating' && !running && !run?.error) {
      resumedOnce.current = true;
      runDocument(doc.id, getAccessToken, { sectionsDone: doc.sectionsDone, sectionCount: doc.sectionCount });
    }
  }, [doc, running, run?.error, offline, getAccessToken]);

  const sectionCount = run?.sectionCount || doc?.sectionCount || 0;
  const sectionsDone = Math.max(run?.sectionsDone ?? 0, doc?.sectionsDone ?? 0);
  const finished = doc?.status === 'done' || (sectionCount > 0 && sectionsDone >= sectionCount && !running);
  const pct = sectionCount ? Math.round((sectionsDone / sectionCount) * 100) : 0;
  const verifiedPct = doc && doc.wordsTotal > 0 ? Math.round((doc.wordsVerified / doc.wordsTotal) * 100) : null;
  const lang = (l: string) => (l === 'zomi' ? 'Zomi' : 'English');

  const translationText = useMemo(
    () => (doc?.sections ?? []).map((s) => s.translation ?? '').filter(Boolean).join('\n\n'),
    [doc]
  );

  const retry = () => {
    if (!doc) return;
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    runDocument(doc.id, getAccessToken, { sectionsDone, sectionCount });
  };

  const saveTitle = async () => {
    const next = titleDraft.trim();
    setEditing(false);
    if (!doc || !next || next === doc.title) return;
    const token = await getAccessToken();
    if (!token) return;
    qc.setQueryData(['document', id], { ...doc, title: next });
    try {
      await renameDocument(token, doc.id, next.slice(0, 120));
      void qc.invalidateQueries({ queryKey: ['documents'] });
    } catch (err) {
      qc.setQueryData(['document', id], doc);
      Alert.alert(t('Could not rename'), err instanceof Error ? t(err.message) : '');
    }
  };

  const confirmDelete = () => {
    if (!doc) return;
    Alert.alert(t('Delete this document?'), t('This does not give back a document for this week.'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Delete'),
        style: 'destructive',
        onPress: async () => {
          const token = await getAccessToken();
          if (!token) return;
          try {
            await deleteDocument(token, doc.id);
            AsyncStorage.removeItem(cacheKey(doc.id)).catch(() => {});
            await qc.invalidateQueries({ queryKey: ['documents'] });
            router.back();
          } catch (err) {
            Alert.alert(t('Could not delete'), err instanceof Error ? t(err.message) : '');
          }
        },
      },
    ]);
  };

  const doExport = async (format: DocumentExportFormat) => {
    if (!doc) return;
    setExporting(format);
    try {
      await exportDocument(doc, format);
      setExportOpen(false);
    } catch (err) {
      Alert.alert(t('Could not export'), err instanceof Error ? t(err.message) : '');
    } finally {
      setExporting(null);
    }
  };

  const copyAll = async () => {
    await Clipboard.setStringAsync(translationText);
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setExportOpen(false);
  };

  const screenTitle = doc?.title ?? t('Document');

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: screenTitle,
          headerTransparent: true,
          headerTintColor: '#FFFFFF',
          headerRight: () =>
            doc ? (
              <Pressable onPress={confirmDelete} hitSlop={10} accessibilityLabel={t('Delete')} testID="doc-delete">
                <Trash2 size={20} color="rgba(255,255,255,0.8)" />
              </Pressable>
            ) : null,
        }}
      />
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />

      {!doc ? (
        <View style={styles.center}>
          {query.isLoading ? (
            <HornbillLoader size={72} caption={t('Opening...')} />
          ) : (
            <Pressable onPress={() => query.refetch()} style={styles.errorBox}>
              <AlertTriangle size={18} color={Colors.error} />
              <Text style={styles.errorText}>
                {t(query.error instanceof Error ? query.error.message : 'Could not open this document.')} {t('Tap to try again.')}
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Title */}
          {editing ? (
            <TextInput
              value={titleDraft}
              onChangeText={setTitleDraft}
              onBlur={saveTitle}
              onSubmitEditing={saveTitle}
              autoFocus
              returnKeyType="done"
              maxLength={120}
              style={styles.titleInput}
              testID="doc-title-input"
            />
          ) : (
            <Pressable
              onPress={() => {
                setTitleDraft(doc.title);
                setEditing(true);
              }}
              style={styles.titleRow}
              accessibilityLabel={t('Rename')}
            >
              <Text style={styles.title} numberOfLines={2}>
                {doc.title}
              </Text>
              <Pencil size={16} color="rgba(255,255,255,0.5)" />
            </Pressable>
          )}
          <Text style={styles.meta}>
            {lang(doc.source)} → {lang(doc.target)} · {doc.wordCount.toLocaleString()} {t('words')}
            {offline ? ` · ${t('Offline copy')}` : ''}
          </Text>

          {/* Progress or summary */}
          {!finished ? (
            <View style={styles.progressCard}>
              <View style={styles.progressTop}>
                {running ? <ActivityIndicator color={Colors.primary} /> : <AlertTriangle size={18} color={Colors.accent} />}
                <Text style={styles.progressTitle}>
                  {running
                    ? `${t('Translating')} · ${t('Section')} ${Math.min(sectionsDone + 1, sectionCount)} ${t('of')} ${sectionCount}`
                    : t('Paused')}
                </Text>
                <Text style={styles.progressPct}>{pct}%</Text>
              </View>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.max(3, pct)}%` }]} />
              </View>
              {run?.error ? <Text style={styles.progressError}>{t(run.error)}</Text> : null}
              {!running ? (
                <Pressable onPress={retry} style={styles.retryBtn} testID="doc-retry">
                  <RotateCw size={16} color="#0B0F24" />
                  <Text style={styles.retryText}>{t('Continue translating')}</Text>
                </Pressable>
              ) : (
                <Text style={styles.progressHint}>{t('You can leave this screen. Translation keeps going while the app is open.')}</Text>
              )}
            </View>
          ) : (
            <View style={styles.summaryCard}>
              <View style={styles.summaryIcon}>
                <ShieldCheck size={22} color={MINT} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.summaryTitle}>
                  {verifiedPct !== null ? `${verifiedPct}% ${t('verified words')}` : t('Translation done')}
                </Text>
                <Text style={styles.summarySub}>
                  {doc.wordsVerified.toLocaleString()} {t('of')} {doc.wordsTotal.toLocaleString()}{' '}
                  {t('words came from the verified dictionary. The rest is AI.')}
                </Text>
              </View>
            </View>
          )}

          {/* View toggle + export */}
          <View style={styles.toolbar}>
            <View style={styles.segment}>
              {(['translation', 'side'] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setMode(m)}
                  style={[styles.segmentBtn, mode === m && styles.segmentOn]}
                  testID={`doc-mode-${m}`}
                >
                  {m === 'side' ? <Columns2 size={15} color={mode === m ? '#0B0F24' : Colors.text} /> : null}
                  <Text style={[styles.segmentText, mode === m && { color: '#0B0F24' }]}>
                    {m === 'translation' ? t('Translation') : t('Side by side')}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => setExportOpen(true)}
              disabled={sectionsDone === 0}
              style={[styles.exportBtn, sectionsDone === 0 && { opacity: 0.4 }]}
              testID="doc-export"
            >
              <Download size={18} color={Colors.primary} />
              <Text style={styles.exportText}>{t('Export')}</Text>
            </Pressable>
          </View>

          {/* Sections */}
          <View style={{ gap: 14 }}>
            {doc.sections.map((s, i) => {
              const done = !!s.translation;
              const isVerified = s.kind === 'verified' || s.kind === 'correction';
              const badge = done ? (
                <View style={[styles.badge, isVerified ? styles.badgeVerified : styles.badgeAi]}>
                  {isVerified ? <CheckCircle2 size={12} color={MINT} /> : <Sparkles size={12} color={Colors.accent} />}
                  <Text style={[styles.badgeText, { color: isVerified ? MINT : Colors.accent }]}>
                    {isVerified
                      ? t('Verified')
                      : s.wordsTotal
                        ? `AI · ${s.wordsVerified ?? 0}/${s.wordsTotal} ${t('verified')}`
                        : 'AI'}
                  </Text>
                </View>
              ) : null;

              const pending = (
                <View style={styles.pending}>
                  {running && i === sectionsDone ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
                  <Text style={styles.pendingText}>{running && i === sectionsDone ? t('Translating...') : t('Waiting')}</Text>
                </View>
              );

              return (
                <View key={i} style={styles.section}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionNum}>
                      {t('Section')} {i + 1}
                    </Text>
                    {badge}
                  </View>
                  {mode === 'translation' ? (
                    done ? (
                      <Text style={styles.translation} selectable>
                        {s.translation}
                      </Text>
                    ) : (
                      <>
                        <Text style={styles.original} numberOfLines={3}>
                          {s.text}
                        </Text>
                        {pending}
                      </>
                    )
                  ) : (
                    <View style={wide ? styles.sideRow : styles.sideStack}>
                      <View style={wide ? styles.sideCol : null}>
                        <Text style={styles.colLabel}>{lang(doc.source)}</Text>
                        <Text style={styles.original} selectable>
                          {s.text}
                        </Text>
                      </View>
                      {wide ? <View style={styles.divider} /> : <View style={styles.hDivider} />}
                      <View style={wide ? styles.sideCol : null}>
                        <Text style={styles.colLabel}>{lang(doc.target)}</Text>
                        {done ? (
                          <Text style={styles.translation} selectable>
                            {s.translation}
                          </Text>
                        ) : (
                          pending
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}

      <Modal visible={exportOpen} transparent animationType="slide" onRequestClose={() => setExportOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setExportOpen(false)} />
        <View style={styles.sheet}>
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle}>{t('Export')}</Text>
            <Pressable onPress={() => setExportOpen(false)} hitSlop={10} accessibilityLabel={t('Close')}>
              <X size={22} color={Colors.textSecondary} />
            </Pressable>
          </View>
          {!finished ? <Text style={styles.sheetNote}>{t('Only the finished sections are exported.')}</Text> : null}
          <View style={styles.sheetGrid}>
            <ExportTile label={t('PDF')} color="#FF4D6A" Icon={FileText} busy={exporting === 'pdf'} onPress={() => doExport('pdf')} />
            <ExportTile label={t('Side by side PDF')} color="#00F0FF" Icon={Columns2} busy={exporting === 'side'} onPress={() => doExport('side')} />
            <ExportTile label={t('Word')} color="#4F8BFF" Icon={FileType2} busy={exporting === 'word'} onPress={() => doExport('word')} />
            <ExportTile label={t('Text')} color="#4DE8C2" Icon={Printer} busy={exporting === 'txt'} onPress={() => doExport('txt')} />
            <ExportTile label={t('Copy')} color="#FFC83D" Icon={Copy} busy={false} onPress={copyAll} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ExportTile({
  label,
  color,
  Icon,
  busy,
  onPress,
}: {
  label: string;
  color: string;
  Icon: typeof FileText;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [styles.exportTile, pressed && { transform: [{ scale: 0.96 }], opacity: 0.9 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.exportIcon, { backgroundColor: `${color}22` }]}>
        {busy ? <ActivityIndicator color={color} /> : <Icon size={24} color={color} />}
      </View>
      <Text style={styles.exportLabel} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F24' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'web' ? 72 : 110,
    paddingBottom: 60,
    maxWidth: 980,
    width: '100%',
    alignSelf: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 22, fontWeight: '600', color: Colors.text, flexShrink: 1 },
  titleInput: {
    fontSize: 22, fontWeight: '600', color: Colors.text, borderBottomWidth: 1, borderBottomColor: Colors.primary, paddingVertical: 4,
  },
  meta: { fontSize: 13, color: Colors.textSecondary, marginTop: 6 },
  progressCard: {
    marginTop: 16, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(0,240,255,0.3)', backgroundColor: 'rgba(255,255,255,0.05)', padding: 16, gap: 10,
  },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTitle: { fontSize: 15, fontWeight: '600', color: Colors.text, flex: 1 },
  progressPct: { fontSize: 15, fontWeight: '600', color: Colors.primary },
  progressError: { fontSize: 13, color: Colors.error },
  progressHint: { fontSize: 13, color: Colors.textSecondary },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.1)', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  retryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 12, backgroundColor: Colors.primary,
  },
  retryText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  summaryCard: {
    marginTop: 16, flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 18, borderWidth: 1,
    borderColor: 'rgba(77,232,194,0.35)', backgroundColor: 'rgba(77,232,194,0.08)', padding: 16,
  },
  summaryIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: 'rgba(77,232,194,0.15)', alignItems: 'center', justifyContent: 'center' },
  summaryTitle: { fontSize: 17, fontWeight: '600', color: Colors.text },
  summarySub: { fontSize: 13, color: Colors.textSecondary, marginTop: 2, lineHeight: 18 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, marginBottom: 14 },
  segment: { flex: 1, flexDirection: 'row', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)', padding: 3 },
  segmentBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 10 },
  segmentOn: { backgroundColor: Colors.primary },
  segmentText: { fontSize: 13, fontWeight: '600', color: Colors.text },
  exportBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 14, borderRadius: 12,
    borderWidth: 1, borderColor: 'rgba(0,240,255,0.4)',
  },
  exportText: { fontSize: 15, fontWeight: '600', color: Colors.primary },
  section: {
    borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.04)', padding: 14, gap: 10,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionNum: { fontSize: 12, fontWeight: '500', color: Colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1 },
  badgeVerified: { borderColor: 'rgba(77,232,194,0.4)', backgroundColor: 'rgba(77,232,194,0.1)' },
  badgeAi: { borderColor: 'rgba(255,242,0,0.35)', backgroundColor: 'rgba(255,242,0,0.08)' },
  badgeText: { fontSize: 12, fontWeight: '500' },
  translation: { fontSize: 17, lineHeight: 25, color: Colors.text },
  original: { fontSize: 15, lineHeight: 21, color: Colors.textSecondary },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pendingText: { fontSize: 13, color: Colors.textMuted },
  sideRow: { flexDirection: 'row', gap: 14 },
  sideStack: { gap: 10 },
  sideCol: { flex: 1, gap: 4 },
  divider: { width: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  hDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  colLabel: { fontSize: 12, fontWeight: '500', color: Colors.primary, marginBottom: 2 },
  errorBox: {
    flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: 14,
    backgroundColor: 'rgba(255,94,94,0.1)', borderWidth: 1, borderColor: 'rgba(255,94,94,0.3)',
  },
  errorText: { fontSize: 15, color: Colors.error, flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: '#161B3A', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36,
    borderTopWidth: 1, borderColor: 'rgba(0,240,255,0.25)',
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 17, fontWeight: '600', color: Colors.text },
  sheetNote: { fontSize: 13, color: Colors.textSecondary, marginTop: 6 },
  sheetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16 },
  exportTile: {
    width: '31%', flexGrow: 1, minHeight: 96, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.05)', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10,
  },
  exportIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  exportLabel: { fontSize: 13, fontWeight: '500', color: Colors.text, textAlign: 'center' },
});
