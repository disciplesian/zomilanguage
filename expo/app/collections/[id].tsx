import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layers, Pencil, RotateCcw, Share, Trash2, Volume2, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import ListEditor, { listName } from '@/components/library/ListEditor';
import { useExportSheet } from '@/components/library/ExportSheet';
import { NIGHT, NightBackground, PressScale, SourceBadge, native, tap, useReduceMotion } from '@/components/library/ui';
import type { CollectionItem } from '@/backend/collectionsRules';
import { useCollections } from '@/contexts/CollectionsContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { speakText } from '@/lib/speak';

function confirmAsk(title: string, message: string, yes: string, no: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: no, style: 'cancel' },
    { text: yes, style: 'destructive', onPress: onYes },
  ]);
}

export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { lists, hydrated, renameCollection, deleteCollection, removeItem } = useCollections();
  const list = lists.find((c) => c.id === id);
  const [editing, setEditing] = useState(false);
  const [practising, setPractising] = useState(false);
  const exporter = useExportSheet();

  if (!list) {
    return (
      <View style={[styles.root, styles.center]}>
        <Stack.Screen options={{ title: t('Collections'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />
        <NightBackground />
        <Text style={styles.lead}>{hydrated ? t('This list was deleted.') : t('Loading…')}</Text>
      </View>
    );
  }
  const name = listName(list.name, t);

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: name,
          headerTransparent: true,
          headerTintColor: '#FFFFFF',
          headerRight: () => (
            <View style={styles.headerBtns}>
              <Pressable
                onPress={() =>
                  exporter.open({
                    title: name,
                    kind: 'collection',
                    formats: ['pdf', 'csv', 'cards', 'print'],
                    rows: () =>
                      list.list.map((i) => ({ front: i.front, back: i.back, from: i.from, to: i.to, source: i.source, at: i.addedAt })),
                  })
                }
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel={t('Export')}
                testID="list-export"
              >
                <Share size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={() => setEditing(true)} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={t('Rename')} testID="list-rename">
                <Pencil size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable
                onPress={() =>
                  confirmAsk(t('Delete list'), t('This removes the list and its words from all your devices.'), t('Delete'), t('Cancel'), () => {
                    deleteCollection(list.id);
                    router.back();
                  })
                }
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel={t('Delete list')}
                testID="list-delete"
              >
                <Trash2 size={20} color={NIGHT.pink} />
              </Pressable>
            </View>
          ),
        }}
      />
      <NightBackground />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 40 }]}>
        <View style={[styles.hero, { borderColor: `${list.color}55` }]}>
          <View style={[styles.heroGlow, { backgroundColor: `${list.color}26` }]} />
          <Text style={styles.title}>{name}</Text>
          <Text style={styles.lead}>
            {list.list.length} {t('words')}
          </Text>
          <PressScale
            label={t('Practise')}
            onPress={() => setPractising(true)}
            disabled={list.list.length === 0}
            style={[styles.practise, { backgroundColor: list.color }]}
            testID="list-practise"
          >
            <Layers size={20} color={NIGHT.base} />
            <Text style={styles.practiseText}>{t('Practise')}</Text>
          </PressScale>
        </View>

        {list.list.length === 0 && (
          <Text style={styles.emptyText}>{t('Tap the bookmark on any word, phrase or translation to save it here.')}</Text>
        )}

        {list.list.map((item) => (
          <WordRow
            key={item.id}
            item={item}
            onRemove={() => {
              tap('light');
              removeItem(list.id, item.id);
            }}
          />
        ))}
      </ScrollView>

      <ListEditor
        visible={editing}
        title={t('Rename')}
        confirm={t('Save')}
        initialName={name}
        initialColor={list.color}
        onClose={() => setEditing(false)}
        onSubmit={(n, c) => {
          renameCollection(list.id, n, c);
          setEditing(false);
        }}
      />
      <PracticeCards visible={practising} items={list.list} color={list.color} onClose={() => setPractising(false)} />
      {exporter.sheet}
    </View>
  );
}

function WordRow({ item, onRemove }: { item: CollectionItem; onRemove: () => void }) {
  const { t } = useUiLanguage();
  const zomi = item.to === 'zomi' ? item.back : item.from === 'zomi' ? item.front : null;
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={styles.front} selectable>
          {item.front}
        </Text>
        <Text style={styles.back} selectable>
          {item.back}
        </Text>
        <SourceBadge source={item.source} />
      </View>
      <View style={styles.rowBtns}>
        <Pressable
          onPress={() => {
            tap();
            speakText(zomi ?? item.back, zomi ? 'zomi' : 'english');
          }}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={t('Listen')}
        >
          <Volume2 size={19} color={NIGHT.cyan} />
        </Pressable>
        <Pressable onPress={onRemove} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={t('Remove')}>
          <X size={19} color={NIGHT.dim} />
        </Pressable>
      </View>
    </View>
  );
}

