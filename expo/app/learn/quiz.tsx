import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Check, RotateCcw, Trophy, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import Colors from '@/constants/colors';
import { useLearn } from '@/contexts/LearnContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { buildQuiz, learnPool, wordsForTopic, type LearnTopicId, type QuizQuestion } from '@/lib/learnWords';

const BG = ['#0B0F24', '#141A3C', '#1E1A48'] as const;
const MINT = '#4DE8C2';
const RED = '#FF5E5E';
const QUESTIONS = 10;

function haptic(ok: boolean) {
  if (Platform.OS === 'web') return;
  Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(
    () => undefined
  );
}

/** A 10-question quiz from the verified word pool, both directions. */
export default function QuizScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { deck } = useLocalSearchParams<{ deck?: string }>();
  const learn = useLearn();

  const make = useCallback((): QuizQuestion[] => {
    const topicWords = deck && deck !== 'all' ? wordsForTopic(deck as LearnTopicId) : [];
    return buildQuiz(topicWords.length >= 4 ? topicWords : learnPool(), QUESTIONS);
  }, [deck]);

  const [questions, setQuestions] = useState<QuizQuestion[]>(make);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string[]>([]);
  const [finished, setFinished] = useState(false);
  const shake = useState(() => new Animated.Value(0))[0];
  const pop = useState(() => new Animated.Value(1))[0];
  const recorded = useRef(false);

  const q = questions[index];

  const choose = useCallback(
    (option: string) => {
      if (picked || !q) return;
      setPicked(option);
      const ok = option === q.answer;
      haptic(ok);
      if (ok) {
        setRight((r) => [...r, q.word.id]);
        pop.setValue(0.94);
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 14 }).start();
      } else {
        setWrong((w) => [...w, q.word.id]);
        Animated.sequence(
          [8, -8, 6, -6, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 50, useNativeDriver: true }))
        ).start();
      }
    },
    [picked, q, pop, shake]
  );

  const next = useCallback(() => {
    if (index + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
  }, [index, questions.length]);

  // Save the result once, when the last question is done.
  useEffect(() => {
    if (!finished || recorded.current) return;
    recorded.current = true;
    learn.recordQuiz(right, wrong, questions.length);
  }, [finished, learn, right, wrong, questions.length]);

  const again = useCallback(() => {
    recorded.current = false;
    setQuestions(make());
    setIndex(0);
    setPicked(null);
    setRight([]);
    setWrong([]);
    setFinished(false);
  }, [make]);

  const missed = useMemo(() => questions.filter((x) => wrong.includes(x.word.id)), [questions, wrong]);
  const header = <Stack.Screen options={{ title: t('Quiz'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />;
  const top = insets.top + 56;

  if (finished) {
    const pct = Math.round((right.length / Math.max(1, questions.length)) * 100);
    const newBest = pct >= learn.progress.quizBest && pct > 0;
    return (
      <View style={styles.container}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
        <ScrollView contentContainerStyle={[styles.result, { paddingTop: top, paddingBottom: insets.bottom + 32 }]}>
          <View style={[styles.trophy, pct >= 70 && styles.trophyGood]}>
            <Trophy size={38} color={pct >= 70 ? Colors.accent : Colors.textSecondary} />
          </View>
          <Text style={styles.score}>
            {right.length} / {questions.length}
          </Text>
          <Text style={styles.resultTitle}>
            {pct === 100 ? t('Perfect score!') : pct >= 70 ? t('Great work!') : t('Keep practising!')}
          </Text>
          <Text style={styles.resultSub}>
            +{right.length + 5} {t('points')}
            {newBest ? `  ·  ${t('New best')}` : ''}
          </Text>

          {missed.length > 0 ? (
            <View style={styles.missed}>
              <Text style={styles.missedTitle}>{t('Words to review')}</Text>
              {missed.map((m) => (
                <View key={m.word.id} style={styles.missedRow}>
                  <Text style={styles.missedZomi}>{m.word.zomi}</Text>
                  <Text style={styles.missedEnglish}>{m.word.english}</Text>
                </View>
              ))}
              <Text style={styles.missedNote}>{t('These come back in your flashcards.')}</Text>
            </View>
          ) : null}

          <Pressable style={styles.primaryBtn} onPress={again} accessibilityRole="button">
            <RotateCcw size={18} color="#0B0F24" />
            <Text style={styles.primaryText}>{t('New quiz')}</Text>
          </Pressable>
          <Pressable style={styles.ghostBtn} onPress={() => router.back()} accessibilityRole="button">
            <Text style={styles.ghostText}>{t('Done')}</Text>
          </Pressable>
        </ScrollView>
      </View>
    );
  }

  if (!q) return null;
  const ask = q.direction === 'toEnglish' ? t('What does this mean in English?') : t('Choose the Zomi word');

  return (
    <View style={styles.container}>
      {header}
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      <View style={[styles.body, { paddingTop: top, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.dots}>
          {questions.map((x, i) => {
            const answered = i < index || (i === index && picked !== null);
            const state = !answered
              ? i === index
                ? 'now'
                : 'todo'
              : right.includes(x.word.id)
                ? 'ok'
                : 'bad';
            return <View key={`${x.word.id}-${i}`} style={[styles.qDot, styles[`q_${state}`]]} />;
          })}
        </View>

        <Text style={styles.ask}>{ask}</Text>
        <Animated.View style={[styles.promptCard, { transform: [{ translateX: shake }, { scale: pop }] }]}>
          <Text style={[styles.prompt, q.direction === 'toEnglish' && { color: Colors.primary }]} adjustsFontSizeToFit numberOfLines={2}>
            {q.prompt}
          </Text>
        </Animated.View>

        <View style={styles.options}>
          {q.options.map((opt) => {
            const isAnswer = opt === q.answer;
            const isPicked = opt === picked;
            const showOk = picked !== null && isAnswer;
            const showBad = isPicked && !isAnswer;
            return (
              <Pressable
                key={opt}
                onPress={() => choose(opt)}
                disabled={picked !== null}
                style={({ pressed }) => [
                  styles.option,
                  pressed && styles.optionPressed,
                  showOk && styles.optionOk,
                  showBad && styles.optionBad,
                  picked !== null && !showOk && !showBad && styles.optionDim,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: isPicked, disabled: picked !== null }}
              >
                <Text style={[styles.optionText, q.direction === 'toZomi' && styles.optionZomi]} numberOfLines={2}>
                  {opt}
                </Text>
                {showOk ? <Check size={20} color={MINT} /> : showBad ? <X size={20} color={RED} /> : null}
              </Pressable>
            );
          })}
        </View>

        {picked !== null ? (
          <Pressable style={styles.nextBtn} onPress={next} accessibilityRole="button">
            <Text style={styles.primaryText}>{index + 1 >= questions.length ? t('See results') : t('Next')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F24' },
  body: { flex: 1, paddingHorizontal: 20, width: '100%', maxWidth: 560, alignSelf: 'center' },
  dots: { flexDirection: 'row', gap: 6, marginBottom: 22 },
  qDot: { flex: 1, height: 6, borderRadius: 3 },
  q_todo: { backgroundColor: 'rgba(255,255,255,0.1)' },
  q_now: { backgroundColor: Colors.primary },
  q_ok: { backgroundColor: MINT },
  q_bad: { backgroundColor: RED },
  ask: { fontSize: 15, color: Colors.textSecondary, textAlign: 'center' },
  promptCard: {
    marginTop: 12,
    minHeight: 130,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#141C46',
    borderWidth: 1.5,
    borderColor: 'rgba(0,240,255,0.45)',
  },
  prompt: { fontSize: 34, fontWeight: '600', color: Colors.text, textAlign: 'center' },
  options: { marginTop: 22, gap: 10 },
  option: {
    minHeight: 56,
    borderRadius: 16,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  optionPressed: { backgroundColor: 'rgba(255,255,255,0.12)' },
  optionOk: { borderColor: MINT, backgroundColor: 'rgba(77,232,194,0.14)' },
  optionBad: { borderColor: RED, backgroundColor: 'rgba(255,94,94,0.14)' },
  optionDim: { opacity: 0.5 },
  optionText: { fontSize: 17, fontWeight: '500', color: Colors.text, flexShrink: 1 },
  optionZomi: { color: Colors.primary },
  nextBtn: {
    marginTop: 'auto',
    minHeight: 54,
    borderRadius: 27,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  result: { alignItems: 'center', paddingHorizontal: 24, width: '100%', maxWidth: 560, alignSelf: 'center' },
  trophy: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginTop: 12,
  },
  trophyGood: { backgroundColor: 'rgba(255,242,0,0.14)' },
  score: { fontSize: 40, fontWeight: '600', color: Colors.text, marginTop: 16 },
  resultTitle: { fontSize: 22, fontWeight: '600', color: Colors.text, marginTop: 4 },
  resultSub: { fontSize: 15, color: MINT, marginTop: 6 },
  missed: {
    alignSelf: 'stretch',
    marginTop: 24,
    borderRadius: 18,
    padding: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  missedTitle: { fontSize: 17, fontWeight: '600', color: Colors.text, marginBottom: 6 },
  missedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  missedZomi: { fontSize: 15, fontWeight: '500', color: Colors.primary, flexShrink: 1 },
  missedEnglish: { fontSize: 15, color: Colors.textSecondary, flexShrink: 1, textAlign: 'right' },
  missedNote: { fontSize: 13, color: Colors.textMuted, marginTop: 10 },
  primaryBtn: {
    marginTop: 24,
    minHeight: 50,
    alignSelf: 'stretch',
    borderRadius: 25,
    backgroundColor: Colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  ghostBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 20, marginTop: 4 },
  ghostText: { fontSize: 16, fontWeight: '600', color: Colors.textSecondary },
});
