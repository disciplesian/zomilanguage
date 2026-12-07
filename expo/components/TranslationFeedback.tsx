import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/ScaledText';
import * as Haptics from 'expo-haptics';
import { Flag, PlusCircle, X } from 'lucide-react-native';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { getAnonymousId } from '@/lib/anonymousId';
import { reportTranslation, suggestWord } from '@/lib/portal';

type Sheet = 'report' | 'suggest' | null;

/**
 * Under a translation: "Wrong translation?" sends a report the team reviews,
 * and for single words "Suggest a word" sends a dictionary suggestion an
 * editor approves before it becomes verified for everyone.
 */
export default function TranslationFeedback({
  sourceText,
  translatedText,
  sourceLang,
  targetLang,
  singleWord,
}: {
  sourceText: string;
  translatedText: string;
  sourceLang: 'zomi' | 'english';
  targetLang: string;
  singleWord: boolean;
}) {
  const { t } = useUiLanguage();
  const { getAccessToken } = useAuth();
  const [sheet, setSheet] = useState<Sheet>(null);
  const [reason, setReason] = useState('');
  const [zomi, setZomi] = useState('');
  const [english, setEnglish] = useState('');
  const [example, setExample] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const tap = () => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const open = (next: Exclude<Sheet, null>) => {
    tap();
    setError(null);
    setReason('');
    setExample('');
    const word = sourceText.trim();
    const meaning = translatedText.trim();
    setZomi(sourceLang === 'zomi' ? word : meaning);
    setEnglish(sourceLang === 'zomi' ? meaning : word);
    setSheet(next);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const opts = { authToken: await getAccessToken(), anonymousId: await getAnonymousId() };
      if (sheet === 'report') {
        await reportTranslation(
          { sourceText: sourceText.trim(), translatedText: translatedText.trim(), sourceLang, targetLang, reason: reason.trim() },
          opts
        );
        setSent(t('Thank you. The team will check this translation.'));
      } else {
        await suggestWord({ zomi: zomi.trim(), english: english.trim(), example: example.trim() || undefined }, opts);
        setSent(t('Thank you. An editor will review your word.'));
      }
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSheet(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Something went wrong. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const canSend = sheet === 'report' ? true : zomi.trim().length > 0 && english.trim().length > 0;

  return (
    <>
      {sent ? (
        <Text style={styles.sent} accessibilityLiveRegion="polite">
          {sent}
        </Text>
      ) : (
        <View style={styles.row}>
          <Pressable
            onPress={() => open('report')}
            style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('Wrong translation?')}
            testID="report-translation"
          >
            <Flag size={14} color={Colors.textSecondary} />
            <Text style={styles.pillText}>{t('Wrong translation?')}</Text>
          </Pressable>
          {singleWord ? (
            <Pressable
              onPress={() => open('suggest')}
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
      )}

      <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheet(null)} accessibilityLabel={t('Cancel')} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} accessibilityRole="header">
                {sheet === 'report' ? t('Wrong translation?') : t('Suggest a word')}
              </Text>
              <Pressable onPress={() => setSheet(null)} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Cancel')}>
                <X size={20} color={Colors.textSecondary} />
              </Pressable>
            </View>

            {sheet === 'report' ? (
              <>
                <View style={styles.quote}>
                  <Text style={styles.quoteSource} numberOfLines={3}>{sourceText.trim()}</Text>
                  <Text style={styles.quoteResult} numberOfLines={3}>{translatedText.trim()}</Text>
                </View>
                <Text style={styles.label}>{t('What is wrong? (optional)')}</Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  placeholder={t('For example: the meaning is different')}
                  placeholderTextColor={Colors.textMuted}
                  multiline
                  maxLength={500}
                  style={[styles.input, styles.multiline]}
                />
              </>
            ) : (
              <>
                <Text style={styles.label}>Zomi</Text>
                <TextInput value={zomi} onChangeText={setZomi} autoCapitalize="none" autoCorrect={false} maxLength={100} style={styles.input} />
                <Text style={styles.label}>{t('English')}</Text>
                <TextInput value={english} onChangeText={setEnglish} autoCapitalize="none" maxLength={200} style={styles.input} />
                <Text style={styles.label}>{t('Example sentence (optional)')}</Text>
                <TextInput
                  value={example}
                  onChangeText={setExample}
                  multiline
                  maxLength={500}
                  style={[styles.input, styles.multiline]}
                />
              </>
            )}

            {error ? <Text style={styles.error}>{error}</Text> : null}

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
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  pressed: { opacity: 0.75 },
  sent: { fontSize: 13, color: Colors.success, marginTop: 12 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: '#2E3450',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '600', color: Colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  quote: { backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: 12, padding: 12, marginBottom: 16, gap: 4 },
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
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    marginBottom: 12,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  error: { fontSize: 13, color: Colors.error, marginBottom: 12 },
  send: { minHeight: 48, borderRadius: 14, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  sendOff: { opacity: 0.45 },
  sendText: { fontSize: 16, fontWeight: '600', color: Colors.background },
});
