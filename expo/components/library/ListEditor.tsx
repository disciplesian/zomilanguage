import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Text, TextInput } from '@/components/ScaledText';
import { NIGHT, tap } from '@/components/library/ui';
import { COLLECTION_COLORS } from '@/backend/collectionsRules';
import { useUiLanguage } from '@/contexts/UiLanguageContext';

export function listName(name: string, t: (s: string) => string) {
  return name === 'My words' ? t('My words') : name;
}

/** Name and colour for a new or renamed list. */
export default function ListEditor({
  visible,
  title,
  confirm,
  initialName = '',
  initialColor,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  confirm: string;
  initialName?: string;
  initialColor?: string;
  onClose: () => void;
  onSubmit: (name: string, color: string) => void;
}) {
  const { t } = useUiLanguage();
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<string>(initialColor ?? COLLECTION_COLORS[0]);

  useEffect(() => {
    if (!visible) return;
    setName(initialName);
    setColor(initialColor ?? COLLECTION_COLORS[Math.floor(Math.random() * COLLECTION_COLORS.length)]);
  }, [visible, initialName, initialColor]);

  const ok = name.trim().length > 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel={t('Close')} />
      <View style={styles.dialogWrap} pointerEvents="box-none">
        <View style={styles.dialog}>
          <Text style={styles.dialogTitle}>{title}</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('List name')}
            placeholderTextColor={NIGHT.faint}
            style={styles.input}
            autoFocus
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={() => ok && onSubmit(name, color)}
            testID="list-editor-name"
          />
          <View style={styles.colors}>
            {COLLECTION_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => {
                  tap();
                  setColor(c);
                }}
                style={[styles.swatch, { backgroundColor: c }, color === c && styles.swatchOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: color === c }}
                accessibilityLabel={c}
              />
            ))}
          </View>
          <View style={styles.dialogBtns}>
            <Pressable onPress={onClose} style={styles.ghost} accessibilityRole="button">
              <Text style={styles.ghostText}>{t('Cancel')}</Text>
            </Pressable>
            <Pressable
              onPress={() => ok && onSubmit(name, color)}
              style={[styles.primary, !ok && { opacity: 0.5 }]}
              accessibilityRole="button"
              disabled={!ok}
              testID="list-editor-confirm"
            >
              <Text style={styles.primaryText}>{confirm}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(4,6,18,0.65)' },
  dialogWrap: { flex: 1, justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: '#161B3A', borderRadius: 26, padding: 20, gap: 16, borderWidth: 1, borderColor: NIGHT.line, maxWidth: 440, width: '100%', alignSelf: 'center' },
  dialogTitle: { fontSize: 17, fontWeight: '600', color: NIGHT.text },
  input: { minHeight: 48, borderRadius: 16, paddingHorizontal: 14, fontSize: 15, color: NIGHT.text, backgroundColor: NIGHT.card, borderWidth: 1, borderColor: NIGHT.line },
  colors: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  swatch: { width: 36, height: 36, borderRadius: 18 },
  swatchOn: { borderWidth: 3, borderColor: '#FFFFFF' },
  dialogBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  ghost: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  ghostText: { fontSize: 16, fontWeight: '600', color: NIGHT.dim },
  primary: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, backgroundColor: NIGHT.cyan, justifyContent: 'center' },
  primaryText: { fontSize: 16, fontWeight: '600', color: NIGHT.base },
});
