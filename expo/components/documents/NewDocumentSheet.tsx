import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { ArrowRightLeft, Scissors, X } from 'lucide-react-native';
import { Text, TextInput } from '@/components/ScaledText';
import Colors from '@/constants/colors';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import {
  countDocumentWords,
  createDocument,
  DocumentError,
  normalizeDocumentText,
  type DocLanguage,
  type DocumentAllowance,
  type DocumentPart,
} from '@/lib/documents';

export interface DocumentDraft {
  text: string;
  title: string;
}

const ENGLISH_HINTS = new Set(['the', 'and', 'is', 'are', 'to', 'of', 'you', 'a', 'in', 'for', 'that', 'with', 'this', 'we', 'your']);

/** Zomi to English is the main direction; English text starts the other way. */
function guessSource(text: string): DocLanguage {
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length === 0) return 'zomi';
  const sample = words.slice(0, 400);
  const hits = sample.filter((w) => ENGLISH_HINTS.has(w)).length;
  return hits / sample.length > 0.08 ? 'english' : 'zomi';
}

interface Props {
  draft: DocumentDraft | null;
  allowance: DocumentAllowance | null;
  getToken: () => Promise<string | null>;
  onClose: () => void;
  onCreated: (doc: { id: string; sectionCount: number; allowance: DocumentAllowance }) => void;
}

/**
 * The preview before anything is sent: rename, pick the direction, check the
 * text and the word count. A document over the limit is offered as parts.
 */
