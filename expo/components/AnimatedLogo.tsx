import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ScaledText';

/**
 * The hornbill logo, split into layers that move.
 * - full (first launch, about 1.5 s): the two hornbills glide in and meet beak to beak,
 *   ZOMI lights up letter by letter, the hibiscus blooms, sparkles drift.
 * - quick (every later launch, under 0.5 s): the logo glows in.
 * Reduce Motion turns either into a simple fade.
 */
export type AnimatedLogoMode = 'full' | 'quick';

interface AnimatedLogoProps {
  mode: AnimatedLogoMode;
  size: number;
  onDone?: () => void;
}

const HORNBILL = require('../assets/images/logo-hornbill.png');
const FLOWERS = require('../assets/images/logo-flowers.png');
const ICON = require('../assets/images/icon.png');

const CYAN = '#00F0FF';
const LETTERS = ['Z', 'O', 'M', 'I'] as const;
const BIRD_RATIO = 433 / 480;
const FLOWER_RATIO = 279 / 720;
const native = Platform.OS !== 'web';

const SPARKLES = [
  { x: 0.08, y: 0.1, s: 5, d: 0 },
  { x: 0.9, y: 0.14, s: 4, d: 300 },
  { x: 0.5, y: 0.04, s: 6, d: 600 },
  { x: 0.16, y: 0.58, s: 4, d: 900 },
  { x: 0.86, y: 0.56, s: 5, d: 450 },
  { x: 0.32, y: 0.92, s: 3, d: 750 },
  { x: 0.72, y: 0.9, s: 4, d: 150 },
];

function Sparkle({ x, y, s, delay, stage }: { x: number; y: number; s: number; delay: number; stage: number }) {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        Animated.timing(v, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x * stage,
        top: y * stage,
        width: s,
        height: s,
        borderRadius: s / 2,
        backgroundColor: '#FFFFFF',
        shadowColor: CYAN,
        shadowOpacity: 1,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 0 },
        opacity: v,
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [4, -6] }) },
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.2] }) },
        ],
      }}
    />
  );
}

