import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { Check, Volume2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ScaledText';
import type { UiLanguage } from '@/contexts/UiLanguageContext';

const CYAN = '#00F0FF';
const native = Platform.OS !== 'web';

interface Option {
  id: UiLanguage;
  name: string;
  sub: string;
  speak: string;
  speakLang: string;
  beta: boolean;
}

/** Zomi comes first: the app is made for Zomi speakers. */
const OPTIONS: Option[] = [
  { id: 'zo', name: 'Zomi', sub: 'Zomi ⇄ Mangkam', speak: 'Zomi. Kampau teel in.', speakLang: 'en-US', beta: true },
  { id: 'en', name: 'English', sub: 'Mangkam', speak: 'English. Choose your language.', speakLang: 'en-US', beta: false },
];

interface Props {
  onChoose: (language: UiLanguage) => void;
}

/** First-launch "Kampau teel in / Choose your language" screen. Tapping a card picks it. */
export default function LanguageChooser({ onChoose }: Props) {
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState<UiLanguage | null>(null);
  const [speaking, setSpeaking] = useState<UiLanguage | null>(null);
  const enter = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 320, useNativeDriver: native }).start();
    return () => {
      Speech.stop();
    };
  }, [enter]);

  const speak = useCallback((o: Option) => {
    Speech.stop();
    setSpeaking(o.id);
    Speech.speak(o.speak, {
      language: o.speakLang,
      rate: 0.9,
      onDone: () => setSpeaking(null),
      onStopped: () => setSpeaking(null),
      onError: () => setSpeaking(null),
    });
  }, []);

  const choose = useCallback(
    (id: UiLanguage) => {
      if (picked) return;
      setPicked(id);
      Speech.stop();
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      setTimeout(() => onChoose(id), 260);
    },
    [picked, onChoose]
  );

  return (
    <Animated.View
      style={[
        styles.root,
        {
          paddingTop: insets.top + 48,
          paddingBottom: insets.bottom + 24,
          opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Kampau teel in
        </Text>
        <Text style={styles.subtitle}>Choose your language</Text>
      </View>

      <View style={styles.cards}>
        {OPTIONS.map((o, i) => {
          const selected = picked === o.id;
          // The Listen button is a sibling laid over the card, not inside it:
          // a button inside a button is invalid on the web.
          return (
            <View key={o.id} style={styles.cardWrap}>
            <Pressable
              testID={`choose-language-${o.id}`}
              onPress={() => choose(o.id)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={o.name}
              style={({ pressed }) => [
                styles.card,
                i === 0 && styles.cardPrimary,
                selected && styles.cardSelected,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.cardText}>
                <Text style={styles.cardName}>{o.name}</Text>
                <Text style={styles.cardSub}>{o.sub}</Text>
              </View>
              {selected ? (
                <View style={styles.check}>
                  <Check size={22} color="#0B0F24" strokeWidth={2.5} />
                </View>
              ) : (
                <View style={styles.speakerSpace} />
              )}
            </Pressable>
              {selected ? null : (
                <Pressable
                  onPress={() => speak(o)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={o.beta ? `Listen: ${o.name} (pronunciation voice)` : `Listen: ${o.name}`}
                  style={({ pressed }) => [
                    styles.speaker,
                    styles.speakerOverlay,
                    speaking === o.id && styles.speakerOn,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <Volume2 size={22} color={speaking === o.id ? '#0B0F24' : CYAN} />
                  {o.beta ? <Text style={[styles.beta, speaking === o.id && styles.betaOn]}>Beta</Text> : null}
                </Pressable>
              )}
            </View>
          );
        })}
      </View>

      <Text style={styles.footer}>Settings · App Kampau</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    gap: 6,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '600',
    textAlign: 'center',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 17,
    textAlign: 'center',
  },
  cards: {
    gap: 16,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  card: {
    minHeight: 112,
    borderRadius: 24,
    paddingHorizontal: 22,
    paddingVertical: 18,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  cardPrimary: {
    backgroundColor: 'rgba(0,240,255,0.1)',
    borderColor: 'rgba(0,240,255,0.45)',
  },
  cardSelected: {
    borderColor: CYAN,
    backgroundColor: 'rgba(0,240,255,0.2)',
  },
  cardPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
  cardText: {
    flex: 1,
    gap: 4,
  },
  cardName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '600',
  },
  cardSub: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 15,
  },
  speaker: {
    minWidth: 56,
    height: 56,
    borderRadius: 28,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,240,255,0.12)',
  },
  cardWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  speakerSpace: {
    width: 56,
    height: 56,
  },
  speakerOverlay: {
    position: 'absolute',
    right: 22,
  },
  speakerOn: {
    backgroundColor: CYAN,
  },
  beta: {
    color: CYAN,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 1,
  },
  betaOn: {
    color: '#0B0F24',
  },
  check: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: CYAN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 13,
    textAlign: 'center',
  },
});
