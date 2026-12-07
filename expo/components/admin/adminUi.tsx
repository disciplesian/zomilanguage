import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type TextInputProps,
} from 'react-native';
import { Text, TextInput } from '@/components/ScaledText';
import * as Haptics from 'expo-haptics';
import Colors from '@/constants/colors';

/**
 * Shared pieces for the phone admin console, on the app type scale:
 * titles 22, sections 17, body 15, labels 12–13, buttons 16 at 44pt or taller.
 */

export type TokenGetter = () => Promise<string>;

export function tapFeedback(kind: 'light' | 'success' | 'error' = 'light'): void {
  if (Platform.OS === 'web') return;
  if (kind === 'light') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else void Haptics.notificationAsync(
    kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error
  );
}

export function SectionHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={ui.sectionHeader}>
      <Text style={ui.sectionTitle} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

export function CountChip({ label, tone = 'default' }: { label: string; tone?: 'default' | 'warn' }) {
  return (
    <View style={[ui.chip, tone === 'warn' && ui.chipWarn]}>
      <Text style={[ui.chipText, tone === 'warn' && ui.chipTextWarn]}>{label}</Text>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  busy,
  disabled,
  tone = 'primary',
  icon,
  testID,
  compact,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  tone?: 'primary' | 'quiet' | 'danger';
  icon?: React.ReactNode;
  testID?: string;
  compact?: boolean;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        tapFeedback();
        onPress();
      }}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [
        ui.button,
        compact && ui.buttonCompact,
        tone === 'primary' && ui.buttonPrimary,
        tone === 'quiet' && ui.buttonQuiet,
        tone === 'danger' && ui.buttonDanger,
        off && ui.buttonOff,
        pressed && !off && ui.buttonPressed,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={tone === 'primary' ? Colors.background : Colors.text} />
      ) : (
        <>
          {icon}
          <Text
            style={[
              ui.buttonText,
              tone === 'primary' && ui.buttonTextPrimary,
              tone === 'danger' && ui.buttonTextDanger,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={ui.fieldWrap}>
      <Text style={ui.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={Colors.textMuted}
        maxFontSizeMultiplier={1.3}
        style={[ui.input, style]}
        {...rest}
      />
    </View>
  );
}

export function Stat({ value, label, icon }: { value: string | number; label: string; icon?: React.ReactNode }) {
  return (
    <View style={ui.stat}>
      {icon}
      <Text style={ui.statValue} maxFontSizeMultiplier={1.3}>{value}</Text>
      <Text style={ui.statLabel} maxFontSizeMultiplier={1.3}>{label}</Text>
    </View>
  );
}

export function LoadingRow() {
  return <ActivityIndicator size="small" color={Colors.primary} style={ui.loading} />;
}

export function InlineError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text style={ui.error} accessibilityLiveRegion="polite">
      {message}
    </Text>
  );
}

export function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const ui = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 17, fontWeight: '600', color: Colors.text, flexShrink: 1 },
  body: { fontSize: 15, lineHeight: 21, color: Colors.textSecondary },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '500', color: Colors.text },
  label: { fontSize: 13, fontWeight: '500', color: Colors.textMuted },
  small: { fontSize: 12, color: Colors.textMuted },
  chip: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipWarn: { backgroundColor: 'rgba(255,208,0,0.16)' },
  chipText: { fontSize: 12, fontWeight: '500', color: Colors.textSecondary },
  chipTextWarn: { color: Colors.accent },
  button: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonCompact: { paddingHorizontal: 12 },
  buttonPrimary: { backgroundColor: Colors.primary },
  buttonQuiet: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  buttonDanger: {
    backgroundColor: 'rgba(255,94,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,94,94,0.4)',
  },
  buttonOff: { opacity: 0.45 },
  buttonPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  buttonText: { fontSize: 16, fontWeight: '600', color: Colors.text },
  buttonTextPrimary: { color: Colors.background },
  buttonTextDanger: { color: Colors.error },
  fieldWrap: { gap: 6, marginBottom: 12 },
  fieldLabel: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  input: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: 'rgba(0,0,0,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  row: {
    backgroundColor: 'rgba(0,0,0,0.16)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
  },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  statValue: { fontSize: 22, fontWeight: '600', color: Colors.text },
  statLabel: { fontSize: 13, color: Colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  loading: { marginVertical: 16 },
  error: { fontSize: 13, color: Colors.error, marginTop: 8, lineHeight: 18 },
  card: { marginBottom: 16 },
});
