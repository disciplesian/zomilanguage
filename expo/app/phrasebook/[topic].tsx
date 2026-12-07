import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookmarkPlus, Languages, Volume2 } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { useSaveSheet } from '@/components/library/SaveToCollectionSheet';
import { NIGHT, NightBackground, SourceBadge, native, tap, useReduceMotion, type SourceKind } from '@/components/library/ui';
import { phraseTopic, type Phrase } from '@/constants/phrasebook';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { usePhraseReveal, type Reveal } from '@/hooks/usePhraseReveal';
import { speakText } from '@/lib/speak';
import { TOPIC_ICONS } from '@/components/library/topicIcons';
import { ReportIconButton, useFeedbackSheet } from '@/components/TranslationFeedback';

export default function PhraseTopicScreen() {
  const { topic: topicId } = useLocalSearchParams<{ topic: string }>();
  const topic = phraseTopic(String(topicId ?? ''));
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { reveals, reveal, busy, error } = usePhraseReveal();
  const save = useSaveSheet();
  const feedback = useFeedbackSheet();

  if (!topic) {
    return (
      <View style={[styles.root, styles.center]}>
        <Stack.Screen options={{ title: t('Phrasebook') }} />
        <Text style={styles.lead}>{t('This topic was not found.')}</Text>
      </View>
    );
  }
  const Icon = TOPIC_ICONS[topic.id];

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: t(topic.name), headerTransparent: true, headerTintColor: '#FFFFFF' }} />
      <NightBackground />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 60, paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.hero}>
          <View style={[styles.heroIcon, { backgroundColor: `${topic.color}22` }]}>
            <Icon size={30} color={topic.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t(topic.name)}</Text>
            <Text style={styles.lead}>{t(topic.blurb)}</Text>
          </View>
        </View>

        {error && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{t(error.message)}</Text>
            {error.limit && (
              <Pressable onPress={() => router.push('/(tabs)/settings' as never)} style={styles.noticeBtn} accessibilityRole="button">
                <Text style={styles.noticeBtnText}>{t('Sign in')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {topic.phrases.map((p, i) => (
          <PhraseCard
            key={p.id}
            phrase={p}
            index={i}
            revealed={reveals[p.id]}
            busy={busy === p.id}
            onReveal={() => {
              reveal(p.id, p.english).catch(() => undefined);
            }}
            onSave={(zomi, source) =>
              save.open({ front: p.english, back: zomi, from: 'english', to: 'zomi', source })
            }
            onReport={(zomi) =>
              feedback.open({ sourceText: p.english, translatedText: zomi, sourceLang: 'english', targetLang: 'zomi' }, 'report')
            }
          />
        ))}
        <Text style={styles.footnote}>
          {t('Phrases marked AI are not verified yet. Report or suggest a better wording from any translation.')}
        </Text>
      </ScrollView>
      {save.sheet}
      {feedback.sheet}
    </View>
  );
}

function PhraseCard({
  phrase,
  index,
  revealed,
  busy,
  onReveal,
  onSave,
  onReport,
}: {
  phrase: Phrase;
  index: number;
  revealed?: Reveal;
  busy: boolean;
  onReveal: () => void;
  onSave: (zomi: string, source: SourceKind) => void;
  onReport: (zomi: string) => void;
}) {
  const { t } = useUiLanguage();
  const reduce = useReduceMotion();
  const enter = useState(() => new Animated.Value(0))[0];
  const pop = useState(() => new Animated.Value(revealed ? 1 : 0))[0];
  const zomi = phrase.zomi ?? revealed?.text;
  const source: SourceKind | null = phrase.zomi ? 'verified' : revealed ? revealed.source : null;

  useEffect(() => {
    if (reduce) {
      enter.setValue(1);
      return;
    }
    Animated.timing(enter, { toValue: 1, duration: 300, delay: Math.min(index, 10) * 35, useNativeDriver: native }).start();
  }, [enter, index, reduce]);

  useEffect(() => {
    if (!zomi) return;
    if (reduce) pop.setValue(1);
    else Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 8, useNativeDriver: native }).start();
  }, [zomi, pop, reduce]);

  return (
    <Animated.View
      style={[
        styles.card,
        { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] },
      ]}
    >
      <Text style={styles.english} selectable>
        {phrase.english}
      </Text>
      {zomi ? (
        <Animated.View style={{ gap: 8, opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
          <Text style={styles.zomi} selectable>
            {zomi}
          </Text>
          <View style={styles.row}>
            {source && <SourceBadge source={source} />}
            <View style={{ flex: 1 }} />
            <Pressable
              onPress={() => {
                tap();
                speakText(zomi, 'zomi');
              }}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={t('Listen')}
              hitSlop={4}
            >
              <Volume2 size={20} color={NIGHT.cyan} />
              <Text style={styles.beta}>Beta</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                tap();
                if (source) onSave(zomi, source);
              }}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={t('Save to list')}
              hitSlop={4}
            >
              <BookmarkPlus size={20} color="#FFFFFF" />
            </Pressable>
            {source !== 'verified' && <ReportIconButton onPress={() => onReport(zomi)} />}
          </View>
        </Animated.View>
      ) : (
        <Pressable
          onPress={() => {
            tap('light');
            onReveal();
          }}
          disabled={busy}
          style={styles.reveal}
          accessibilityRole="button"
          accessibilityLabel={t('Show in Zomi')}
          testID={`reveal-${phrase.id}`}
        >
          {busy ? <ActivityIndicator size="small" color={NIGHT.cyan} /> : <Languages size={18} color={NIGHT.cyan} />}
          <Text style={styles.revealText}>{busy ? t('Translating…') : t('Show in Zomi')}</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: NIGHT.base },
  center: { alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingHorizontal: 20, gap: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  heroIcon: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '600', color: NIGHT.text },
  lead: { fontSize: 15, color: NIGHT.dim, lineHeight: 21 },
  card: { padding: 16, borderRadius: 20, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line, gap: 10 },
  english: { fontSize: 15, color: 'rgba(255,255,255,0.82)', lineHeight: 21 },
  zomi: { fontSize: 20, fontWeight: '500', color: NIGHT.text, lineHeight: 28 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: { minWidth: 44, height: 44, paddingHorizontal: 8, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.06)' },
  beta: { fontSize: 12, color: NIGHT.yellow, fontWeight: '600' },
  reveal: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: 'rgba(0,240,255,0.4)', backgroundColor: 'rgba(0,240,255,0.08)' },
  revealText: { fontSize: 16, fontWeight: '600', color: NIGHT.cyan },
  notice: { padding: 14, borderRadius: 16, backgroundColor: 'rgba(255,181,71,0.12)', borderWidth: 1, borderColor: 'rgba(255,181,71,0.4)', gap: 10 },
  noticeText: { fontSize: 15, color: NIGHT.text, lineHeight: 21 },
  noticeBtn: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: NIGHT.cyan, justifyContent: 'center' },
  noticeBtnText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
  footnote: { fontSize: 13, color: NIGHT.faint, lineHeight: 18, marginTop: 6, textAlign: 'center' },
});
