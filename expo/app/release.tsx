import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  Image,
  TextInput,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Rocket,
  ArrowLeft,
  Shield,
  Eye,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Type,
  Image as ImageIcon,
  Globe,
  CopyPlus,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import GlassCard from '@/components/GlassCard';
import PageBottomNav, { PAGE_BOTTOM_NAV_SPACING } from '@/components/PageBottomNav';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { fetchPortalProfile, roleCan } from '@/lib/portal';
import {
  useStoreCaptions,
  STORE_LOCALES,
  DEFAULT_STORE_LOCALE,
} from '@/contexts/StoreCaptionsContext';

/** The listing strings the Play listing was published with (play-store/listing/en-US.json). */
const LISTING = {
  title: 'Zomi Translator',
  shortDescription: 'Free, instant Zomi ⇄ English translation and offline Zomi dictionary.',
  fullDescription:
    'Zomi Translator is the free, fast way to translate between Zomi and English. No sign-in needed.\n\nINSTANT ZOMI WORDS\n• Dictionary words appear the moment you type, straight from a Zomi dictionary of more than 33,000 entries\n• Works offline: the full Zomi dictionary lives on your device\n• Search in Zomi or English, with or without tone marks, and even with a small typo\n\nFAST, ACCURATE SENTENCES\n• Sentences start appearing in about a second\n• Every translation is checked against the verified Zomi dictionary, so common terms stay consistent\n• Clear, natural Zomi that follows standard spelling and grammar\n\nMADE FOR EVERY DAY\n• Swap Zomi and English with one tap\n• History keeps your 200 most recent translations, with search, favorites, swipe to delete, and Clear all\n• Share a translation as a beautiful image or as text\n• Copy with one tap\n\nFREE FOR EVERYONE\n• Dictionary words are always free and unlimited\n• Sentences are free up to a generous daily amount on each device\n• Optional sign-in with Google or Facebook for unlimited translation and history that syncs between your devices\n\nWORKS EVERYWHERE\n• Designed for Android phones, tablets, foldables, and Chromebooks, with a side-by-side layout on larger screens\n• Also available on iPhone, iPad, and on the web at zomitranslator.com\n\nPRIVATE BY DESIGN\n• No ads and no tracking\n• Dictionary lookups never leave your device\n• Delete your history or your account at any time in Settings\n\nTranslations of sentences are produced by AI and may contain mistakes. For important documents, please ask a fluent speaker to review.\n\nQuestions or suggestions? Email support@zomitranslator.com\n\nPrivacy: https://zomitranslator.com/privacy\nTerms: https://zomitranslator.com/terms',
  releaseNotes:
    'Translation is now free for everyone, with no sign-in needed. Dictionary words appear instantly as you type, even offline. Faster, more accurate sentences. New tablet layout, History search and Clear all, in-app account deletion, and improved accessibility.',
};

/** Title limit on Google Play. */
const TITLE_LIMIT = 30;
/** Short description limit on Google Play. */
const SHORT_DESC_LIMIT = 80;
/** Maximum phone screenshots per device type. */
const MAX_SCREENSHOTS = 8;

/** Release state of the last publish (kept in one place, mirrors the Play Console). */
const RELEASE = {
  version: '1.2.0',
  productionStatus: 'Fully rolled out — 100% of users',
  internalStatus: 'Published (source track)',
  listingStatus: 'Text updated for current features',
};

const SCREENSHOTS: { key: string; source: number }[] = [
  { key: '01-translate', source: require('../assets/store/01-translate.png') },
  { key: '02-zomi-to-english', source: require('../assets/store/02-zomi-to-english.png') },
  { key: '03-dictionary', source: require('../assets/store/03-dictionary.png') },
  { key: '04-history', source: require('../assets/store/04-history.png') },
  { key: '05-settings', source: require('../assets/store/05-settings.png') },
];
const SCREENSHOT_KEYS: string[] = SCREENSHOTS.map((s) => s.key);

