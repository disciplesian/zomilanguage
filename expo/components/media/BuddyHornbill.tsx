import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { Heart, Music2 } from 'lucide-react-native';

interface BuddyHornbillProps {
  /** idle: gentle bob · listening: music notes float up · thinking: tilts side to side · happy: a hop and a heart. */
  mood: 'idle' | 'listening' | 'thinking' | 'happy';
  size?: number;
}

const HORNBILL = require('../../assets/images/logo-hornbill.png');
const BIRD_RATIO = 433 / 480;
const native = Platform.OS !== 'web';

/** A small hornbill companion that reacts to what the screen is doing. */
export default function BuddyHornbill({ mood, size = 64 }: BuddyHornbillProps) {
  const bob = useState(() => new Animated.Value(0))[0];
  const notes = useState(() => new Animated.Value(0))[0];
  const hop = useState(() => new Animated.Value(0))[0];
  const half = useState(() => new Animated.Value(0.5))[0];
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const speed = mood === 'thinking' ? 520 : mood === 'listening' ? 420 : 1300;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: speed, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(bob, { toValue: 0, duration: speed, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [bob, mood, reduceMotion]);

  useEffect(() => {
    if (mood !== 'listening' || reduceMotion) {
      notes.setValue(0);
      return;
    }
    const loop = Animated.loop(Animated.timing(notes, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [mood, notes, reduceMotion]);

  useEffect(() => {
    if (mood !== 'happy') return;
    hop.setValue(0);
    if (reduceMotion) {
      hop.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.timing(hop, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.spring(hop, { toValue: 0.999, speed: 14, bounciness: 14, useNativeDriver: native }),
    ]).start();
  }, [mood, hop, reduceMotion]);

  const translateY = Animated.add(
    bob.interpolate({ inputRange: [0, 1], outputRange: [0, mood === 'idle' ? -3 : -5] }),
    hop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -16, 0] })
  );
  const rotate = bob.interpolate({
    inputRange: [0, 1],
    outputRange: mood === 'thinking' ? ['-8deg', '8deg'] : mood === 'listening' ? ['-3deg', '4deg'] : ['0deg', '2deg'],
  });

  return (
    <View style={[styles.wrap, { width: size * 2, height: size * BIRD_RATIO + 34 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {mood === 'listening' &&
        [0, 1].map((i) => {
          const p = i === 0 ? notes : Animated.modulo(Animated.add(notes, half), 1);
          return (
            <Animated.View
              key={i}
              style={[
                styles.note,
                {
                  left: size * (i === 0 ? 1.25 : 0.4),
                  opacity: p.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
                  transform: [
                    { translateY: p.interpolate({ inputRange: [0, 1], outputRange: [size * 0.4, -10] }) },
                    { translateX: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, i === 0 ? 8 : -8, 0] }) },
                  ],
                },
              ]}
            >
              <Music2 size={16} color={i === 0 ? '#FFF200' : '#4DE8C2'} />
            </Animated.View>
          );
        })}
      {mood === 'happy' && (
        <Animated.View
          style={[
            styles.note,
            { left: size * 1.2, opacity: hop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1] }) },
          ]}
        >
          <Heart size={16} color="#FF5C8A" fill="#FF5C8A" />
        </Animated.View>
      )}
      <Animated.View style={{ transform: [{ translateY }, { rotate }] }}>
        <Image source={HORNBILL} style={{ width: size, height: size * BIRD_RATIO }} resizeMode="contain" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'flex-end' },
  note: { position: 'absolute', top: 0 },
});
