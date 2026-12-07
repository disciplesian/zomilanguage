import React, { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ScaledText';
import * as Haptics from 'expo-haptics';
import { CheckCircle2, Flag, PenLine, PlusCircle, X } from 'lucide-react-native';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { getAnonymousId } from '@/lib/anonymousId';
import { reportTranslation, suggestWord } from '@/lib/portal';

export type FeedbackMode = 'report' | 'suggest';

export interface FeedbackTarget {
  sourceText: string;
  translatedText: string;
  sourceLang: 'zomi' | 'english';
  targetLang: string;
}

/** Report reason sent to the review queue, with the better wording first so moderators see it at once. */
export function composeReportReason(better: string, note: string): string {
  const parts: string[] = [];
  if (better.trim()) parts.push(`Better translation: ${better.trim()}`);
  if (note.trim()) parts.push(note.trim());
  return parts.join('\n').slice(0, 500);
}

const haptic = (kind: 'light' | 'success') => {
  if (Platform.OS === 'web') return;
  if (kind === 'light') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  else void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
};

/**
 * Shared "report / suggest a better translation / suggest a word" sheet.
 * Everything goes to the admin review queue; nothing changes until an editor approves.
 */
export function useFeedbackSheet() {
  const [state, setState] = useState<{ target: FeedbackTarget; mode: FeedbackMode } | null>(null);
  const open = useCallback((target: FeedbackTarget, mode: FeedbackMode = 'report') => {
    haptic('light');
    setState({ target, mode });
  }, []);
  const sheet = <FeedbackSheet state={state} onClose={() => setState(null)} />;
  return { open, sheet };
}

function FeedbackSheet({ state, onClose }: { state: { target: FeedbackTarget; mode: FeedbackMode } | null; onClose: () => void }) {
  const { t } = useUiLanguage();
  const { getAccessToken } = useAuth();
  const [shownFor, setShownFor] = useState<typeof state>(null);
  const [better, setBetter] = useState('');
  const [reason, setReason] = useState('');
  const [zomi, setZomi] = useState('');
  const [english, setEnglish] = useState('');
  const [example, setExample] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  if (state && shownFor !== state) {
    const word = state.target.sourceText.trim();
    const meaning = state.target.translatedText.trim();
    setShownFor(state);
    setBetter('');
    setReason('');
    setExample('');
    setZomi(state.target.sourceLang === 'zomi' ? word : meaning);
    setEnglish(state.target.sourceLang === 'zomi' ? meaning : word);
    setError(null);
    setSent(null);
    setBusy(false);
  }

  const mode = state?.mode ?? 'report';
  const target = state?.target;

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const opts = { authToken: await getAccessToken(), anonymousId: await getAnonymousId() };
      if (mode === 'report') {
        await reportTranslation(
          {
            sourceText: target.sourceText.trim(),
            translatedText: target.translatedText.trim(),
            sourceLang: target.sourceLang,
            targetLang: target.targetLang,
            reason: composeReportReason(better, reason),
          },
          opts
        );
        setSent(t('Thank you. The team will check this translation.'));
      } else {
        await suggestWord({ zomi: zomi.trim(), english: english.trim(), example: example.trim() || undefined }, opts);
        setSent(t('Thank you. An editor will review your word.'));
      }
      haptic('success');
      setTimeout(onClose, 1600);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const canSend = mode === 'report' ? true : zomi.trim().length > 0 && english.trim().length > 0;
  const betterLabel = target?.targetLang === 'zomi' ? t('Better Zomi (optional)') : t('Better translation (optional)');

  return (
    <Modal visible={state !== null} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={t('Cancel')} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">
              {mode === 'report' ? t('Suggest a better translation') : t('Suggest a word')}
            </Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Cancel')}>
              <X size={20} color={Colors.textSecondary} />
            </Pressable>
          </View>

          {sent ? (
            <View style={styles.sentBox} accessibilityLiveRegion="polite">
              <CheckCircle2 size={40} color={Colors.success} />
              <Text style={styles.sentBig}>{sent}</Text>
              <Text style={styles.sentSmall}>{t('You can follow it in My contributions.')}</Text>
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
              {mode === 'report' && target ? (
                <>
                  <View style={styles.quote}>
                    <Text style={styles.quoteSource} numberOfLines={3}>
                      {target.sourceText.trim()}
                    </Text>
                    <Text style={styles.quoteResult} numberOfLines={3}>
                      {target.translatedText.trim()}
                    </Text>
                  </View>
                  <Text style={styles.label}>{betterLabel}</Text>
                  <TextInput
                    value={better}
                    onChangeText={setBetter}
                    placeholder={t('Type how you would say it')}
                    placeholderTextColor={Colors.textMuted}
                    multiline
                    maxLength={300}
                    style={[styles.input, styles.multiline]}
                    testID="feedback-better"
                  />
                  <Text style={styles.label}>{t('What is wrong? (optional)')}</Text>
                  <TextInput
                    value={reason}
                    onChangeText={setReason}
                    placeholder={t('For example: the meaning is different')}
                    placeholderTextColor={Colors.textMuted}
                    multiline
                    maxLength={180}
                    style={[styles.input, styles.multiline]}
                  />
                  <Text style={styles.hint}>{t('You can also just tap Send to report it.')}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Zomi</Text>
                  <TextInput value={zomi} onChangeText={setZomi} autoCapitalize="none" autoCorrect={false} maxLength={100} style={styles.input} />
                  <Text style={styles.label}>{t('English')}</Text>
                  <TextInput value={english} onChangeText={setEnglish} autoCapitalize="none" maxLength={200} style={styles.input} />
                  <Text style={styles.label}>{t('Example sentence (optional)')}</Text>
                  <TextInput value={example} onChangeText={setExample} multiline maxLength={500} style={[styles.input, styles.multiline]} />
                </>
              )}
            </ScrollView>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {!sent && (
            <Pressable
              onPress={() => void submit()}
              disabled={busy || !canSend}
              style={({ pressed }) => [styles.send, (busy || !canSend) && styles.sendOff, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy || !canSend, busy }}
              testID="feedback-send"
            >
              <Text style={styles.sendText}>{busy ? t('Sending…') : t('Send')}</Text>
            </Pressable>
          )}
          <Text style={styles.foot}>{t('An editor checks every suggestion before anything changes.')}</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Small icon button for cards: opens the report sheet. */
export function ReportIconButton({ onPress, color = 'rgba(255,255,255,0.7)' }: { onPress: () => void; color?: string }) {
  const { t } = useUiLanguage();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t('Suggest a better translation')}
      testID="report-icon"
    >
      <Flag size={17} color={color} />
    </Pressable>
  );
}

/**
 * Under a translation: "Suggest a better translation" sends a report with an
 * optional better wording, and for single words "Suggest a word" sends a
 * dictionary suggestion an editor approves before it becomes verified.
 */
export default function TranslationFeedback({
  sourceText,
  translatedText,
  sourceLang,
  targetLang,
  singleWord,
}: FeedbackTarget & { singleWord: boolean }) {
  const { t } = useUiLanguage();
  const feedback = useFeedbackSheet();
  const target = { sourceText, translatedText, sourceLang, targetLang };

  return (
    <>
      <View style={styles.row}>
        <Pressable
          onPress={() => feedback.open(target, 'report')}
          style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={t('Suggest a better translation')}
          testID="report-translation"
        >
          <PenLine size={14} color={Colors.textSecondary} />
          <Text style={styles.pillText}>{t('Suggest a better translation')}</Text>
        </Pressable>
        {singleWord ? (
          <Pressable
            onPress={() => feedback.open(target, 'suggest')}
            style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('Suggest a word')}
            testID="suggest-word"
          >
            <PlusCircle size={14} color={Colors.textSecondary} />
            <Text style={styles.pillText}>{t('Suggest a word')}</Text>
          </Pressable>
        ) : null}
      </View>
      {feedback.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  pillText: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  pressed: { opacity: 0.75 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(3,5,15,0.6)' },
  sheet: {
    backgroundColor: '#141A3C',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '600', color: Colors.text, flex: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  quote: { backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 14, padding: 12, marginBottom: 16, gap: 4 },
  quoteSource: { fontSize: 15, color: Colors.text },
  quoteResult: { fontSize: 15, color: Colors.primary },
  label: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary, marginBottom: 6 },
  input: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginBottom: 12,
  },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  hint: { fontSize: 12, color: Colors.textMuted, marginBottom: 8 },
  error: { fontSize: 13, color: Colors.error, marginBottom: 12 },
  send: { minHeight: 48, borderRadius: 14, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  sendOff: { opacity: 0.45 },
  sendText: { fontSize: 16, fontWeight: '600', color: Colors.background },
  sentBox: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  sentBig: { fontSize: 17, fontWeight: '600', color: Colors.text, textAlign: 'center' },
  sentSmall: { fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },
  foot: { fontSize: 12, color: Colors.textMuted, textAlign: 'center', marginTop: 12 },
});