export default function NewDocumentSheet({ draft, allowance, getToken, onClose, onCreated }: Props) {
  const { t } = useUiLanguage();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [source, setSource] = useState<DocLanguage>('zomi');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parts, setParts] = useState<DocumentPart[] | null>(null);

  useEffect(() => {
    if (!draft) return;
    setTitle(draft.title);
    setText(draft.text);
    setSource(guessSource(draft.text));
    setError(null);
    setParts(null);
  }, [draft]);

  const target: DocLanguage = source === 'zomi' ? 'english' : 'zomi';
  const words = useMemo(() => countDocumentWords(text), [text]);
  const maxWords = allowance?.maxWords ?? 7000;
  const over = words > maxWords;
  const noneLeft = allowance ? allowance.remaining <= 0 : false;
  const label = (l: DocLanguage) => (l === 'zomi' ? 'Zomi' : 'English');

  const create = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new DocumentError('unauthorized', t('Sign in to translate documents.'), 401, {});
      const res = await createDocument(token, { title: title.trim(), text, sourceLanguage: source, targetLanguage: target });
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onCreated({ id: res.id, sectionCount: res.sectionCount, allowance: res.allowance });
    } catch (err) {
      if (err instanceof DocumentError && err.code === 'too_long' && Array.isArray(err.body.parts)) {
        setParts(err.body.parts as DocumentPart[]);
      } else {
        setError(err instanceof Error ? t(err.message) : t('Something went wrong. Try again.'));
      }
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } finally {
      setBusy(false);
    }
  };

  const usePart = (part: DocumentPart) => {
    const clean = normalizeDocumentText(text);
    setText(clean.slice(part.start, part.end));
    setTitle((prev) => `${prev.replace(/\s*\(\d+\/\d+\)$/, '')} (${part.index + 1}/${parts?.length ?? 1})`);
    setParts(null);
    if (Platform.OS !== 'web') Haptics.selectionAsync();
  };

  return (
    <Modal visible={!!draft} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <LinearGradient colors={['#0B0F24', '#1A1F4A', '#24204F']} style={StyleSheet.absoluteFillObject} />
        <View style={styles.topBar}>
          <Text style={styles.sheetTitle}>{t('Check before translating')}</Text>
          <Pressable onPress={onClose} hitSlop={12} style={styles.close} accessibilityLabel={t('Close')}>
            <X size={20} color={Colors.text} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>{t('Title')}</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t('Document name')}
            placeholderTextColor="rgba(255,255,255,0.35)"
            style={styles.titleInput}
            maxLength={160}
            testID="doc-title"
          />

          <Text style={styles.label}>{t('Direction')}</Text>
          <View style={styles.directionRow}>
            <View style={styles.langPill}>
              <Text style={styles.langText}>{label(source)}</Text>
            </View>
            <Pressable
              onPress={() => {
                setSource(target);
                if (Platform.OS !== 'web') Haptics.selectionAsync();
              }}
              style={({ pressed }) => [styles.swap, pressed && { transform: [{ scale: 0.92 }] }]}
              accessibilityLabel={t('Swap languages')}
              testID="doc-swap"
            >
              <ArrowRightLeft size={18} color="#0B0F24" />
            </Pressable>
            <View style={styles.langPill}>
              <Text style={styles.langText}>{label(target)}</Text>
            </View>
          </View>

          <View style={styles.countRow}>
            <Text style={styles.label}>{t('Text')}</Text>
            <Text style={[styles.count, over && { color: Colors.error }]}>
              {words.toLocaleString()} / {maxWords.toLocaleString()} {t('words')}
            </Text>
          </View>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            textAlignVertical="top"
            style={styles.textInput}
            placeholder={t('Paste or type the text here')}
            placeholderTextColor="rgba(255,255,255,0.35)"
            testID="doc-text"
          />

          {parts ? (
            <View style={styles.partsBox}>
              <View style={styles.partsHead}>
                <Scissors size={16} color={Colors.accent} />
                <Text style={styles.partsTitle}>{t('Too long for one document. Pick a part:')}</Text>
              </View>
              {parts.map((p) => (
                <Pressable key={p.index} onPress={() => usePart(p)} style={({ pressed }) => [styles.partRow, pressed && styles.pressed]}>
                  <Text style={styles.partName}>
                    {t('Part')} {p.index + 1} · {p.words.toLocaleString()} {t('words')}
                  </Text>
                  <Text style={styles.partPreview} numberOfLines={1}>
                    {p.preview}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : over ? (
            <Text style={styles.hint}>{t('This is longer than one document. Tap Translate to split it into parts.')}</Text>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Text style={styles.hint}>
            {noneLeft
              ? t('You have used this week\'s documents.')
              : t('This uses one of your documents for this week.')}
          </Text>
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={create}
            disabled={busy || !text.trim() || noneLeft}
            style={({ pressed }) => [styles.primary, (busy || !text.trim() || noneLeft) && { opacity: 0.45 }, pressed && styles.pressed]}
            testID="doc-create"
          >
            {busy ? <ActivityIndicator color="#0B0F24" /> : <Text style={styles.primaryText}>{t('Translate document')}</Text>}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0F24' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
  sheetTitle: { fontSize: 22, fontWeight: '600', color: Colors.text },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: 20, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary, marginBottom: 8, marginTop: 16, letterSpacing: 0.3 },
  titleInput: {
    fontSize: 17, color: Colors.text, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 14, paddingVertical: 12,
  },
  directionRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  langPill: {
    flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(0,240,255,0.4)',
    backgroundColor: 'rgba(0,240,255,0.1)', alignItems: 'center', justifyContent: 'center',
  },
  langText: { fontSize: 16, fontWeight: '600', color: Colors.text },
  swap: { width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  countRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  count: { fontSize: 13, fontWeight: '500', color: Colors.primary, marginBottom: 8 },
  textInput: {
    minHeight: 240, maxHeight: 420, fontSize: 15, lineHeight: 21, color: Colors.text,
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', padding: 14,
  },
  partsBox: { marginTop: 14, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(255,242,0,0.35)', backgroundColor: 'rgba(255,242,0,0.06)', padding: 12, gap: 8 },
  partsHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partsTitle: { fontSize: 15, fontWeight: '500', color: Colors.text, flex: 1 },
  partRow: { borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)', padding: 12 },
  partName: { fontSize: 15, fontWeight: '600', color: Colors.text },
  partPreview: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  hint: { fontSize: 13, color: Colors.textSecondary, marginTop: 12, lineHeight: 18 },
  error: { fontSize: 15, color: Colors.error, marginTop: 12 },
  footer: { padding: 20, paddingBottom: Platform.OS === 'ios' ? 34 : 20, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)' },
  primary: { minHeight: 52, borderRadius: 26, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
