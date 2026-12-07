import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { BadgeCheck, Sparkles, WifiOff } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

/** Night-sky palette shared by the 2.0 library screens (phrasebook, collections, profile). */
export const NIGHT = {
  bg: ['#0B0F24', '#141A3C', '#1E1A48'] as const,
  base: '#0B0F24',
  cyan: '#00F0FF',
  mint: '#4DE8C2',
  amber: '#FFB547',
  yellow: '#FFF200',
  pink: '#FF8FB1',
  text: '#FFFFFF',
  dim: 'rgba(255,255,255,0.62)',
  faint: 'rgba(255,255,255,0.4)',
  card: 'rgba(255,255,255,0.06)',
  line: 'rgba(255,255,255,0.1)',
};

export const native = Platform.OS !== 'web';

export function tap(kind: 'select' | 'success' | 'light' = 'select') {
  if (!native) return;
  if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  else if (kind === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  else Haptics.selectionAsync().catch(() => undefined);
}

/** Reduce Motion, read once and kept current. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduce(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

export function NightBackground() {
  return (
    <>
      <LinearGradient colors={NIGHT.bg} style={StyleSheet.absoluteFillObject} />
      <View pointerEvents="none" style={[styles.blob, { top: 60, left: -90, backgroundColor: 'rgba(0,240,255,0.09)' }]} />
      <View pointerEvents="none" style={[styles.blob, { top: 380, right: -110, backgroundColor: 'rgba(77,232,194,0.07)' }]} />
    </>
  );
}

export function PressScale({
  children,
  onPress,
  onLongPress,
  style,
  label,
  testID,
  disabled,
}: {
  children: React.ReactNode;
  onPress: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  label: string;
  testID?: string;
  disabled?: boolean;
}) {
  const scale = useState(() => new Animated.Value(1))[0];
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: native, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      onLongPress={onLongPress}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      testID={testID}
    >
      <Animated.View style={[style, { transform: [{ scale }] }, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
    </Pressable>
  );
}

export type SourceKind = 'verified' | 'ai' | 'offline';

/** "Verified", "AI" or "Offline" label shown on every result. */
export function SourceBadge({ source }: { source: SourceKind }) {
  const { t } = useUiLanguage();
  const b =
    source === 'verified'
      ? { label: t('Verified'), color: NIGHT.mint, Icon: BadgeCheck }
      : source === 'offline'
        ? { label: t('Offline'), color: NIGHT.amber, Icon: WifiOff }
        : { label: 'AI', color: NIGHT.cyan, Icon: Sparkles };
  return (
    <View style={[styles.badge, { borderColor: `${b.color}66`, backgroundColor: `${b.color}1A` }]}>
      <b.Icon size={12} color={b.color} />
      <Text style={[styles.badgeText, { color: b.color }]}>{b.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  blob: { position: 'absolute', width: 280, height: 280, borderRadius: 140 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '500' },
});
