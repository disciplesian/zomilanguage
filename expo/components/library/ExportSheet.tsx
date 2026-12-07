import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BadgeCheck, FileJson, FileSpreadsheet, FileText, Layers, Printer, ScrollText, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { NIGHT, native, tap, useReduceMotion } from '@/components/library/ui';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { runExport, sourceSummary, type ExportFormat, type ExportJob, type ExportRow } from '@/lib/libraryExport';

type IconType = typeof FileText;

const FORMAT_INFO: Record<ExportFormat, { label: string; hint: string; Icon: IconType; color: string }> = {
  pdf: { label: 'PDF', hint: 'With the logo, ready to share', Icon: FileText, color: '#FF8FB1' },
  csv: { label: 'Spreadsheet', hint: 'Opens in Excel or Sheets', Icon: FileSpreadsheet, color: '#4DE8C2' },
  cards: { label: 'Flashcards', hint: 'Import into a flashcard app', Icon: Layers, color: '#FFB547' },
  txt: { label: 'Text', hint: 'Plain text for any app', Icon: ScrollText, color: '#00F0FF' },
  print: { label: 'Print', hint: 'Send to a printer', Icon: Printer, color: '#C9B6FF' },
  json: { label: 'Data file', hint: 'Everything, as one file', Icon: FileJson, color: '#FFF200' },
};

export interface ExportRange {
  id: string;
  label: string;
}

export interface ExportRequest {
  title: string;
  kind: ExportJob['kind'];
  formats: ExportFormat[];
  /** Rows for the chosen range; the first range is the default. */
  rows: (rangeId: string) => ExportRow[];
  ranges?: ExportRange[];
}

/**
 * One Export sheet for every screen: picture tiles with short labels, an
 * optional date range, and a line saying how many items are Verified or AI.
 */
export function useExportSheet() {
  const [req, setReq] = useState<ExportRequest | null>(null);
  const open = useCallback((r: ExportRequest) => {
    tap();
    setReq(r);
  }, []);
  const sheet = <ExportSheet request={req} onClose={() => setReq(null)} />;
  return { open, sheet };
}

function ExportSheet({ request, onClose }: { request: ExportRequest | null; onClose: () => void }) {
  const { t } = useUiLanguage();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [range, setRange] = useState<string>('all');
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ExportFormat | null>(null);
  const slide = useState(() => new Animated.Value(0))[0];
  const [shownFor, setShownFor] = useState<ExportRequest | null>(null);

  const visible = request !== null;
  if (request && shownFor !== request) {
    setShownFor(request);
    setRange(request.ranges?.[0]?.id ?? 'all');
    setError(null);
    setDone(null);
    setBusy(null);
  }

  const onShow = () => {
    slide.setValue(reduce ? 1 : 0);
    if (!reduce) Animated.spring(slide, { toValue: 1, speed: 16, bounciness: 6, useNativeDriver: native }).start();
  };

  const rows = request ? request.rows(range) : [];

  const pick = async (format: ExportFormat) => {
    if (!request || busy) return;
    tap('light');
    setBusy(format);
    setError(null);
    try {
      await runExport({ kind: request.kind, title: request.title, rows }, format);
      setDone(format);
      tap('success');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // Closing the share sheet without choosing is not an error.
      if (!/cancel/i.test(msg)) setError(t(msg || 'Export failed. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onShow={onShow} onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('Close')} />
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + 20 },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] },
          ]}
        >
          <View style={styles.grab} />
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} accessibilityRole="header">
                {t('Export')}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {request?.title}
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Close')}>
              <X size={20} color={NIGHT.dim} />
            </Pressable>
          </View>

          {request?.ranges && request.ranges.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {request.ranges.map((r) => {
                const on = r.id === range;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => {
                      tap();
                      setRange(r.id);
                      setDone(null);
                    }}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{t(r.label)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={styles.summary}>
            <BadgeCheck size={14} color={NIGHT.mint} />
            <Text style={styles.summaryText}>{rows.length ? sourceSummary(rows) : t('Nothing to export yet.')}</Text>
          </View>

          <View style={styles.grid}>
            {request?.formats.map((f) => {
              const info = FORMAT_INFO[f];
              const isBusy = busy === f;
              const isDone = done === f;
              return (
                <Pressable
                  key={f}
                  onPress={() => void pick(f)}
                  disabled={!rows.length || busy !== null}
                  style={({ pressed }) => [styles.tile, pressed && styles.pressed, !rows.length && styles.off]}
                  accessibilityRole="button"
                  accessibilityLabel={`${t(info.label)}. ${t(info.hint)}`}
                  accessibilityState={{ busy: isBusy, disabled: !rows.length }}
                  testID={`export-${f}`}
                >
                  <View style={[styles.tileIcon, { backgroundColor: `${info.color}1F` }]}>
                    {isBusy ? <ActivityIndicator color={info.color} /> : <info.Icon size={24} color={info.color} />}
                  </View>
                  <Text style={styles.tileLabel}>{t(info.label)}</Text>
                  <Text style={[styles.tileHint, isDone && { color: NIGHT.mint }]} numberOfLines={2}>
                    {isDone ? t('Done') : t(info.hint)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Text style={styles.foot}>{t('Each item is marked Verified or AI in the file.')}</Text>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(3,5,15,0.6)' },
  sheet: {
    backgroundColor: '#141A3C',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderWidth: 1,
    borderColor: NIGHT.line,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    gap: 14,
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.2)' },
  head: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 22, fontWeight: '600', color: NIGHT.text },
  sub: { fontSize: 13, color: NIGHT.dim, marginTop: 2 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  chips: { gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line },
  chipOn: { backgroundColor: 'rgba(0,240,255,0.14)', borderColor: 'rgba(0,240,255,0.5)' },
  chipText: { fontSize: 13, fontWeight: '500', color: NIGHT.dim },
  chipTextOn: { color: NIGHT.cyan },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryText: { fontSize: 13, color: NIGHT.dim, flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: 14,
    borderRadius: 20,
    backgroundColor: NIGHT.card,
    borderWidth: 1,
    borderColor: NIGHT.line,
    gap: 6,
    minHeight: 120,
  },
  tileIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  tileLabel: { fontSize: 16, fontWeight: '600', color: NIGHT.text },
  tileHint: { fontSize: 12, color: NIGHT.faint, lineHeight: 16 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  off: { opacity: 0.45 },
  error: { fontSize: 13, color: '#FF7A7A' },
  foot: { fontSize: 12, color: NIGHT.faint, textAlign: 'center' },
});
