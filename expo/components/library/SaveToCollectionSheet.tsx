import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookmarkPlus, Check, Plus, X } from 'lucide-react-native';

import { Text, TextInput } from '@/components/ScaledText';
import { NIGHT, native, tap, useReduceMotion } from '@/components/library/ui';
import { COLLECTION_COLORS, COLLECTIONS_MAX } from '@/backend/collectionsRules';
import { useCollections, type NewItem } from '@/contexts/CollectionsContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

/**
 * Bottom sheet to save a word or phrase into one of your lists, or a new one.
 * Lists sync to every device you sign in on.
 */
export default function SaveToCollectionSheet({
  item,
  visible,
  onClose,
}: {
  item: NewItem | null;
  visible: boolean;
  onClose: () => void;
}) {
  const { t } = useUiLanguage();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const { lists, addItem, createCollection, listsContaining } = useCollections();
  const slide = useState(() => new Animated.Value(0))[0];
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setCreating(false);
    setName('');
    setFlash(null);
    slide.setValue(reduce ? 1 : 0);
    if (!reduce) Animated.timing(slide, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [visible, reduce, slide]);

  const close = useCallback(() => {
    if (reduce) return onClose();
    Animated.timing(slide, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: native }).start(() => onClose());
  }, [onClose, reduce, slide]);

  const already = item ? listsContaining(item.front, item.from) : [];

  const saveTo = (id: string | null) => {
    if (!item) return;
    const r = addItem(id, item);
    if (r === 'added') {
      tap('success');
      setFlash(t('Saved'));
      setTimeout(close, 650);
    } else if (r === 'exists') {
      setFlash(t('Already in this list'));
    } else {
      setFlash(t('This list is full'));
    }
  };

  const create = () => {
    const id = createCollection(name);
    if (!id) {
      setFlash(t('You have reached the most lists'));
      return;
    }
    saveTo(id);
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={[styles.scrim, { opacity: slide }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={t('Close')} />
      </Animated.View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.wrap} pointerEvents="box-none">
        <Animated.View
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + 16 },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [420, 0] }) }] },
          ]}
        >
          <View style={styles.grab} />
          <View style={styles.head}>
            <BookmarkPlus size={20} color={NIGHT.cyan} />
            <Text style={styles.title}>{t('Save to list')}</Text>
            <Pressable onPress={close} hitSlop={10} style={styles.x} accessibilityRole="button" accessibilityLabel={t('Close')}>
              <X size={20} color={NIGHT.dim} />
            </Pressable>
          </View>
          {item && (
            <View style={styles.preview}>
              <Text style={styles.front} numberOfLines={2}>
                {item.front}
              </Text>
              <Text style={styles.back} numberOfLines={2}>
                {item.back}
              </Text>
            </View>
          )}

          <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            {lists.length === 0 && !creating && (
              <Pressable onPress={() => saveTo(null)} style={styles.row} accessibilityRole="button" testID="save-default">
                <View style={[styles.dot, { backgroundColor: COLLECTION_COLORS[0] }]} />
                <Text style={styles.rowName}>{t('My words')}</Text>
                <Text style={styles.rowCount}>{t('New')}</Text>
              </Pressable>
            )}
            {lists.map((c) => {
              const has = already.includes(c.id);
              return (
                <Pressable
                  key={c.id}
                  onPress={() => saveTo(c.id)}
                  style={[styles.row, has && { borderColor: `${NIGHT.mint}55` }]}
                  accessibilityRole="button"
                  accessibilityLabel={c.name}
                  accessibilityState={{ selected: has }}
                >
                  <View style={[styles.dot, { backgroundColor: c.color }]} />
                  <Text style={styles.rowName} numberOfLines={1}>
                    {c.name === 'My words' ? t('My words') : c.name}
                  </Text>
                  {has ? <Check size={18} color={NIGHT.mint} /> : <Text style={styles.rowCount}>{c.list.length}</Text>}
                </Pressable>
              );
            })}
          </ScrollView>

          {creating ? (
            <View style={styles.createRow}>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t('List name')}
                placeholderTextColor={NIGHT.faint}
                style={styles.input}
                autoFocus
                maxLength={40}
                returnKeyType="done"
                onSubmitEditing={create}
                testID="save-new-name"
              />
              <Pressable onPress={create} style={styles.primary} accessibilityRole="button" testID="save-new-create">
                <Text style={styles.primaryText}>{t('Create')}</Text>
              </Pressable>
            </View>
          ) : (
            lists.length < COLLECTIONS_MAX && (
              <Pressable onPress={() => setCreating(true)} style={styles.newBtn} accessibilityRole="button" testID="save-new-list">
                <Plus size={18} color={NIGHT.cyan} />
                <Text style={styles.newText}>{t('New list')}</Text>
              </Pressable>
            )
          )}
          {flash && (
            <Text style={styles.flash} accessibilityLiveRegion="polite">
              {flash}
            </Text>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** `const save = useSaveSheet()` then `save.open(item)` and render `{save.sheet}` once. */
export function useSaveSheet() {
  const [item, setItem] = useState<NewItem | null>(null);
  const [visible, setVisible] = useState(false);
  const open = useCallback((next: NewItem) => {
    setItem(next);
    setVisible(true);
  }, []);
  const sheet = <SaveToCollectionSheet item={item} visible={visible} onClose={() => setVisible(false)} />;
  return { open, sheet };
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(4,6,18,0.6)' },
  wrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#161B3A',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 14,
    borderWidth: 1,
    borderColor: NIGHT.line,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  grab: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.2)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1, fontSize: 17, fontWeight: '600', color: NIGHT.text },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  preview: { padding: 14, borderRadius: 16, backgroundColor: 'rgba(0,240,255,0.07)', borderWidth: 1, borderColor: 'rgba(0,240,255,0.25)', gap: 4 },
  front: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  back: { fontSize: 15, color: NIGHT.dim },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: NIGHT.card,
    borderWidth: 1,
    borderColor: NIGHT.line,
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  rowName: { flex: 1, fontSize: 15, fontWeight: '500', color: NIGHT.text },
  rowCount: { fontSize: 13, color: NIGHT.dim, fontVariant: ['tabular-nums'] },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(0,240,255,0.4)', borderStyle: 'dashed' },
  newText: { fontSize: 16, fontWeight: '600', color: NIGHT.cyan },
  createRow: { flexDirection: 'row', gap: 10 },
  input: { flex: 1, minHeight: 48, borderRadius: 16, paddingHorizontal: 14, fontSize: 15, color: NIGHT.text, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line },
  primary: { minHeight: 48, paddingHorizontal: 18, borderRadius: 24, backgroundColor: NIGHT.cyan, justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
  flash: { textAlign: 'center', fontSize: 13, fontWeight: '500', color: NIGHT.mint },
});