export default function AnimatedLogo({ mode, size, onDone }: AnimatedLogoProps) {
  const S = size;
  const birds = useState(() => new Animated.Value(0))[0];
  const letters = useState(() => LETTERS.map(() => new Animated.Value(0)))[0];
  const flowers = useState(() => new Animated.Value(0))[0];
  const pill = useState(() => new Animated.Value(0))[0];
  const fade = useState(() => new Animated.Value(0))[0];
  const glow = useState(() => new Animated.Value(0))[0];
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => alive && setReduceMotion(on))
      .catch(() => alive && setReduceMotion(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion === null) return;
    const finish = ({ finished }: { finished: boolean }) => {
      if (finished) doneRef.current?.();
    };

    if (reduceMotion) {
      [birds, flowers, pill, ...letters].forEach((v) => v.setValue(1));
      const anim = Animated.sequence([
        Animated.timing(fade, { toValue: 1, duration: 300, useNativeDriver: native }),
        Animated.delay(mode === 'full' ? 500 : 100),
      ]);
      anim.start(finish);
      return () => anim.stop();
    }

    if (mode === 'quick') {
      const anim = Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
        Animated.sequence([
          Animated.timing(glow, { toValue: 1, duration: 200, useNativeDriver: native }),
          Animated.timing(glow, { toValue: 0, duration: 220, useNativeDriver: native }),
        ]),
      ]);
      anim.start(finish);
      return () => anim.stop();
    }

    fade.setValue(1);
    const anim = Animated.parallel([
      Animated.timing(birds, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
      Animated.stagger(
        90,
        letters.map((v) =>
          Animated.sequence([
            Animated.delay(380),
            Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(2)), useNativeDriver: native }),
          ])
        )
      ),
      Animated.sequence([
        Animated.delay(720),
        Animated.spring(flowers, { toValue: 1, friction: 6, tension: 70, useNativeDriver: native }),
      ]),
      Animated.sequence([
        Animated.delay(1080),
        Animated.timing(pill, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
        Animated.delay(160),
      ]),
    ]);
    const meet = setTimeout(() => {
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 500);
    anim.start(finish);
    return () => {
      clearTimeout(meet);
      anim.stop();
    };
  }, [reduceMotion, mode, birds, letters, flowers, pill, fade, glow]);

  if (mode === 'quick') {
    const icon = S * 0.62;
    return (
      <Animated.View
        style={{
          width: S,
          height: S,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: fade,
          transform: [{ scale: fade.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
        }}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Zomi Translator"
      >
        <Animated.View
          style={[
            styles.halo,
            {
              width: icon * 1.15,
              height: icon * 1.15,
              borderRadius: icon * 0.32,
              opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.9] }),
            },
          ]}
        />
        <Image source={ICON} style={{ width: icon, height: icon, borderRadius: icon * 0.22 }} />
      </Animated.View>
    );
  }

  const birdW = S * 0.47;
  const birdH = birdW * BIRD_RATIO;
  const flowerW = S * 0.82;
  const flowerH = flowerW * FLOWER_RATIO;
  const letterSize = Math.round(S * 0.2);

  const birdStyle = (side: 'left' | 'right') => ({
    position: 'absolute' as const,
    top: S * 0.06,
    left: side === 'left' ? S * 0.035 : S * 0.495,
    width: birdW,
    height: birdH,
    opacity: birds.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
    transform: [
      {
        translateX: birds.interpolate({
          inputRange: [0, 1],
          outputRange: [side === 'left' ? -S * 0.6 : S * 0.6, 0],
        }),
      },
      { translateY: birds.interpolate({ inputRange: [0, 0.6, 1], outputRange: [S * 0.05, -S * 0.015, 0] }) },
      ...(side === 'right' ? [{ scaleX: -1 }] : []),
    ],
  });

  return (
    <Animated.View
      style={{ width: S, height: S * 1.04, opacity: fade }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Zomi Translator"
    >
      {SPARKLES.map((p, i) => (
        <Sparkle key={i} x={p.x} y={p.y} s={p.s} delay={p.d} stage={S} />
      ))}

      <Animated.Image source={HORNBILL} resizeMode="contain" style={birdStyle('left')} />
      <Animated.Image source={HORNBILL} resizeMode="contain" style={birdStyle('right')} />

      <Animated.Image
        source={FLOWERS}
        resizeMode="contain"
        style={{
          position: 'absolute',
          top: S * 0.63,
          left: (S - flowerW) / 2,
          width: flowerW,
          height: flowerH,
          opacity: flowers.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
          transform: [
            { scale: flowers.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) },
            { translateY: flowers.interpolate({ inputRange: [0, 1], outputRange: [S * 0.06, 0] }) },
          ],
        }}
      />

      <View style={[styles.lettersRow, { top: S * 0.43 }]} pointerEvents="none">
        {LETTERS.map((ch, i) => (
          <Animated.View
            key={ch}
            style={{
              opacity: letters[i],
              transform: [{ scale: letters[i].interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
            }}
          >
            <Text
              allowFontScaling={false}
              style={[
                styles.letter,
                { fontSize: letterSize, lineHeight: letterSize * 1.15, marginHorizontal: S * 0.012 },
              ]}
            >
              {ch}
            </Text>
          </Animated.View>
        ))}
      </View>

      <Animated.View
        style={[
          styles.pill,
          {
            top: S * 0.9,
            opacity: pill,
            transform: [{ translateY: pill.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
          },
        ]}
      >
        <Text allowFontScaling={false} style={styles.pillText}>
          TRANSLATOR
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
    backgroundColor: 'rgba(0,240,255,0.18)',
    shadowColor: CYAN,
    shadowOpacity: 0.9,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 0 },
  },
  lettersRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  letter: {
    color: CYAN,
    fontWeight: '600',
    textShadowColor: 'rgba(0,240,255,0.85)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  pill: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0,240,255,0.6)',
    backgroundColor: 'rgba(10,14,40,0.75)',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 3,
  },
});
