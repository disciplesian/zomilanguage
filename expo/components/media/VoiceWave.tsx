import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';

interface VoiceWaveProps {
  /** Loudness 0..1. */
  level: number;
  active: boolean;
  color?: string;
  bars?: number;
  height?: number;
}

const native = Platform.OS !== 'web';

/**
 * A row of rounded bars that dance with the voice: each bar has its own little
 * wobble, scaled by the loudness. When idle the bars rest as small dots.
 */
export default function VoiceWave({ level, active, color = '#00F0FF', bars = 21, height = 56 }: VoiceWaveProps) {
  const wobble = useState(() => new Animated.Value(0))[0];
  const amp = useState(() => new Animated.Value(0))[0];
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!active || reduceMotion) {
      wobble.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(wobble, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: native })
    );
    loop.start();
    return () => loop.stop();
  }, [active, wobble, reduceMotion]);

  useEffect(() => {
    Animated.spring(amp, {
      toValue: active ? 0.25 + level * 0.75 : 0,
      speed: 30,
      bounciness: 8,
      useNativeDriver: native,
    }).start();
  }, [active, level, amp]);

  return (
    <View style={[styles.row, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: bars }, (_, i) => {
        const center = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
        const shape = 0.35 + center * 0.65;
        const p = (i * 0.37) % 1;
        const wave = wobble.interpolate({
          inputRange: [0, 0.25, 0.5, 0.75, 1],
          outputRange: [0.5 + p * 0.5, 1, 0.4 + (1 - p) * 0.4, 0.85, 0.5 + p * 0.5],
        });
        const scale = Animated.multiply(Animated.multiply(amp, wave), shape);
        return (
          <View key={i} style={[styles.slot, { height }]}>
            <View style={[styles.dot, { backgroundColor: color, opacity: 0.35 }]} />
            <Animated.View
              style={[
                styles.bar,
                { height, backgroundColor: color, opacity: 0.55 + center * 0.45, transform: [{ scaleY: scale }] },
              ]}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  slot: { width: 5, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', width: 5, height: 5, borderRadius: 3 },
  bar: { position: 'absolute', width: 5, borderRadius: 3 },
});
