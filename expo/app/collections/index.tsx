import React, { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookMarked, Cloud, CloudOff, Plus } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import ListEditor, { listName } from '@/components/library/ListEditor';
import { NIGHT, NightBackground, PressScale, native, useReduceMotion } from '@/components/library/ui';
import { COLLECTIONS_MAX } from '@/backend/collectionsRules';
import { useCollections } from '@/contexts/CollectionsContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

/** Your own word lists, synced to every device you sign in on. */
export default function CollectionsScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cols = width >= 700 ? 3 : 2;
  const { lists, synced, totalItems, createCollection } = useCollections();
  const [editorOpen, setEditorOpen] = useState(false);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: t('Collections'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />
      <NightBackground />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 40 }]}>
        <View style={styles.syncRow}>
          {synced ? <Cloud size={16} color={NIGHT.mint} /> : <CloudOff size={16} color={NIGHT.amber} />}
          <Text style={styles.syncText}>
            {synced ? t('Synced to all your devices') : t('Saved on this phone. Sign in to sync your lists.')}
          </Text>
        </View>
        <Text style={styles.summary}>
          {lists.length} {t('lists')} · {totalItems} {t('words')}
        </Text>

        {lists.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <BookMarked size={34} color={NIGHT.cyan} />
            </View>
            <Text style={styles.emptyTitle}>{t('No lists yet')}</Text>
            <Text style={styles.emptyText}>
              {t('Tap the bookmark on any word, phrase or translation to save it here.')}
            </Text>
          </View>
        ) : (
          <View style={styles.grid}>
            {lists.map((c, i) => (
              <ListTile
                key={c.id}
                index={i}
                width={`${100 / cols}%`}
                name={listName(c.name, t)}
                color={c.color}
                count={c.list.length}
                preview={c.list.slice(0, 3).map((it) => it.front)}
                onPress={() => router.push(`/collections/${c.id}` as never)}
              />
            ))}
          </View>
        )}

        {lists.length < COLLECTIONS_MAX && (
          <PressScale label={t('New list')} onPress={() => setEditorOpen(true)} style={styles.newBtn} testID="collections-new">
            <Plus size={20} color={NIGHT.base} />
            <Text style={styles.newText}>{t('New list')}</Text>
          </PressScale>
        )}
      </ScrollView>

      <ListEditor
        visible={editorOpen}
        title={t('New list')}
        confirm={t('Create')}
        onClose={() => setEditorOpen(false)}
        onSubmit={(name, color) => {
          const id = createCollection(name, color);
          setEditorOpen(false);
          if (id) router.push(`/collections/${id}` as never);
        }}
      />
    </View>
  );
}

function ListTile({
  index,
  width,
  name,
  color,
  count,
  preview,
  onPress,
}: {
  index: number;
  width: `${number}%`;
  name: string;
  color: string;
  count: number;
  preview: string[];
  onPress: () => void;
}) {
  const { t } = useUiLanguage();
  const reduce = useReduceMotion();
  const enter = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (reduce) return enter.setValue(1);
    Animated.timing(enter, { toValue: 1, duration: 320, delay: Math.min(index, 8) * 50, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [enter, index, reduce]);

  return (
    <Animated.View style={{ width, padding: 6, opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }}>
      <PressScale label={`${name}, ${count} ${t('words')}`} onPress={onPress} style={[styles.tile, { borderColor: `${color}55` }]}>
        <View style={[styles.tileGlow, { backgroundColor: `${color}22` }]} />
        <View style={[styles.stack, { backgroundColor: color }]}>
          <Text style={styles.stackCount}>{count}</Text>
        </View>
        <Text style={styles.tileName} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.tilePreview} numberOfLines={2}>
          {preview.length ? preview.join(' · ') : t('Empty list')}
        </Text>
      </PressScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT.base },
  scroll: { paddingHorizontal: 14, gap: 12, maxWidth: 900, width: '100%', alignSelf: 'center' },
  syncRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  syncText: { flex: 1, fontSize: 13, color: NIGHT.dim },
  summary: { fontSize: 13, color: NIGHT.faint, paddingHorizontal: 6, fontWeight: '500' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { minHeight: 170, padding: 16, borderRadius: 24, backgroundColor: NIGHT.card, borderWidth: 1, overflow: 'hidden', gap: 6 },
  tileGlow: { position: 'absolute', top: -40, right: -40, width: 120, height: 120, borderRadius: 60 },
  stack: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  stackCount: { fontSize: 17, fontWeight: '600', color: NIGHT.base, fontVariant: ['tabular-nums'] },
  tileName: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  tilePreview: { fontSize: 13, color: NIGHT.dim, lineHeight: 18 },
  empty: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, gap: 10 },
  emptyIcon: { width: 76, height: 76, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,240,255,0.1)' },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  emptyText: { fontSize: 15, color: NIGHT.dim, textAlign: 'center', lineHeight: 21 },
  newBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: 25, backgroundColor: NIGHT.cyan, marginHorizontal: 6, marginTop: 6 },
  newText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
});