/** Flip cards through the list, shuffled: front, tap to see the meaning. */
function PracticeCards({ visible, items, color, onClose }: { visible: boolean; items: CollectionItem[]; color: string; onClose: () => void }) {
  const { t } = useUiLanguage();
  const insets = useSafeAreaInsets();
  const reduce = useReduceMotion();
  const [round, setRound] = useState(0);
  const deck = useMemo(() => {
    void round;
    return [...items].sort(() => Math.random() - 0.5);
  }, [items, round]);
  const [index, setIndex] = useState(0);
  const [known, setKnown] = useState(0);
  const flip = useState(() => new Animated.Value(0))[0];
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setIndex(0);
    setKnown(0);
    setFlipped(false);
    flip.setValue(0);
  }, [visible, round, flip]);

  const card = deck[index];
  const done = index >= deck.length;

  const turn = () => {
    tap('light');
    const to = flipped ? 0 : 1;
    setFlipped(!flipped);
    if (reduce) flip.setValue(to);
    else Animated.timing(flip, { toValue: to, duration: 360, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start();
  };

  const next = (gotIt: boolean) => {
    tap(gotIt ? 'success' : 'select');
    if (gotIt) setKnown((k) => k + 1);
    setFlipped(false);
    flip.setValue(0);
    setIndex((i) => i + 1);
  };

  const frontRot = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRot = flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
        <NightBackground />
        <View style={styles.pHead}>
          <Text style={styles.pCount}>
            {Math.min(index + 1, deck.length)} / {deck.length}
          </Text>
          <Pressable onPress={onClose} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={t('Close')}>
            <X size={24} color="#FFFFFF" />
          </Pressable>
        </View>
        <View style={styles.progress}>
          <View style={[styles.progressFill, { width: `${deck.length ? (index / deck.length) * 100 : 0}%`, backgroundColor: color }]} />
        </View>

        {done ? (
          <View style={styles.doneWrap}>
            <Text style={styles.doneBig}>
              {known} / {deck.length}
            </Text>
            <Text style={styles.lead}>{t('Words you knew')}</Text>
            <PressScale label={t('Practise again')} onPress={() => setRound((r) => r + 1)} style={[styles.practise, { backgroundColor: color }]}>
              <RotateCcw size={20} color={NIGHT.base} />
              <Text style={styles.practiseText}>{t('Practise again')}</Text>
            </PressScale>
          </View>
        ) : card ? (
          <>
            <Pressable onPress={turn} style={styles.cardArea} accessibilityRole="button" accessibilityLabel={flipped ? card.back : card.front} accessibilityHint={t('Tap to turn the card')}>
              <Animated.View style={[styles.flash, { borderColor: `${color}66`, transform: [{ perspective: 1000 }, { rotateY: frontRot }] }]}>
                <Text style={styles.flashText}>{card.front}</Text>
                <Text style={styles.hint}>{t('Tap to turn the card')}</Text>
              </Animated.View>
              <Animated.View style={[styles.flash, styles.flashBack, { borderColor: color, transform: [{ perspective: 1000 }, { rotateY: backRot }] }]}>
                <Text style={styles.flashText}>{card.back}</Text>
                <SourceBadge source={card.source} />
              </Animated.View>
            </Pressable>
            <View style={styles.pBtns}>
              <View style={{ flex: 1 }}>
                <PressScale label={t('Still learning')} onPress={() => next(false)} style={[styles.pBtn, styles.pBtnGhost]}>
                  <Text style={styles.pBtnGhostText}>{t('Still learning')}</Text>
                </PressScale>
              </View>
              <View style={{ flex: 1 }}>
                <PressScale label={t('I knew it')} onPress={() => next(true)} style={[styles.pBtn, { backgroundColor: color }]}>
                  <Text style={styles.practiseText}>{t('I knew it')}</Text>
                </PressScale>
              </View>
            </View>
          </>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT.base },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, gap: 10, maxWidth: 680, width: '100%', alignSelf: 'center' },
  headerBtns: { flexDirection: 'row' },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hero: { padding: 20, borderRadius: 26, backgroundColor: NIGHT.card, borderWidth: 1, gap: 6, overflow: 'hidden', marginBottom: 8 },
  heroGlow: { position: 'absolute', top: -60, right: -50, width: 180, height: 180, borderRadius: 90 },
  title: { fontSize: 22, fontWeight: '600', color: NIGHT.text },
  lead: { fontSize: 15, color: NIGHT.dim, lineHeight: 21 },
  practise: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 22, borderRadius: 24, alignSelf: 'flex-start', marginTop: 10 },
  practiseText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
  emptyText: { fontSize: 15, color: NIGHT.dim, textAlign: 'center', lineHeight: 21, paddingVertical: 24 },
  row: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 18, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line },
  front: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  back: { fontSize: 15, color: NIGHT.dim, lineHeight: 21, marginBottom: 2 },
  rowBtns: { gap: 6 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  pHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  pCount: { fontSize: 15, fontWeight: '600', color: NIGHT.dim, fontVariant: ['tabular-nums'] },
  progress: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.08)', marginHorizontal: 20, marginTop: 8, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  cardArea: { flex: 1, margin: 20, maxWidth: 560, width: '90%', alignSelf: 'center' },
  flash: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 30,
    borderWidth: 1.5,
    backgroundColor: '#161B3A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 16,
    backfaceVisibility: 'hidden',
  },
  flashBack: { backgroundColor: '#1B2147' },
  flashText: { fontSize: 22, fontWeight: '600', color: NIGHT.text, textAlign: 'center', lineHeight: 30 },
  hint: { fontSize: 13, color: NIGHT.faint },
  pBtns: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, maxWidth: 560, width: '100%', alignSelf: 'center' },
  pBtn: { minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  pBtnGhost: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  pBtnGhostText: { fontSize: 16, fontWeight: '600', color: NIGHT.text },
  doneWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  doneBig: { fontSize: 22, fontWeight: '600', color: NIGHT.text, fontVariant: ['tabular-nums'] },
});
