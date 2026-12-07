import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Sparkle } from 'lucide-react-native';

interface ScanOverlayProps {
  /** "aim" breathes gently; "reading" sweeps fast with sparkles. */
  mode: 'aim' | 'reading';
  width: number;
  height: number;
  color?: string;
}

const native = Platform.OS !== 'web';
const SPARKS = [
  { x: 0.18, y: 0.22, s: 16, d: 0 },
  { x: 0.78, y: 0.3, s: 12, d: 0.3 },
  { x: 0.3, y: 0.7, s: 14, d: 0.55 },
  { x: 0.72, y: 0.76, s: 18, d: 0.15 },
  { x: 0.52, y: 0.45, s: 10, d: 0.8 },
];

/**
 * The camera frame: four rounded corner brackets that breathe, a glowing scan
 * line that sweeps the page, and sparkles that twinkle while the text is read.
 */
export default function ScanOverlay({ mode, width, height, color = '#00F0FF' }: ScanOverlayProps) {
  const sweep = useState(() => new Animated.Value(0))[0];
  const breathe = useState(() => new Animated.Value(0))[0];
  const twinkle = useState(() => new Animated.Value(0))[0];
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const duration = mode === 'reading' ? 1100 : 2600;
    sweep.setValue(0);
    const loops = Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(sweep, { toValue: 1, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
          Animated.timing(sweep, { toValue: 0, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(breathe, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
          Animated.timing(breathe, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        ])
      ),
      Animated.loop(Animated.timing(twinkle, { toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: native })),
    ]);
    loops.start();
    return () => loops.stop();
  }, [mode, sweep, breathe, twinkle, reduceMotion]);

  const inset = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, mode === 'reading' ? 0.97 : 0.985] });
  const lineY = sweep.interpolate({ inputRange: [0, 1], outputRange: [8, Math.max(8, height - 10)] });
  const corner = Math.min(46, width * 0.14);

  return (
    <View pointerEvents="none" style={[styles.frame, { width, height }]}>
      <Animated.View style={[StyleSheet.absoluteFillObject, { transform: [{ scale: reduceMotion ? 1 : inset }] }]}>
        {(['tl', 'tr', 'bl', 'br'] as const).map((k) => (
          <View
            key={k}
            style={[
              styles.corner,
              { width: corner, height: corner, borderColor: color },
              k === 'tl' && { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 },
              k === 'tr' && { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 },
              k === 'bl' && { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 },
              k === 'br' && { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 },
            ]}
          />
        ))}
      </Animated.View>

      {!reduceMotion && (
        <Animated.View style={[styles.lineWrap, { transform: [{ translateY: lineY }] }]}>
          <LinearGradient
            colors={['transparent', `${color}55`, 'transparent']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.lineGlow}
          />
          <View style={[styles.line, { backgroundColor: color, shadowColor: color }]} />
        </Animated.View>
      )}

      {mode === 'reading' &&
        !reduceMotion &&
        SPARKS.map((s, i) => {
          const phase = twinkle.interpolate({
            inputRange: [0, s.d, Math.min(1, s.d + 0.2), Math.min(1, s.d + 0.4), 1],
            outputRange: [0, 0, 1, 0, 0],
            extrapolate: 'clamp',
          });
          return (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: s.x * width - s.s / 2,
                top: s.y * height - s.s / 2,
                opacity: phase,
                transform: [
                  { scale: phase.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.2] }) },
                  { rotate: phase.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) },
                ],
              }}
            >
              <Sparkle size={s.s} color={i % 2 ? '#FFF200' : '#FFFFFF'} fill={i % 2 ? '#FFF200' : '#FFFFFF'} />
            </Animated.View>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'relative' },
  corner: { position: 'absolute' },
  lineWrap: { position: 'absolute', left: 12, right: 12, top: 0, height: 2 },
  lineGlow: { position: 'absolute', left: 0, right: 0, top: -22, height: 46 },
  line: {
    height: 2.5,
    borderRadius: 2,
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
});
