import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Mic, Square } from 'lucide-react-native';

interface MicOrbProps {
  recording: boolean;
  /** Loudness 0..1 while recording. */
  level: number;
  busy?: boolean;
  disabled?: boolean;
  size?: number;
  colors?: readonly [string, string];
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}

const native = Platform.OS !== 'web';

/**
 * The big round microphone: breathes softly while idle, sends out ripple rings
 * while listening, and swells with the voice. Reduce Motion keeps it still.
 */
export default function MicOrb({
  recording,
  level,
  busy,
  disabled,
  size = 132,
  colors = ['#00F0FF', '#4DE8C2'],
  onPress,
  accessibilityLabel,
  testID,
}: MicOrbProps) {
  const breathe = useState(() => new Animated.Value(0))[0];
  const ripple = useState(() => new Animated.Value(0))[0];
  const voice = useState(() => new Animated.Value(0))[0];
  const press = useState(() => new Animated.Value(1))[0];
  const offsets = useState(() => [0, 1 / 3, 2 / 3].map((v) => new Animated.Value(v)))[0];
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breathe, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, reduceMotion]);

  useEffect(() => {
    if (!recording || reduceMotion) {
      ripple.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(ripple, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: native })
    );
    loop.start();
    return () => loop.stop();
  }, [recording, ripple, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) return;
    Animated.spring(voice, { toValue: level, speed: 40, bounciness: 6, useNativeDriver: native }).start();
  }, [level, voice, reduceMotion]);

  const handlePressIn = () => {
    Animated.spring(press, { toValue: 0.92, speed: 50, bounciness: 0, useNativeDriver: native }).start();
  };
  const handlePressOut = () => {
    Animated.spring(press, { toValue: 1, speed: 20, bounciness: 12, useNativeDriver: native }).start();
  };
  const handlePress = () => {
    if (native) Haptics.impactAsync(recording ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
    onPress();
  };

  const idleScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });
  const voiceScale = voice.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const glowOpacity = recording
    ? voice.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] })
    : breathe.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.32] });

  const rings = offsets.map((offset, i) => {
    const phase = Animated.modulo(Animated.add(ripple, offset), 1);
    return (
      <Animated.View
        key={i}
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: colors[0],
            opacity: phase.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.6, 0] }),
            transform: [{ scale: phase.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
          },
        ]}
      />
    );
  });

  const box = size * 2;

  return (
    <View style={[styles.wrap, { width: box, height: box }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            width: size * 1.5,
            height: size * 1.5,
            borderRadius: size,
            backgroundColor: colors[0],
            opacity: glowOpacity,
            transform: [{ scale: recording ? voiceScale : idleScale }],
          },
        ]}
      />
      {recording && rings}
      <Animated.View style={{ transform: [{ scale: press }, { scale: recording ? voiceScale : idleScale }] }}>
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={disabled || busy}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
          testID={testID}
          style={{ opacity: disabled ? 0.45 : 1 }}
        >
          <LinearGradient
            colors={recording ? ['#FF5C8A', '#FFB547'] : colors}
            start={{ x: 0.1, y: 0.1 }}
            end={{ x: 0.9, y: 0.9 }}
            style={[styles.orb, { width: size, height: size, borderRadius: size / 2 }]}
          >
            <View style={[styles.inner, { width: size - 14, height: size - 14, borderRadius: (size - 14) / 2 }]}>
              {recording ? (
                <Square size={size * 0.26} color="#FFFFFF" fill="#FFFFFF" />
              ) : (
                <Mic size={size * 0.36} color="#0B0F24" strokeWidth={2.4} />
              )}
            </View>
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute' },
  ring: { position: 'absolute', borderWidth: 2 },
  orb: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#00F0FF',
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
  },
});
