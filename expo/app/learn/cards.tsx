import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { BadgeCheck, Check, RotateCcw, Volume2, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import Colors from '@/constants/colors';
import { useGlossary } from '@/contexts/GlossaryContext';
import { NEW_CARDS_PER_DAY, useLearn } from '@/contexts/LearnContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import {
  LEARN_TOPICS,
  buildCardSession,
  glossaryWords,
  learnPool,
  wordsForTopic,
  type LearnTopicId,
  type LearnWord,
} from '@/lib/learnWords';

const BG = ['#0B0F24', '#141A3C', '#1E1A48'] as const;
const MINT = '#4DE8C2';
const HORNBILL = require('../../assets/images/logo-hornbill.png');

function haptic(kind: 'light' | 'success' | 'warn') {
  if (Platform.OS === 'web') return;
  if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
}

/** Flashcards: Zomi on the front, English on the back, Leitner review. */
export default function CardsScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ deck?: string }>();
  const deck = params.deck ?? 'review';
  const { terms } = useGlossary();
  const learn = useLearn();

  const deckTitle = useMemo(() => {
    if (deck === 'review') return t('Flashcards');
    if (deck === 'saved') return t('My words');
    const topic = LEARN_TOPICS.find((x) => x.id === deck);
    return topic ? t(topic.label) : t('Flashcards');
  }, [deck, t]);

  const buildSession = useCallback((): LearnWord[] => {
    const now = Date.now();
    if (deck === 'saved') return buildCardSession(glossaryWords(terms), learn.progress.cards, now, 15);
    if (deck === 'review') return buildCardSession(learnPool(), learn.progress.cards, now, NEW_CARDS_PER_DAY);
    const topicWords = wordsForTopic(deck as LearnTopicId);
    const session = buildCardSession(topicWords, learn.progress.cards, now, 15);
    // A topic always has something to practise, even when nothing is due.
    return session.length > 0 ? session : topicWords.slice().sort(() => Math.random() - 0.5).slice(0, 10);
  }, [deck, terms, learn.progress.cards]);

  const [session, setSession] = useState<LearnWord[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [earned, setEarned] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const flip = useState(() => new Animated.Value(0))[0];
  const enter = useState(() => new Animated.Value(1))[0];

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
  }, []);

  // Build the session once progress has loaded, then keep it fixed.
  useEffect(() => {
    if (session === null && learn.hydrated) setSession(buildSession());
  }, [session, learn.hydrated, buildSession]);

  const card = session?.[index] ?? null;
  const done = session !== null && index >= session.length && session.length > 0;

  const doFlip = useCallback(() => {
    haptic('light');
    const next = !flipped;
    setFlipped(next);
    if (reduceMotion) flip.setValue(next ? 1 : 0);
    else
      Animated.timing(flip, {
        toValue: next ? 1 : 0,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
  }, [flipped, flip, reduceMotion]);

  const answer = useCallback(
    (correct: boolean) => {
      if (!card) return;
      haptic(correct ? 'success' : 'warn');
      learn.recordReview(card.id, correct);
      setEarned((e) => e + (correct ? 2 : 1));
      if (correct) setKnown((k) => k + 1);
      flip.setValue(0);
      setFlipped(false);
      enter.setValue(reduceMotion ? 1 : 0);
      setIndex((i) => i + 1);
      if (!reduceMotion)
        Animated.spring(enter, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
    },
    [card, learn, flip, enter, reduceMotion]
  );

  const speak = useCallback((text: string) => {
    Speech.stop();
    Speech.speak(text, { language: 'en-US', rate: 0.9 });
  }, []);

  const restart = useCallback(() => {
    setIndex(0);
    setKnown(0);
    setEarned(0);
    setSession(buildSession());
  }, [buildSession]);

  const frontRotate = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotate = flip.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const enterStyle = {
    opacity: enter,
    transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
  };

  const header = <Stack.Screen options={{ title: deckTitle, headerTransparent: true, headerTintColor: '#FFFFFF' }} />;
  const top = insets.top + 56;

  if (session === null) {
    return (
      <View style={styles.container}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      </View>
    );
  }

  if (session.length === 0) {
    return (
      <View style={styles.container}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
        <View style={[styles.center, { paddingTop: top }]}>
          <View style={styles.emptyIcon}>
            <Check size={34} color={MINT} />
          </View>
          <Text style={styles.endTitle}>{t('All caught up')}</Text>
          <Text style={styles.endBody}>
            {deck === 'saved'
              ? t('Save words from the dictionary or a translation to practise them here.')
              : t('No cards are due right now. Try a quiz or pick a topic.')}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => router.replace({ pathname: '/learn/quiz', params: { deck: 'all' } })}>
            <Text style={styles.primaryText}>{t('Take a quiz')}</Text>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={() => router.back()}>
            <Text style={styles.ghostText}>{t('Done')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (done) {
    return (
      <View style={styles.container}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
        <Celebration reduceMotion={reduceMotion} />
        <View style={[styles.center, { paddingTop: top }]}>
          <View style={styles.celebrateSpace} />
          <Text style={styles.endTitle}>{t('Nicely done!')}</Text>
          <Text style={styles.endBody}>
            {known} / {session.length} {t('known')} · +{earned} {t('points')}
          </Text>
          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{learn.streak}</Text>
              <Text style={styles.statLabel}>{t('Day streak')}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statValue}>
                {Math.min(learn.todayXp, learn.dailyGoal)}/{learn.dailyGoal}
              </Text>
              <Text style={styles.statLabel}>{t("Today's goal")}</Text>
            </View>
          </View>
          <Pressable style={styles.primaryBtn} onPress={restart}>
            <RotateCcw size={18} color="#0B0F24" />
            <Text style={styles.primaryText}>{t('Practise more')}</Text>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={() => router.back()}>
            <Text style={styles.ghostText}>{t('Done')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!card) return null;
  const isNew = !learn.progress.cards[card.id];

  return (
    <View style={styles.container}>
      {header}
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      <View style={[styles.body, { paddingTop: top, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.progressRow}>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(index / session.length) * 100}%` }]} />
          </View>
          <Text style={styles.count}>
            {index + 1}/{session.length}
          </Text>
        </View>

        <Animated.View style={[styles.cardArea, enterStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={doFlip}
            accessibilityRole="button"
            accessibilityLabel={flipped ? `${card.english}. ${t('Tap to flip')}` : `${card.zomi}. ${t('Tap to see the meaning')}`}
          >
            <Animated.View style={[styles.card, styles.cardFront, { transform: [{ perspective: 1200 }, { rotateY: frontRotate }] }]}>
              {isNew ? (
                <View style={styles.newBadge}>
                  <Text style={styles.newText}>{t('New word')}</Text>
                </View>
              ) : null}
              <Text style={styles.cardHint}>{t('Zomi')}</Text>
              <Text style={styles.cardZomi} adjustsFontSizeToFit numberOfLines={2}>
                {card.zomi}
              </Text>
              <Text style={styles.tapHint}>{t('Tap to see the meaning')}</Text>
            </Animated.View>
            <Animated.View style={[styles.card, styles.cardBack, { transform: [{ perspective: 1200 }, { rotateY: backRotate }] }]}>
              <Text style={styles.cardHint}>{t('English')}</Text>
              <Text style={styles.cardEnglish} adjustsFontSizeToFit numberOfLines={2}>
                {card.english}
              </Text>
              <Text style={styles.cardSub}>
                {card.zomi}
                {card.pos ? `  ·  ${card.pos}` : ''}
              </Text>
              <View style={styles.backFoot}>
                {deck !== 'saved' ? (
                  <View style={styles.verified}>
                    <BadgeCheck size={14} color={MINT} />
                    <Text style={styles.verifiedText}>{t('Verified')}</Text>
                  </View>
                ) : (
                  <View />
                )}
                <Pressable
                  onPress={() => speak(card.english)}
                  hitSlop={10}
                  style={styles.speakBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t('Hear the English word')}
                >
                  <Volume2 size={20} color={Colors.primary} />
                </Pressable>
              </View>
            </Animated.View>
          </Pressable>
        </Animated.View>

        {flipped ? (
          <View style={styles.answers}>
            <Pressable style={[styles.answerBtn, styles.answerNo]} onPress={() => answer(false)} accessibilityRole="button">
              <X size={20} color="#FF8A8A" />
              <Text style={[styles.answerText, { color: '#FF8A8A' }]}>{t('Still learning')}</Text>
            </Pressable>
            <Pressable style={[styles.answerBtn, styles.answerYes]} onPress={() => answer(true)} accessibilityRole="button">
              <Check size={20} color="#0B0F24" />
              <Text style={[styles.answerText, { color: '#0B0F24' }]}>{t('Knew it')}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable style={styles.flipBtn} onPress={doFlip} accessibilityRole="button">
            <Text style={styles.flipText}>{t('Show meaning')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** The two hornbills rise with sparkles when a session ends. */
function Celebration({ reduceMotion }: { reduceMotion: boolean }) {
  const v = useState(() => new Animated.Value(reduceMotion ? 1 : 0))[0];
  const sparks = useMemo(
    () => Array.from({ length: 10 }, (_, i) => ({ x: (i - 4.5) * 34, d: 90 + (i % 3) * 40, s: 6 + (i % 4) * 2 })),
    []
  );
  useEffect(() => {
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    if (reduceMotion) return;
    Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 6, bounciness: 10 }).start();
  }, [v, reduceMotion]);
  return (
    <View style={styles.celebrate} pointerEvents="none">
      {sparks.map((p, i) => (
        <Animated.View
          key={i}
          style={[
            styles.spark,
            {
              width: p.s,
              height: p.s,
              backgroundColor: i % 2 ? Colors.accent : Colors.primary,
              opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 0.7] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, p.x] }) },
                { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -p.d] }) },
              ],
            },
          ]}
        />
      ))}
      <Animated.View
        style={{
          opacity: v,
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
        }}
      >
        <Image source={HORNBILL} style={styles.bird} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F24' },
  body: { flex: 1, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: Colors.primary },
  count: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary, minWidth: 40, textAlign: 'right' },
  cardArea: { flex: 1, maxHeight: 440 },
  card: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 26,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
    borderWidth: 1.5,
  },
  cardFront: { backgroundColor: '#141C46', borderColor: 'rgba(0,240,255,0.6)' },
  cardBack: { backgroundColor: '#1B1E4E', borderColor: 'rgba(255,242,0,0.55)' },
  newBadge: {
    position: 'absolute',
    top: 18,
    left: 18,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,242,0,0.14)',
  },
  newText: { fontSize: 12, fontWeight: '500', color: Colors.accent },
  cardHint: { fontSize: 13, fontWeight: '500', color: Colors.textMuted, letterSpacing: 0.6, textTransform: 'uppercase' },
  cardZomi: { fontSize: 40, fontWeight: '600', color: Colors.primary, textAlign: 'center', marginTop: 10 },
  cardEnglish: { fontSize: 36, fontWeight: '600', color: Colors.text, textAlign: 'center', marginTop: 10 },
  cardSub: { fontSize: 15, color: Colors.textSecondary, marginTop: 10, textAlign: 'center' },
  tapHint: { position: 'absolute', bottom: 22, fontSize: 13, color: Colors.textMuted },
  backFoot: {
    position: 'absolute',
    bottom: 16,
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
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
  speakBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,240,255,0.1)',
  },
  answers: { flexDirection: 'row', gap: 12, marginTop: 20 },
  answerBtn: {
    flex: 1,
    minHeight: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  answerNo: { backgroundColor: 'rgba(255,94,94,0.12)', borderWidth: 1, borderColor: 'rgba(255,94,94,0.4)' },
  answerYes: { backgroundColor: MINT },
  answerText: { fontSize: 16, fontWeight: '600' },
  flipBtn: {
    marginTop: 20,
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,240,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(0,240,255,0.4)',
  },
  flipText: { fontSize: 16, fontWeight: '600', color: Colors.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 6 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(77,232,194,0.12)',
    marginBottom: 12,
  },
  endTitle: { fontSize: 22, fontWeight: '600', color: Colors.text, textAlign: 'center' },
  celebrateSpace: { height: 140 },
  endBody: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center', lineHeight: 21, maxWidth: 340 },
  statRow: { flexDirection: 'row', gap: 12, marginVertical: 18 },
  stat: {
    minWidth: 120,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  statValue: { fontSize: 22, fontWeight: '600', color: Colors.accent },
  statLabel: { fontSize: 13, color: Colors.textSecondary, marginTop: 2 },
  primaryBtn: {
    marginTop: 12,
    minHeight: 50,
    paddingHorizontal: 28,
    borderRadius: 25,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    alignSelf: 'stretch',
    maxWidth: 360,
  },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  ghostBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 20 },
  ghostText: { fontSize: 16, fontWeight: '600', color: Colors.textSecondary },
  celebrate: { position: 'absolute', top: 130, left: 0, right: 0, alignItems: 'center' },
  spark: { position: 'absolute', top: 70, borderRadius: 4 },
  bird: { width: 120, height: 120 },
});
