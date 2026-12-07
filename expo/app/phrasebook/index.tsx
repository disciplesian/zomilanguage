import React, { useEffect, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BadgeCheck } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { NIGHT, NightBackground, PressScale, native, useReduceMotion } from '@/components/library/ui';
import { TOPIC_ICONS } from '@/components/library/topicIcons';
import { PHRASE_TOPICS, verifiedCount } from '@/constants/phrasebook';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

/** Phrasebook: everyday topics as big picture tiles. */
export default function PhrasebookScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cols = width >= 700 ? 3 : 2;
  const reduce = useReduceMotion();
  const enter = useState(() => PHRASE_TOPICS.map(() => new Animated.Value(0)))[0];

  useEffect(() => {
    if (reduce) {
      enter.forEach((v) => v.setValue(1));
      return;
    }
    Animated.stagger(
      45,
      enter.map((v) => Animated.timing(v, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: native }))
    ).start();
  }, [enter, reduce]);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: t('Phrasebook'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />
      <NightBackground />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 32 }]}>
        <Text style={styles.lead}>{t('Ready phrases for everyday moments. Tap a topic.')}</Text>
        <View style={styles.legend}>
          <BadgeCheck size={14} color={NIGHT.mint} />
          <Text style={styles.legendText}>{t('Verified phrases show Zomi right away. Others translate when you tap Show in Zomi.')}</Text>
        </View>
        <View style={styles.grid}>
          {PHRASE_TOPICS.map((topic, i) => {
            const Icon = TOPIC_ICONS[topic.id];
            const v = verifiedCount(topic);
            return (
              <Animated.View
                key={topic.id}
                style={{
                  width: `${100 / cols}%`,
                  padding: 6,
                  opacity: enter[i],
                  transform: [{ translateY: enter[i].interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
                }}
              >
                <PressScale
                  label={t(topic.name)}
                  onPress={() => router.push(`/phrasebook/${topic.id}` as never)}
                  style={[styles.tile, { borderColor: `${topic.color}40` }]}
                  testID={`topic-${topic.id}`}
                >
                  <View style={[styles.iconWrap, { backgroundColor: `${topic.color}1F` }]}>
                    <Icon size={26} color={topic.color} />
                  </View>
                  <Text style={styles.tileName} numberOfLines={2}>
                    {t(topic.name)}
                  </Text>
                  <Text style={styles.tileBlurb} numberOfLines={2}>
                    {t(topic.blurb)}
                  </Text>
                  <View style={styles.tileFoot}>
                    <Text style={styles.tileCount}>
                      {topic.phrases.length} {t('phrases')}
                    </Text>
                    {v > 0 && (
                      <View style={styles.vPill}>
                        <BadgeCheck size={12} color={NIGHT.mint} />
                        <Text style={styles.vText}>{v}</Text>
                      </View>
                    )}
                  </View>
                </PressScale>
              </Animated.View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT.base },
  scroll: { paddingHorizontal: 14, gap: 12, maxWidth: 900, width: '100%', alignSelf: 'center' },
  lead: { fontSize: 15, color: NIGHT.dim, paddingHorizontal: 6, lineHeight: 21 },
  legend: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 6 },
  legendText: { flex: 1, fontSize: 13, color: NIGHT.dim, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { minHeight: 168, padding: 16, borderRadius: 22, backgroundColor: NIGHT.card, borderWidth: 1, gap: 6 },
  iconWrap: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  tileName: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  tileBlurb: { fontSize: 13, color: NIGHT.dim, lineHeight: 18, flex: 1 },
  tileFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  tileCount: { fontSize: 12, color: NIGHT.faint, fontWeight: '500' },
  vPill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(77,232,194,0.12)' },
  vText: { fontSize: 12, color: NIGHT.mint, fontWeight: '600' },
});
