import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, useWindowDimensions } from 'react-native';

import AnimatedLogo, { type AnimatedLogoMode } from '@/components/AnimatedLogo';
import GuidedFirstUse from '@/components/GuidedFirstUse';
import LanguageChooser from '@/components/LanguageChooser';
import { useUiLanguage, type UiLanguage } from '@/contexts/UiLanguageContext';

const INTRO_KEY = '@zomi_intro_seen';
const GUIDED_KEY = '@zomi_guided_seen';
const native = Platform.OS !== 'web';

type Phase = 'loading' | 'logo' | 'choose' | 'guided' | 'leaving' | 'gone';

/**
 * Overlay above the app on launch. The app renders underneath at the same time,
 * so the intro never delays it. First launch: full hornbill intro, then the
 * language chooser if no interface language was picked. Later launches: a quick glow.
 */
export default function LaunchIntro() {
  const { ready, hasChosen, setLanguage } = useUiLanguage();
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>('loading');
  const [mode, setMode] = useState<AnimatedLogoMode>('quick');
  const opacity = useState(() => new Animated.Value(1))[0];

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(INTRO_KEY)
      .then((seen) => {
        if (!alive) return;
        setMode(seen ? 'quick' : 'full');
        setPhase('logo');
        if (!seen) AsyncStorage.setItem(INTRO_KEY, '1').catch(() => {});
      })
      .catch(() => alive && setPhase('logo'));
    return () => {
      alive = false;
    };
  }, []);

  const leave = useCallback(() => {
    setPhase('leaving');
    Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: native }).start(() => setPhase('gone'));
  }, [opacity]);

  const logoDoneRef = useRef(false);
  const afterLogo = useCallback(() => {
    if (logoDoneRef.current) return;
    logoDoneRef.current = true;
    if (ready && !hasChosen) setPhase('choose');
    else leave();
  }, [ready, hasChosen, leave]);

  const onChoose = useCallback(
    (lang: UiLanguage) => {
      setLanguage(lang);
      AsyncStorage.getItem(GUIDED_KEY)
        .then((seen) => {
          if (!seen) {
            AsyncStorage.setItem(GUIDED_KEY, '1').catch(() => {});
            setPhase('guided');
          } else {
            leave();
          }
        })
        .catch(() => leave());
    },
    [setLanguage, leave]
  );

  if (phase === 'gone') return null;

  const stage = Math.min(width * 0.78, height * 0.42, 360);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity }]} pointerEvents={phase === 'leaving' ? 'none' : 'auto'}>
      <LinearGradient
        colors={['#0B0F24', '#1A1F4A', '#3A1F5C']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {phase === 'choose' ? (
        <LanguageChooser onChoose={onChoose} />
      ) : phase === 'guided' ? (
        <GuidedFirstUse onDone={leave} />
      ) : phase === 'logo' || phase === 'leaving' ? (
        <Pressable
          style={styles.center}
          onPress={mode === 'full' ? afterLogo : undefined}
          accessibilityLabel="Zomi Translator"
          accessibilityHint={mode === 'full' ? 'Tap to skip' : undefined}
        >
          <AnimatedLogo mode={mode} size={stage} onDone={afterLogo} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    zIndex: 1000,
    elevation: 1000,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
