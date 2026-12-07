import React, { useEffect, useRef, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  TouchableOpacity,
  Platform,
  Animated,
  Alert,
  Pressable,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { 
  Settings, 
  Info, 
  Mail, 
  ChevronRight,
  Shield,
  Heart,
  ExternalLink,
  BookOpen,
  Sun,
  Moon,
  Smartphone,
  Trash2,
  Star,
  BarChart3,
  Bookmark,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as StoreReview from 'expo-store-review';
import GlassCard from '@/components/GlassCard';
import { useTheme } from '@/contexts/ThemeContext';
import { useUserProfile } from '@/contexts/UserProfileContext';
import { useGlossary } from '@/contexts/GlossaryContext';
import { useTranslationCache } from '@/contexts/TranslationCacheContext';
import { useUiLanguage, type UiLanguage } from '@/contexts/UiLanguageContext';

export default function SettingsScreen() {
  const router = useRouter();
  const { colors, mode, setMode } = useTheme();
  const { resetAllData } = useUserProfile();
  const glossary = useGlossary();
  const cache = useTranslationCache();
  const { language, setLanguage, t } = useUiLanguage();
  
  const fadeAnim = useRef(new Animated.Value(0)).current;
  // Hidden: five quick taps on the footer name open the type-scale check.
  const footerTaps = useRef<number[]>([]);
  const onFooterTap = useCallback(() => {
    const now = Date.now();
    footerTaps.current = [...footerTaps.current.filter((t0) => now - t0 < 2500), now];
    if (footerTaps.current.length >= 5) {
      footerTaps.current = [];
      if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.push('/type-scale' as any);
    }
  }, [router]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  const handlePress = useCallback((action: string) => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    
    switch (action) {
      case 'about':
        router.push('/about' as any);
        break;
      case 'privacy':
        router.push('/privacy' as any);
        break;
      case 'contact':
        router.push('/contact' as any);
        break;
      case 'pronunciation':
        router.push('/pronunciation-guide' as any);
        break;
      case 'terms':
        router.push('/terms' as any);
        break;
      case 'tips':
        router.push('/translation-tips' as any);
        break;
      case 'rate':
        (async () => {
          try {
            const available = await StoreReview.isAvailableAsync();
            if (available) await StoreReview.requestReview();
          } catch (e) {
            console.log('Store review error', e);
          }
        })();
        break;
      case 'reset':
        Alert.alert(
          'Reset App Data',
          'This will permanently delete your profile, stats, and saved translations on this device. This cannot be undone.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Reset Everything',
              style: 'destructive',
              onPress: async () => {
                if (Platform.OS !== 'web') {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                }
                try {
                  await resetAllData();
                  if (typeof (glossary as any)?.clear === 'function') {
                    await (glossary as any).clear();
                  }
                  if (typeof (cache as any)?.clear === 'function') {
                    await (cache as any).clear();
                  }
                  Alert.alert('Done', 'All app data has been cleared.');
                } catch {
                  Alert.alert('Error', 'Could not clear all data. Please try again.');
                }
              },
            },
          ]
        );
        break;
      default:
        console.log('Action:', action);
    }
  }, [router, resetAllData, glossary, cache]);

  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[colors.background, colors.backgroundTertiary, colors.background]}
        style={StyleSheet.absoluteFillObject}
      />
      
      <View style={styles.gradientOrbs}>
        <View style={[styles.orb, styles.orbPurple, { backgroundColor: colors.tertiary }]} />
        <View style={[styles.orb, styles.orbCyan, { backgroundColor: colors.primary }]} />
      </View>

      <ScrollView 
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={{ opacity: fadeAnim }}>
          <View style={styles.header}>
            <LinearGradient
              colors={['rgba(108, 92, 231, 0.4)', 'rgba(0, 217, 255, 0.4)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.headerIcon, { borderColor: colors.glassBorder }]}
            >
              <Settings size={26} color={colors.text} />
            </LinearGradient>
            <View>
              <Text style={[styles.headerTitle, { color: colors.text }]}>{t('Settings')}</Text>
              <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>Customize your experience</Text>
            </View>
          </View>

          <View style={styles.section}>
            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity style={styles.aboutItem} onPress={() => router.push('/profile' as any)} testID="open-profile">
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassCyan }]}>
                  <BarChart3 size={20} color={colors.primary} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('My progress')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity style={styles.aboutItem} onPress={() => router.push('/collections' as any)} testID="open-collections">
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassYellow }]}>
                  <Bookmark size={20} color={colors.accent} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('Collections')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('Interface language')}</Text>
            <GlassCard style={styles.aboutCard}>
              <View style={styles.themeRow}>
                {(['en', 'zo'] as UiLanguage[]).map((code) => {
                  const active = language === code;
                  return (
                    <TouchableOpacity
                      key={code}
                      onPress={() => {
                        if (Platform.OS !== 'web') {
                          Haptics.selectionAsync();
                        }
                        setLanguage(code);
                      }}
                      style={[
                        styles.themeChip,
                        {
                          backgroundColor: active ? colors.glassCyan : colors.glass,
                          borderColor: active ? colors.glassCyanBorder : colors.glassBorder,
                        },
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      testID={`ui-language-${code}`}
                    >
                      <Text style={[styles.themeChipText, { color: active ? colors.text : colors.textSecondary }]}>
                        {code === 'en' ? 'English' : 'Zomi'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </GlassCard>
            <Text style={[styles.dataHint, { color: colors.textMuted }]}>
              {t('Menus and buttons only. Translation direction is unchanged.')}
            </Text>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>Appearance</Text>
            <GlassCard style={styles.aboutCard}>
              <View style={styles.themeRow}>
                {([
                  { id: 'light' as const, label: 'Light', Icon: Sun },
                  { id: 'dark' as const, label: 'Dark', Icon: Moon },
                  { id: 'system' as const, label: 'System', Icon: Smartphone },
                ]).map(({ id, label, Icon }) => {
                  const active = mode === id;
                  return (
                    <TouchableOpacity
                      key={id}
                      onPress={() => {
                        if (Platform.OS !== 'web') {
                          Haptics.selectionAsync();
                        }
                        setMode(id);
                      }}
                      style={[
                        styles.themeChip,
                        {
                          backgroundColor: active ? colors.glassCyan : colors.glass,
                          borderColor: active ? colors.glassCyanBorder : colors.glassBorder,
                        },
                      ]}
                      testID={`theme-${id}`}
                    >
                      <Icon size={18} color={active ? colors.primary : colors.textSecondary} />
                      <Text
                        style={[
                          styles.themeChipText,
                          { color: active ? colors.text : colors.textSecondary },
                        ]}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </GlassCard>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('Learn')}</Text>

            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity
                style={styles.aboutItem}
                onPress={() => router.push('/translation-tips' as any)}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassYellow }]}>
                  <BookOpen size={20} color={colors.accent} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('Translation Tips')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.aboutItem}
                onPress={() => router.push('/pronunciation-guide' as any)}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassPink }]}>
                  <BookOpen size={20} color={colors.secondary} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('Pronunciation Guide')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('Support')}</Text>
            
            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity 
                style={styles.aboutItem}
                onPress={() => handlePress('contact')}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassGreen }]}>
                  <Mail size={20} color={colors.success} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>Contact Support</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('Community')}</Text>

            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity
                style={styles.aboutItem}
                onPress={() => handlePress('rate')}
                testID="settings-rate"
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassYellow }]}>
                  <Star size={20} color={colors.accent} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>Rate Zomi Translator</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('Data')}</Text>

            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity
                style={styles.aboutItem}
                onPress={() => handlePress('reset')}
                testID="settings-reset"
              >
                <View style={[styles.aboutIcon, { backgroundColor: 'rgba(255,90,90,0.18)' }]}>
                  <Trash2 size={20} color={'#ff5a5a'} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>Reset App Data</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
            <Text style={[styles.dataHint, { color: colors.textMuted }]}>
              Zomi Translator stores your data on this device only. Resetting clears your profile, stats, and saved translations.
            </Text>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>{t('About')}</Text>
            
            <GlassCard style={styles.aboutCard}>
              <TouchableOpacity 
                style={styles.aboutItem}
                onPress={() => handlePress('about')}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassCyan }]}>
                  <Info size={20} color={colors.primary} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('About Zomi Translator')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={[styles.settingDivider, { backgroundColor: colors.glassBorder }]} />

              <TouchableOpacity 
                style={styles.aboutItem}
                onPress={() => handlePress('privacy')}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassPurple }]}>
                  <Shield size={20} color={colors.tertiary} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('Privacy Policy')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>

              <View style={[styles.settingDivider, { backgroundColor: colors.glassBorder }]} />

              <TouchableOpacity 
                style={styles.aboutItem}
                onPress={() => handlePress('terms')}
              >
                <View style={[styles.aboutIcon, { backgroundColor: colors.glassYellow }]}>
                  <ExternalLink size={20} color={colors.accent} />
                </View>
                <Text style={[styles.aboutText, { color: colors.text }]}>{t('Terms of Service')}</Text>
                <ChevronRight size={18} color={colors.textMuted} />
              </TouchableOpacity>
            </GlassCard>
          </View>

          <GlassCard variant="cyan" style={styles.madeWithLove}>
            <View style={styles.loveContent}>
              <Heart size={20} color={colors.secondary} fill={colors.secondary} />
              <Text style={[styles.loveText, { color: colors.textSecondary }]}>Made with love for the Zomi community</Text>
            </View>
          </GlassCard>

          <View style={styles.scriptureFooter}>
            <Text style={[styles.scriptureVerse, { color: colors.textSecondary }]}>
              {"\u201CTrust in the Lord with all your heart and lean not on your own understanding.\u201D"}
            </Text>
            <Text style={[styles.scriptureRef, { color: colors.textMuted }]}>— Proverbs 3:5 (NIV)</Text>
          </View>

          <View style={styles.footer}>
            <Pressable
              onPress={onFooterTap}
              onLongPress={() => router.push('/type-scale' as any)}
              delayLongPress={1200}
              accessible={false}
            >
              <Text style={[styles.footerText, { color: colors.textSecondary }]}>Zomi Translator</Text>
            </Pressable>
            <Text style={[styles.footerSubtext, { color: colors.textMuted }]}>© 2026 Zomi Language & Literature Resource Center</Text>
          </View>
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  gradientOrbs: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  orb: {
    position: 'absolute',
    width: 350,
    height: 350,
    borderRadius: 175,
    opacity: 0.15,
  },
  orbPurple: {
    top: -120,
    right: -100,
  },
  orbCyan: {
    bottom: 100,
    left: -150,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingTop: 40,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
    gap: 14,
  },
  headerIcon: {
    width: 54,
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '600' as const,
  },
  headerSubtitle: {
    fontSize: 15,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600' as const,
    marginBottom: 12,
  },
  settingDivider: {
    height: 1,
    marginLeft: 74,
  },
  aboutCard: {
    padding: 0,
    overflow: 'hidden',
  },
  aboutItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  aboutIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aboutText: {
    flex: 1,
    fontSize: 16,
    marginLeft: 14,
  },
  madeWithLove: {
    marginBottom: 16,
    padding: 16,
  },
  loveContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loveText: {
    fontSize: 15,
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  footerText: {
    fontSize: 15,
    fontWeight: '500' as const,
  },
  footerSubtext: {
    fontSize: 12,
    marginTop: 4,
  },
  scriptureFooter: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    marginBottom: 12,
  },
  scriptureVerse: {
    fontSize: 15,
    fontStyle: 'italic' as const,
    textAlign: 'center' as const,
    lineHeight: 22,
    marginBottom: 6,
  },
  scriptureRef: {
    fontSize: 12,
    fontWeight: '500' as const,
  },
  themeRow: {
    flexDirection: 'row' as const,
    padding: 10,
    gap: 8,
  },
  themeChip: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  themeChipText: {
    fontSize: 15,
    fontWeight: '600' as const,
  },
  dataHint: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
    paddingHorizontal: 4,
  },
});