const FEATURE_GRAPHIC = require('../assets/store/feature-graphic.png');
const APP_ICON = require('../assets/images/icon.png');

const PLAY = {
  bg: '#0F1113',
  text: '#E8EAED',
  textMuted: 'rgba(232, 234, 237, 0.55)',
  green: '#01875F',
};

/**
 * Store Release — Google Play listing preview for admins.
 * Shows the exact title, short description, and screenshots users see on the
 * Play Store, so nothing goes live unseen. Read-only; publishing happens
 * through the Play Console pipeline, not this screen.
 */
export default function StoreReleaseScreen() {
  const { user, getAccessToken } = useAuth();
  const router = useRouter();
  const [expanded, setExpanded] = useState<'about' | 'notes' | null>(null);
  const [locale, setLocale] = useState<string>(DEFAULT_STORE_LOCALE);
  const { getCaption, setCaption, countFilled, getEmptyLocales, copyToEmptyLocales } =
    useStoreCaptions();
  const [copyNotice, setCopyNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const emptyLocales = getEmptyLocales(locale, SCREENSHOT_KEYS);
  const sourceFilled = countFilled(locale, SCREENSHOT_KEYS);
  const canCopy = sourceFilled > 0 && emptyLocales.length > 0;

  const handleCopyToEmpty = () => {
    const filled = copyToEmptyLocales(locale, SCREENSHOT_KEYS);
    if (filled.length === 0) return;
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setCopyNotice(`Copied to ${filled.join(', ')}`);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setCopyNotice(null), 2500);
  };

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const profileQuery = useQuery({
    queryKey: ['portal-profile', user?.id],
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('not_signed_in');
      return fetchPortalProfile(token);
    },
    enabled: !!user,
    staleTime: 30_000,
    retry: 1,
  });

  const isAdmin = roleCan(profileQuery.data?.role, 'manage');

  if (!user || profileQuery.isLoading) {
    return (
      <View style={styles.container}>
        <LinearGradient
          colors={['#2A2F45', '#363D5A', '#323854', '#2A2F45']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.centerWrap}>
          <ActivityIndicator size="large" color={Colors.accent} />
        </View>
        <PageBottomNav />
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View style={styles.container}>
        <LinearGradient
          colors={['#2A2F45', '#363D5A', '#323854', '#2A2F45']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}
        >
          <GlassCard variant="pink" glow style={styles.card}>
            <View style={styles.centered}>
              <Shield size={34} color={Colors.secondary} />
              <Text style={styles.lockedTitle}>Admin access only</Text>
              <Text style={styles.lockedText}>
                The store release preview is restricted to portal administrators.
              </Text>
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => router.back()}
                activeOpacity={0.85}
              >
                <ArrowLeft size={15} color={Colors.textSecondary} />
                <Text style={styles.backText}>Go back</Text>
              </TouchableOpacity>
            </View>
          </GlassCard>
        </ScrollView>
        <PageBottomNav />
      </View>
    );
  }

  const aboutExpanded = expanded === 'about';
  const notesExpanded = expanded === 'notes';

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#2A2F45', '#363D5A', '#323854', '#2A2F45']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Rocket size={24} color={Colors.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Store Release</Text>
            <Text style={styles.headerSubtitle}>Google Play listing preview</Text>
          </View>
        </View>

        <GlassCard variant="green" style={styles.card}>
          <Text style={styles.sectionTitle}>Release Status</Text>
          <View style={styles.statusRow}>
            <CheckCircle2 size={15} color={Colors.success} />
            <Text style={styles.statusText}>
              Version {RELEASE.version} — {RELEASE.productionStatus}
            </Text>
          </View>
          <View style={styles.statusRow}>
            <CheckCircle2 size={15} color={Colors.success} />
            <Text style={styles.statusText}>Internal testing — {RELEASE.internalStatus}</Text>
          </View>
          <View style={styles.statusRow}>
            <CheckCircle2 size={15} color={Colors.success} />
            <Text style={styles.statusText}>Listing — {RELEASE.listingStatus}</Text>
          </View>
        </GlassCard>

        <Text style={styles.previewCaption}>
          How the listing appears to users on the Play Store
        </Text>
        <View style={styles.playMock}>
          <Image
            source={FEATURE_GRAPHIC}
            style={styles.playFeatureGraphic}
            resizeMode="cover"
            accessibilityLabel="Play Store feature graphic"
          />
          <View style={styles.playHeaderRow}>
            <Image source={APP_ICON} style={styles.playIcon} accessibilityLabel="App icon" />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.playTitle}>{LISTING.title}</Text>
              <Text style={styles.playMuted}>com.rork.zomilanguageportal</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Text style={styles.playChip}>Everyone</Text>
                <Text style={styles.playChip}>No ads</Text>
              </View>
            </View>
          </View>
          <View style={styles.playInstallRow}>
            <View style={styles.playInstallButton}>
              <Text style={styles.playInstallText}>Install</Text>
            </View>
            <Text style={styles.playMuted}>Free · No sign-in needed</Text>
          </View>
          <Text style={styles.playShortDescription}>{LISTING.shortDescription}</Text>
          <View style={styles.localeHeader}>
            <Globe size={13} color={PLAY.textMuted} />
            <Text style={styles.localeHeaderText}>Screenshot captions</Text>
            <Text style={styles.localeCount}>
              {sourceFilled}/{SCREENSHOTS.length} filled
            </Text>
          </View>
          <View style={styles.copyRow}>
            <TouchableOpacity
              style={[styles.copyButton, !canCopy && styles.copyButtonDisabled]}
              onPress={handleCopyToEmpty}
              disabled={!canCopy}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canCopy }}
              accessibilityLabel={`Copy ${locale} captions to ${emptyLocales.length} empty locales`}
              testID="copy-captions-to-empty"
            >
              <CopyPlus size={14} color={canCopy ? PLAY.text : PLAY.textMuted} />
              <Text style={[styles.copyButtonText, !canCopy && styles.copyButtonTextDisabled]}>
                {emptyLocales.length > 0
                  ? `Copy to ${emptyLocales.length} empty locale${emptyLocales.length === 1 ? '' : 's'}`
                  : 'No empty locales'}
              </Text>
            </TouchableOpacity>
            {copyNotice ? (
              <Text style={styles.copyNotice} numberOfLines={1}>
                {copyNotice}
              </Text>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.localeRow}
            keyboardShouldPersistTaps="handled"
          >
            {STORE_LOCALES.map((l) => {
              const isActive = l.code === locale;
              const filled = countFilled(l.code, SCREENSHOT_KEYS);
              return (
                <TouchableOpacity
                  key={l.code}
                  style={[styles.localeChip, isActive && styles.localeChipActive]}
                  onPress={() => setLocale(l.code)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`${l.label}, ${filled} of ${SCREENSHOTS.length} captions`}
                >
                  <Text style={[styles.localeChipCode, isActive && styles.localeChipCodeActive]}>
                    {l.code}
                  </Text>
                  <View
                    style={[
                      styles.localeDot,
                      filled === SCREENSHOTS.length
                        ? styles.localeDotFull
                        : filled > 0
                          ? styles.localeDotPartial
                          : null,
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.playScreenshotRow}
            keyboardShouldPersistTaps="handled"
          >
            {SCREENSHOTS.map((shot) => (
              <View key={shot.key} style={styles.playScreenshotWrap}>
                <Image
                  source={shot.source}
                  style={styles.playScreenshot}
                  resizeMode="cover"
                  accessibilityLabel="Store screenshot"
                />
                <TextInput
                  style={styles.playCaptionInput}
                  value={getCaption(locale, shot.key)}
                  onChangeText={(text) => setCaption(locale, shot.key, text)}
                  placeholder={
                    locale === DEFAULT_STORE_LOCALE
                      ? 'Caption…'
                      : getCaption(DEFAULT_STORE_LOCALE, shot.key) || 'Caption…'
                  }
                  autoCorrect={false}
                  placeholderTextColor={PLAY.textMuted}
                  maxLength={40}
                  returnKeyType="done"
                  accessibilityLabel={`${locale} caption for screenshot ${shot.key}`}
                />
              </View>
            ))}
          </ScrollView>
          <View style={styles.playSection}>
            <TouchableOpacity
              style={styles.playSectionHeader}
              onPress={() => setExpanded(notesExpanded ? null : 'notes')}
              activeOpacity={0.8}
              accessibilityLabel={notesExpanded ? 'Collapse release notes' : 'Expand release notes'}
            >
              <Text style={styles.playSectionTitle}>What&apos;s new</Text>
              {notesExpanded ? (
                <ChevronUp size={16} color={PLAY.textMuted} />
              ) : (
                <ChevronDown size={16} color={PLAY.textMuted} />
              )}
            </TouchableOpacity>
            <Text style={styles.playBodyText} numberOfLines={notesExpanded ? undefined : 3}>
              {LISTING.releaseNotes}
            </Text>
          </View>
          <View style={styles.playSection}>
            <TouchableOpacity
              style={styles.playSectionHeader}
              onPress={() => setExpanded(aboutExpanded ? null : 'about')}
              activeOpacity={0.8}
              accessibilityLabel={aboutExpanded ? 'Collapse app description' : 'Expand app description'}
            >
              <Text style={styles.playSectionTitle}>About this app</Text>
              {aboutExpanded ? (
                <ChevronUp size={16} color={PLAY.textMuted} />
              ) : (
                <ChevronDown size={16} color={PLAY.textMuted} />
              )}
            </TouchableOpacity>
            <Text style={styles.playBodyText} numberOfLines={aboutExpanded ? undefined : 5}>
              {LISTING.fullDescription}
            </Text>
          </View>
        </View>

        <GlassCard variant="cyan" style={styles.card}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Listing Limits</Text>
            <Eye size={16} color={Colors.primary} />
          </View>
          <View style={styles.limitRow}>
            <Type size={14} color={Colors.primary} />
            <Text style={styles.limitText}>Title</Text>
            <Text
              style={[styles.limitCount, LISTING.title.length > TITLE_LIMIT && styles.limitOver]}
            >
              {LISTING.title.length}/{TITLE_LIMIT}
            </Text>
          </View>
          <View style={styles.limitRow}>
            <Type size={14} color={Colors.primary} />
            <Text style={styles.limitText}>Short description</Text>
            <Text
              style={[
                styles.limitCount,
                LISTING.shortDescription.length > SHORT_DESC_LIMIT && styles.limitOver,
              ]}
            >
              {LISTING.shortDescription.length}/{SHORT_DESC_LIMIT}
            </Text>
          </View>
          <View style={styles.limitRow}>
            <ImageIcon size={14} color={Colors.primary} />
            <Text style={styles.limitText}>Phone screenshots</Text>
            <Text
              style={[
                styles.limitCount,
                SCREENSHOTS.length > MAX_SCREENSHOTS && styles.limitOver,
              ]}
            >
              {SCREENSHOTS.length}/{MAX_SCREENSHOTS}
            </Text>
          </View>
        </GlassCard>

        <GlassCard variant="yellow" style={styles.card}>
          <View style={styles.sectionHeader}>
            <AlertTriangle size={16} color={Colors.accent} />
            <Text style={styles.sectionTitle}>Before the next listing update</Text>
          </View>
          <Text style={styles.warningText}>
            These screenshots come from an older build and still show the glossary and
            pronunciation screens, which are removed. Replace them with fresh captures of
            Translate, Dictionary, History, and Settings before the next listing update.
          </Text>
        </GlassCard>
      </ScrollView>

      <PageBottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: {
    padding: 20,
    paddingTop: 60,
  },
  centerWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centered: { alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(0, 255, 136, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(0, 255, 136, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.text,
  },
  headerSubtitle: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  card: { marginBottom: 16 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.text,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  statusText: {
    fontSize: 13,
    color: Colors.textSecondary,
    flex: 1,
  },
  previewCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textMuted,
    marginBottom: 8,
    letterSpacing: 0.3,
  },
  playMock: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: PLAY.bg,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 16,
  },
  playFeatureGraphic: {
    width: '100%',
    aspectRatio: 1024 / 500,
  },
  playHeaderRow: {
    flexDirection: 'row',
    gap: 14,
    padding: 16,
    paddingBottom: 10,
  },
  playIcon: {
    width: 64,
    height: 64,
    borderRadius: 14,
  },
  playTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: PLAY.text,
  },
  playMuted: {
    fontSize: 12,
    color: PLAY.textMuted,
  },
  playChip: {
    fontSize: 10,
    color: PLAY.textMuted,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(232, 234, 237, 0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  playInstallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  playInstallButton: {
    backgroundColor: PLAY.green,
    borderRadius: 8,
    paddingHorizontal: 26,
    paddingVertical: 8,
  },
  playInstallText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  playShortDescription: {
    fontSize: 14,
    color: 'rgba(232, 234, 237, 0.8)',
    lineHeight: 20,
    paddingHorizontal: 16,
    paddingBottom: 14,
  },
  playScreenshotRow: {
    paddingHorizontal: 16,
    gap: 10,
    paddingBottom: 6,
  },
  playScreenshotWrap: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  playScreenshot: {
    width: 130,
    height: 282,
  },
  localeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  localeHeaderText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: PLAY.textMuted,
  },
  localeCount: {
    fontSize: 11,
    color: PLAY.textMuted,
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: 'rgba(1, 135, 95, 0.25)',
    borderWidth: 1,
    borderColor: PLAY.green,
  },
  copyButtonDisabled: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(232, 234, 237, 0.15)',
  },
  copyButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: PLAY.text,
  },
  copyButtonTextDisabled: {
    color: PLAY.textMuted,
  },
  copyNotice: {
    flex: 1,
    fontSize: 11,
    color: '#34A853',
  },
  localeRow: {
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 12,
  },
  localeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: 'rgba(232, 234, 237, 0.2)',
  },
  localeChipActive: {
    backgroundColor: 'rgba(1, 135, 95, 0.25)',
    borderColor: PLAY.green,
  },
  localeChipCode: {
    fontSize: 12,
    fontWeight: '600',
    color: PLAY.textMuted,
  },
  localeChipCodeActive: {
    color: PLAY.text,
  },
  localeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(232, 234, 237, 0.2)',
  },
  localeDotPartial: {
    backgroundColor: '#FBBC04',
  },
  localeDotFull: {
    backgroundColor: '#34A853',
  },
  playCaptionInput: {
    width: 130,
    marginTop: 6,
    marginBottom: 4,
    paddingVertical: 5,
    paddingHorizontal: 8,
    fontSize: 11,
    color: PLAY.text,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  playSection: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  playSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  playSectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PLAY.text,
  },
  playBodyText: {
    fontSize: 13,
    color: 'rgba(232, 234, 237, 0.75)',
    lineHeight: 19,
  },
  limitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
    borderRadius: 12,
    padding: 12,
    marginTop: 8,
  },
  limitText: {
    fontSize: 13,
    color: Colors.textSecondary,
    flex: 1,
  },
  limitCount: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.success,
  },
  limitOver: {
    color: Colors.error,
  },
  warningText: {
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
  lockedTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: Colors.text,
    marginTop: 12,
  },
  lockedText: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 16,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  backText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
});
