import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/ScaledText';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, X } from 'lucide-react-native';
import Colors from '@/constants/colors';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { fetchAnnouncements } from '@/lib/portal';

const DISMISSED_KEY = '@zomi_dismissed_announcements';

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

  return (
    <View style={styles.banner} accessibilityRole="summary" testID="announcement-banner">
      <View style={styles.icon}>
        <Megaphone size={18} color={Colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.body}>{item.body}</Text>
      </View>
      <Pressable onPress={close} style={styles.close} accessibilityRole="button" accessibilityLabel={t('Close')}>
        <X size={18} color={Colors.textSecondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 12,
    padding: 14,
    paddingRight: 4,
    borderRadius: 16,
    backgroundColor: 'rgba(255,208,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,208,0,0.35)',
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,208,0,0.16)',
  },
  title: { fontSize: 15, fontWeight: '600', color: Colors.text, marginBottom: 2 },
  body: { fontSize: 14, lineHeight: 20, color: Colors.textSecondary },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -10 },
});
