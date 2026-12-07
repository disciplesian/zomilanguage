import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@/components/ScaledText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import Colors from '@/constants/colors';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { fetchAnnouncements } from '@/lib/portal';

const DISMISSED_KEY = '@zomi_dismissed_announcements';
const APP_ICON = require('../assets/images/icon.png');

/**
 * The banner itself, with the app icon. Used by the live banner and by the
 * admin preview, so the preview is exactly what people see.
 */
export function AnnouncementCard({
  title,
  body,
  onClose,
  closeLabel = 'Close',
  variant = Platform.OS === 'android' ? 'android' : 'ios',
  style,
}: {
  title: string;
  body: string;
  onClose?: () => void;
  closeLabel?: string;
  /** Android uses slightly squarer corners, like its own cards. */
  variant?: 'ios' | 'android';
  style?: StyleProp<ViewStyle>;
}) {
  const radius = variant === 'android' ? 12 : 16;
  return (
    <View style={[styles.banner, { borderRadius: radius }, style]} accessibilityRole="summary" testID="announcement-banner">
      <Image source={APP_ICON} style={[styles.icon, { borderRadius: variant === 'android' ? 16 : 8 }]} accessibilityIgnoresInvertColors />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <Pressable
        onPress={onClose}
        disabled={!onClose}
        style={styles.close}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
      >
        <X size={18} color={Colors.textSecondary} />
      </Pressable>
    </View>
  );
}

/** The newest live announcement for this platform, until the person closes it. */
export default function AnnouncementBanner() {
  const { t } = useUiLanguage();
  const [dismissed, setDismissed] = useState<string[] | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(DISMISSED_KEY)
      .then((raw) => {
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        setDismissed(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
      })
      .catch(() => setDismissed([]));
  }, []);

  const query = useQuery({
    queryKey: ['announcements'],
    queryFn: fetchAnnouncements,
    staleTime: 5 * 60_000,
  });

  if (!dismissed) return null;
  const item = (query.data ?? []).find((a) => !dismissed.includes(a.id));
  if (!item) return null;

  const close = () => {
    const next = [...dismissed, item.id].slice(-50);
    setDismissed(next);
    AsyncStorage.setItem(DISMISSED_KEY, JSON.stringify(next)).catch(() => {});
  };

  return <AnnouncementCard title={item.title} body={item.body} onClose={close} closeLabel={t('Close')} style={{ marginBottom: 12 }} />;
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    paddingRight: 4,
    backgroundColor: 'rgba(255,208,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,208,0,0.35)',
  },
  icon: {
    width: 36,
    height: 36,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  title: { fontSize: 15, fontWeight: '600', color: Colors.text, marginBottom: 2 },
  body: { fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -10 },
});
