import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ScaledText';

const HORNBILL = require('../assets/images/logo-hornbill.png');

const CYAN = '#00F0FF';
const BIRD_RATIO = 433 / 480;
const native = Platform.OS !== 'web';

interface HornbillLoaderProps {
  /** Width of one hornbill in points. */
  size?: number;
  /** Optional caption under the birds. */
  caption?: string;
}

/**
 * The loading sign while translating: the two hornbills glide toward each other
 * and back, with sparkles drifting. Reduce Motion shows a calm opacity pulse
 * instead. Never blocks touch, it only sits where the loading indicator was.
 */
export default function HornbillLoader({ size = 96, caption }: HornbillLoaderProps) {
  const birds = useState(() => new Animated.Value(0))[0];
  const spark = useState(() => new Animated.Value(0))[0];
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);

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
    if (reduceMotion) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(birds, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
          Animated.timing(birds, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        ])
      );
      pulse.start();
      return () => pulse.stop();
    }

    const glide = Animated.loop(
      Animated.sequence([
        Animated.timing(birds, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        Animated.timing(birds, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      ])
    );
    const twinkle = Animated.loop(
      Animated.sequence([
        Animated.timing(spark, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        Animated.timing(spark, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      ])
    );
    glide.start();
    twinkle.start();
    const beat = setInterval(() => {
      if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 2200);
    return () => {
      glide.stop();
      twinkle.stop();
      clearInterval(beat);
    };
  }, [reduceMotion, birds, spark]);

  const birdW = size * 0.5;
  const birdH = birdW * BIRD_RATIO;
  const stageH = birdH + size * 0.24;

  const birdStyle = (side: 'left' | 'right') => ({
    position: 'absolute' as const,
    top: size * 0.12,
    left: side === 'left' ? 0 : birdW,
    width: birdW,
    height: birdH,
    transform: [
      {
        translateX: birds.interpolate({
          inputRange: [0, 1],
          outputRange: [0, side === 'left' ? size * 0.14 : -size * 0.14],
        }),
      },
      {
        translateY: birds.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0, -size * 0.06, 0],
        }),
      },
      ...(side === 'right' ? [{ scaleX: -1 }] : []),
    ],
  });

  return (
    <View style={{ width: size, height: stageH, alignItems: 'center' }} accessible accessibilityRole="image" accessibilityLabel="Translating">
      <View style={{ width: size, height: birdH + size * 0.12 }}>
        <Animated.Image source={HORNBILL} resizeMode="contain" style={birdStyle('left')} />
        <Animated.Image source={HORNBILL} resizeMode="contain" style={birdStyle('right')} />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.spark,
            {
              top: 0,
              left: size * 0.46,
              width: size * 0.07,
              height: size * 0.07,
              opacity: spark,
              transform: [{ scale: spark.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.25] }) }],
            },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.spark,
            {
              top: birdH * 0.4,
              left: size * 0.06,
              width: size * 0.05,
              height: size * 0.05,
              opacity: spark.interpolate({ inputRange: [0, 1], outputRange: [1, 0.2] }),
            },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.spark,
            {
              top: birdH * 0.3,
              left: size * 0.88,
              width: size * 0.045,
              height: size * 0.045,
              opacity: spark.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
            },
          ]}
        />
      </View>
      {reduceMotion === true ? (
        <Animated.View
          style={[styles.glow, { width: birdW * 2.2, opacity: birds.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.4] }) }]}
          pointerEvents="none"
        />
      ) : null}
      {caption ? (
        <Text style={[styles.caption, { marginTop: size * 0.06 }]} allowFontScaling>
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  spark: {
    position: 'absolute',
    borderRadius: 99,
    backgroundColor: '#FFFFFF',
    shadowColor: CYAN,
    shadowOpacity: 1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  glow: {
    position: 'absolute',
    bottom: 0,
    alignSelf: 'center',
    height: 2,
    borderRadius: 2,
    backgroundColor: CYAN,
  },
  caption: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    textAlign: 'center',
  },
});
