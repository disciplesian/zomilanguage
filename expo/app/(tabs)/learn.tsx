import React, { useCallback, useMemo, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import {
  BadgeCheck,
  BookMarked,
  CircleHelp,
  Flame,
  Layers,
  ListChecks,
  Volume2,
} from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import Colors from '@/constants/colors';
import { useGlossary } from '@/contexts/GlossaryContext';
import { useLearn } from '@/contexts/LearnContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { LEARN_TOPICS, learnPool, wordOfTheDay, wordsForTopic } from '@/lib/learnWords';

const BG = ['#0B0F24', '#141A3C', '#1E1A48'] as const;
const MINT = '#4DE8C2';
const WEEK_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => undefined);
}

function PressScale({
  children,
  onPress,
  style,
  label,
}: {
  children: React.ReactNode;
  onPress: () => void;
  style?: object;
  label: string;
}) {
  const scale = useState(() => new Animated.Value(1))[0];
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Sinna: word of the day, streak, flashcards, quiz and topics. */
export default function LearnScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { terms } = useGlossary();
  const learn = useLearn();

  const word = useMemo(() => wordOfTheDay(learn.today), [learn.today]);
  const poolSize = learnPool().length;
  const goalPct = Math.min(1, learn.todayXp / learn.dailyGoal);

  const speak = useCallback(() => {
    if (!word) return;
    tap();
    Speech.stop();
    Speech.speak(word.english, { language: 'en-US', rate: 0.9 });
  }, [word]);

  const open = useCallback(
    (path: '/learn/cards' | '/learn/quiz', deck: string) => {
      router.push({ pathname: path, params: { deck } });
    },
    [router]
  );

  return (
    <View style={styles.container}>
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      <View style={styles.glow} pointerEvents="none" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {t('Learn')}
          </Text>
          <Text style={styles.subtitle}>{t('Words from the verified dictionary, a few minutes a day.')}</Text>
        </View>

        {word ? (
          <View style={styles.wotd}>
            <View style={styles.wotdTop}>
              <Text style={styles.wotdLabel}>{t('Word of the day')}</Text>
              <Pressable
                onPress={speak}
                hitSlop={10}
                style={styles.speakBtn}
                accessibilityRole="button"
                accessibilityLabel={t('Hear the English word')}
              >
                <Volume2 size={22} color={Colors.primary} />
              </Pressable>
            </View>
            <Text style={styles.wotdZomi} selectable>
              {word.zomi}
            </Text>
            <Text style={styles.wotdEnglish} selectable>
              {word.english}
              {word.pos ? <Text style={styles.wotdPos}>{`  ·  ${word.pos}`}</Text> : null}
            </Text>
            <View style={styles.divider} />
            <View style={styles.wotdFoot}>
              <View style={styles.verified}>
                <BadgeCheck size={14} color={MINT} />
                <Text style={styles.verifiedText}>{t('Verified')}</Text>
              </View>
              <Pressable
                onPress={() => {
                  tap();
                  open('/learn/cards', word.topic);
                }}
                style={styles.wotdAction}
                accessibilityRole="button"
              >
                <Text style={styles.wotdActionText}>{t('Practise this topic')}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.streak}>
          <View style={styles.streakLeft}>
            <View style={[styles.flameWrap, learn.streak > 0 && styles.flameOn]}>
              <Flame size={22} color={learn.streak > 0 ? '#FF7A45' : Colors.textMuted} fill={learn.streak > 0 ? '#FF7A45' : 'transparent'} />
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text style={styles.streakText}>
                {learn.streak > 0
                  ? `${learn.streak} ${learn.streak === 1 ? t('day streak') : t('days streak')}`
                  : t('Start your streak today')}
              </Text>
              <Text style={styles.streakSub}>
                {learn.progress.best > 0 ? `${t('Best')}: ${learn.progress.best}` : t('Practise once a day')}
              </Text>
            </View>
          </View>
          <View style={styles.week}>
            {learn.week.map((d) => (
              <View key={d.day} style={styles.weekCol}>
                <Text style={styles.weekLetter}>{WEEK_LETTERS[new Date(`${d.day}T12:00:00Z`).getUTCDay()]}</Text>
                <View style={[styles.dot, d.done && styles.dotDone, d.day === learn.today && !d.done && styles.dotToday]} />
              </View>
            ))}
          </View>
        </View>

        <View style={styles.goal}>
          <View style={styles.goalRow}>
            <Text style={styles.goalLabel}>{t("Today's goal")}</Text>
            <Text style={styles.goalValue}>
              {Math.min(learn.todayXp, learn.dailyGoal)} / {learn.dailyGoal} {t('points')}
            </Text>
          </View>
          <View style={styles.goalTrack}>
            <View style={[styles.goalFill, { width: `${Math.round(goalPct * 100)}%` }]} />
          </View>
        </View>

        <View style={styles.grid}>
          <PressScale style={styles.tile} onPress={() => open('/learn/cards', 'review')} label={t('Flashcards')}>
            <View style={[styles.tileIcon, { backgroundColor: '#00C6DA' }]}>
              <Layers size={24} color="#0B0F24" />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileTitle}>{t('Flashcards')}</Text>
              <Text style={styles.tileSub}>
                {learn.dueCount > 0 ? `${learn.dueCount} ${t('due')}` : t('All caught up')}
              </Text>
            </View>
          </PressScale>
          <PressScale style={styles.tile} onPress={() => open('/learn/quiz', 'all')} label={t('Quiz')}>
            <View style={[styles.tileIcon, { backgroundColor: Colors.accent }]}>
              <CircleHelp size={24} color="#0B0F24" />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileTitle}>{t('Quiz')}</Text>
              <Text style={styles.tileSub}>
                {learn.progress.quizBest > 0 ? `${t('Best')} ${learn.progress.quizBest}%` : `10 ${t('questions')}`}
              </Text>
            </View>
          </PressScale>
          <PressScale
            style={styles.tile}
            onPress={() => (terms.length > 0 ? open('/learn/cards', 'saved') : router.push('/(tabs)/dictionary'))}
            label={t('My words')}
          >
            <View style={[styles.tileIcon, { backgroundColor: '#FF4D7A' }]}>
              <BookMarked size={24} color="#0B0F24" />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileTitle}>{t('My words')}</Text>
              <Text style={styles.tileSub}>{terms.length > 0 ? `${terms.length} ${t('saved')}` : t('Save words to practise')}</Text>
            </View>
          </PressScale>
          <View style={[styles.tile, styles.tileStatic]}>
            <View style={[styles.tileIcon, { backgroundColor: MINT }]}>
              <ListChecks size={24} color="#0B0F24" />
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileTitle}>{t('Learned')}</Text>
              <Text style={styles.tileSub}>
                {learn.learnedCount} / {poolSize} {t('words')}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.section}>{t('Topics')}</Text>
        <View style={styles.topics}>
          {LEARN_TOPICS.map((topic) => {
            const words = wordsForTopic(topic.id);
            if (words.length === 0) return null;
            const learned = words.filter((w) => (learn.progress.cards[w.id]?.box ?? 0) >= 2).length;
            return (
              <PressScale
                key={topic.id}
                style={styles.topic}
                onPress={() => open('/learn/cards', topic.id)}
                label={`${t(topic.label)}, ${learned} / ${words.length}`}
              >
                <View style={[styles.topicDot, { backgroundColor: topic.color }]} />
                <Text style={styles.topicLabel}>{t(topic.label)}</Text>
                <Text style={styles.topicCount}>
                  {learned}/{words.length}
                </Text>
              </PressScale>
            );
          })}
        </View>

        <Text style={styles.footnote}>
          {learn.synced ? t('Your progress is saved to your account.') : t('Sign in to keep your progress on all your devices.')}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F24' },
  glow: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(0,240,255,0.08)',
  },
  content: { paddingHorizontal: 20, paddingBottom: 40, width: '100%', maxWidth: 720, alignSelf: 'center' },
  header: { marginBottom: 16 },
  title: { fontSize: 22, fontWeight: '600', color: Colors.text },
  subtitle: { fontSize: 15, color: Colors.textSecondary, marginTop: 4, lineHeight: 21 },
  wotd: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(0,240,255,0.7)',
    backgroundColor: 'rgba(18,26,64,0.85)',
    padding: 20,
    shadowColor: '#00F0FF',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  wotdTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wotdLabel: { fontSize: 17, fontWeight: '600', color: Colors.text },
  speakBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,240,255,0.1)',
  },
  wotdZomi: { fontSize: 34, fontWeight: '600', color: Colors.primary, marginTop: 6, letterSpacing: -0.5 },
  wotdEnglish: { fontSize: 18, color: '#B9C4F0', marginTop: 4 },
  wotdPos: { fontSize: 13, color: Colors.textMuted },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)', marginVertical: 14 },
  wotdFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  verified: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(77,232,194,0.12)',
  },
  verifiedText: { fontSize: 12, fontWeight: '500', color: MINT },
  wotdAction: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  wotdActionText: { fontSize: 15, fontWeight: '600', color: Colors.primary },
  streak: {
    marginTop: 14,
    borderRadius: 18,
    padding: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  streakLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  flameWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  flameOn: { backgroundColor: 'rgba(255,122,69,0.16)' },
  streakText: { fontSize: 17, fontWeight: '600', color: Colors.text },
  streakSub: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  week: { flexDirection: 'row', gap: 6 },
  weekCol: { alignItems: 'center', gap: 4 },
  weekLetter: { fontSize: 12, fontWeight: '500', color: Colors.textSecondary },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.25)' },
  dotDone: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  dotToday: { borderColor: Colors.accent },
  goal: { marginTop: 14 },
  goalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  goalLabel: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  goalValue: { fontSize: 13, fontWeight: '500', color: Colors.text },
  goalTrack: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  goalFill: { height: 8, borderRadius: 4, backgroundColor: MINT },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 18 },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 76,
    borderRadius: 18,
    padding: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tileStatic: { backgroundColor: 'rgba(255,255,255,0.035)' },
  tileIcon: { width: 46, height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tileText: { flexShrink: 1 },
  tileTitle: { fontSize: 16, fontWeight: '600', color: Colors.text },
  tileSub: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  section: { fontSize: 17, fontWeight: '600', color: Colors.text, marginTop: 26, marginBottom: 12 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  topic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  topicDot: { width: 8, height: 8, borderRadius: 4 },
  topicLabel: { fontSize: 15, fontWeight: '500', color: Colors.text },
  topicCount: { fontSize: 12, color: Colors.textMuted },
  footnote: { fontSize: 13, color: Colors.textMuted, textAlign: 'center', marginTop: 28 },
});
