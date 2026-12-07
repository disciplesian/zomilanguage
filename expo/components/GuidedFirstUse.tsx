import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { Camera, Keyboard, Star, Volume2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ScaledText';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

const CYAN = '#00F0FF';
const native = Platform.OS !== 'web';

interface Step {
  key: string;
  en: string;
  icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  read: string;
}

const STEPS: Step[] = [
  { key: 'Guided step 1 title', en: 'Type or speak', icon: Keyboard, read: 'Lai khet in, ahih keileh na cih in. Type or speak.' },
  { key: 'Guided step 2 title', en: 'Take a photo', icon: Camera, read: 'Lim la in. Take a photo.' },
  { key: 'Guided step 3 title', en: 'Save a word', icon: Star, read: 'Kammal deihsak in. Save a word.' },
];

const STEP_SUBS: Record<string, { key: string; en: string }> = {
  'Guided step 1 title': { key: 'Guided step 1 sub', en: 'Write it, or tap the microphone.' },
  'Guided step 2 title': { key: 'Guided step 2 sub', en: 'Point at a sign or a letter and tap the camera.' },
  'Guided step 3 title': { key: 'Guided step 3 sub', en: 'Tap the star to keep any word.' },
};

interface Props {
  onDone: () => void;
}

/**
 * Guided first use: three short illustrated steps in Zomi, each read aloud.
 * Shown once, right after the language chooser on first launch.
 */
export default function GuidedFirstUse({ onDone }: Props) {
  const { t } = useUiLanguage();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const enter = useState(() => new Animated.Value(0))[0];
  const slide = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 300, useNativeDriver: native }).start();
    return () => {
      Speech.stop();
    };
  }, [enter]);

  const step = STEPS[index];
  const sub = STEP_SUBS[step.key];
  const Icon = step.icon;

  const goTo = useCallback((next: number) => {
    if (next >= STEPS.length) {
      Speech.stop();
      onDone();
      return;
    }
    setIndex(next);
    Animated.sequence([
      Animated.timing(slide, { toValue: 1, duration: 140, useNativeDriver: native }),
      Animated.timing(slide, { toValue: 0, duration: 200, useNativeDriver: native }),
    ]).start();
  }, [onDone, slide]);

  const speak = useCallback(() => {
    Speech.stop();
    setSpeaking(true);
    Speech.speak(step.read, {
      language: 'en-US',
      rate: 0.9,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  }, [step]);

  const finish = useCallback(() => {
    Speech.stop();
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    onDone();
  }, [onDone]);

  return (
    <Animated.View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24, opacity: enter }]}>
      <Pressable style={styles.speakAll} onPress={speak} accessibilityRole="button" accessibilityLabel="Read this step aloud">
        <Volume2 size={20} color={speaking ? '#0B0F24' : CYAN} />
        <Text style={[styles.speakAllText, speaking && styles.speakAllTextOn]}>Beta</Text>
      </Pressable>

      <Animated.View
        style={[
          styles.stage,
          {
            opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
            transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 24] }) }],
          },
        ]}
        key={index}
      >
        <View style={styles.iconRing}>
          <Icon size={40} color={CYAN} strokeWidth={1.8} />
        </View>
        <Text style={styles.stepTitle} accessibilityRole="header">
          {t(step.key)}
        </Text>
        <Text style={styles.stepSub}>{sub.en}</Text>
        <Text style={styles.stepSubZomi}>{t(sub.key)}</Text>
      </Animated.View>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {STEPS.map((s, i) => (
            <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
        <View style={styles.buttons}>
          <Pressable onPress={finish} style={styles.skipButton} accessibilityRole="button" accessibilityLabel="Skip">
            <Text style={styles.skipText}>{t('Skip')}</Text>
          </Pressable>
          <Pressable onPress={() => goTo(index + 1)} style={styles.nextButton} accessibilityRole="button" accessibilityLabel={t('Continue')}>
            <Text style={styles.nextText}>{index === STEPS.length - 1 ? t('Done') : t('Continue')}</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 24,
  },
  speakAll: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(0,240,255,0.12)',
  },
  speakAllText: {
    color: CYAN,
    fontSize: 12,
    fontWeight: '500',
  },
  speakAllTextOn: {
    color: '#0B0F24',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  iconRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,240,255,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(0,240,255,0.4)',
    marginBottom: 10,
  },
  stepTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  stepSub: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 15,
    textAlign: 'center',
  },
  stepSubZomi: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 15,
    textAlign: 'center',
  },
  footer: {
    gap: 20,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  dotActive: {
    backgroundColor: CYAN,
    width: 20,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
  },
  skipButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  skipText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 16,
    fontWeight: '600',
  },
  nextButton: {
    flex: 2,
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    backgroundColor: CYAN,
  },
  nextText: {
    color: '#0B0F24',
    fontSize: 16,
    fontWeight: '600',
  },
});
