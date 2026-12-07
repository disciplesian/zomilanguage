import React, { useState } from 'react';
import { PixelRatio, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text, TextInput, MAX_FONT_SCALE } from '@/components/ScaledText';
import Colors from '@/constants/colors';

/**
 * Hidden check screen (5 taps on "Zomi Translator" in Settings).
 * Shows every step of the app's type scale with the phone's current text size,
 * so the scale can be checked on a real device at any setting.
 */

type Weight = '400' | '500' | '600';

const STEPS: { name: string; size: number; weight: Weight; lineHeight: number; sample: string; use: string }[] = [
  { name: 'Screen title', size: 22, weight: '600', lineHeight: 28, sample: 'Zomi Translator', use: 'Top of each screen' },
  { name: 'Section heading', size: 17, weight: '600', lineHeight: 22, sample: 'Word of the day', use: 'Card and section titles' },
  { name: 'Result', size: 20, weight: '500', lineHeight: 28, sample: 'Ka lungdam hi.', use: 'Translation result' },
  { name: 'Input', size: 18, weight: '400', lineHeight: 24, sample: 'How are you today?', use: 'Typed text in the translator' },
  { name: 'Button', size: 16, weight: '600', lineHeight: 20, sample: 'Pau in', use: 'Buttons, 44pt or taller' },
  { name: 'Body', size: 15, weight: '400', lineHeight: 21, sample: 'Tap any word in a result to open its dictionary entry.', use: 'Body text and list rows' },
  { name: 'Label', size: 13, weight: '500', lineHeight: 18, sample: 'Verified · AI', use: 'Labels and badges' },
  { name: 'Smallest', size: 12, weight: '400', lineHeight: 16, sample: 'Updated 2 minutes ago', use: 'Captions; nothing smaller' },
];

const WEIGHT_NAME: Record<Weight, string> = { '400': 'regular', '500': 'medium', '600': 'semibold' };

export default function TypeScaleScreen() {
  const fontScale = PixelRatio.getFontScale();
  const { width } = useWindowDimensions();
  const [sample, setSample] = useState('');
  const applied = Math.min(fontScale, MAX_FONT_SCALE);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.meta}>
        <Text style={styles.metaText}>
          Phone text size {fontScale.toFixed(2)}× · used {applied.toFixed(2)}× (limit {MAX_FONT_SCALE}×)
        </Text>
        <Text style={styles.metaText}>
          {Platform.OS === 'ios' ? 'San Francisco' : Platform.OS === 'android' ? 'Roboto' : 'System'} · {Math.round(width)} pt wide
        </Text>
      </View>

      <TextInput
        value={sample}
        onChangeText={setSample}
        placeholder="Type to preview your own words"
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        accessibilityLabel="Preview text"
      />

      {STEPS.map((s) => (
        <View key={s.name} style={styles.row}>
          <View style={styles.rowHead}>
            <Text style={styles.stepName}>{s.name}</Text>
            <Text style={styles.stepSpec}>
              {s.size} · {WEIGHT_NAME[s.weight]} · {Math.round(s.size * applied)} on screen
            </Text>
          </View>
          <Text style={{ fontSize: s.size, fontWeight: s.weight, lineHeight: s.lineHeight * applied, color: Colors.text }}>
            {sample.trim() || s.sample}
          </Text>
          <Text style={styles.use}>{s.use}</Text>
        </View>
      ))}

      <View style={styles.row}>
        <Text style={styles.stepName}>Button height</Text>
        <Pressable style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="button">
          <Text style={styles.buttonText}>Pau in · 44pt</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 16, paddingBottom: 48, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  meta: { gap: 2, marginBottom: 4 },
  metaText: { fontSize: 13, color: Colors.textMuted },
  input: {
    fontSize: 15,
    color: Colors.text,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 44,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  row: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
    gap: 6,
  },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 },
  stepName: { fontSize: 13, fontWeight: '600', color: Colors.primary },
  stepSpec: { fontSize: 12, color: Colors.textMuted },
  use: { fontSize: 12, color: Colors.textMuted },
  button: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonText: { fontSize: 16, fontWeight: '600', color: Colors.background },
});
