import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, LayoutDashboard, Shield } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import PageBottomNav, { PAGE_BOTTOM_NAV_SPACING } from '@/components/PageBottomNav';
import Colors from '@/constants/colors';
import { useAuth } from '@/contexts/AuthContext';
import { fetchPortalProfile, roleCan, type Capability } from '@/lib/portal';
import { ActionButton, tapFeedback, ui } from '@/components/admin/adminUi';
import OverviewSection, { type AdminSectionId } from '@/components/admin/OverviewSection';
import MissingWordsSection from '@/components/admin/MissingWordsSection';
import UsersSection, { ROLE_LABELS } from '@/components/admin/UsersSection';
import BlockingSection from '@/components/admin/BlockingSection';
import DocumentLimitsSection from '@/components/admin/DocumentLimitsSection';
import ReviewSection from '@/components/admin/ReviewSection';
import FeedbackSection from '@/components/admin/FeedbackSection';
import ReportsSection from '@/components/admin/ReportsSection';
import AnnouncementsSection from '@/components/admin/AnnouncementsSection';
import StaffAlertsCard from '@/components/admin/StaffAlertsCard';

const WEBSITE_ADMIN_URL = 'https://zomilanguage.rork.app/admin';

/** A section shows when the role has any one of its capabilities. */
const SECTIONS: { id: AdminSectionId; label: string; caps: Capability[] }[] = [
  { id: 'overview', label: 'Overview', caps: ['view'] },
  { id: 'review', label: 'Review queue', caps: ['content', 'moderate'] },
  { id: 'missing', label: 'Missing words', caps: ['content'] },
  { id: 'feedback', label: 'Feedback', caps: ['moderate'] },
  { id: 'reports', label: 'Reports', caps: ['content', 'moderate'] },
  { id: 'announcements', label: 'Announcements', caps: ['view'] },
  { id: 'users', label: 'People and roles', caps: ['manage'] },
  { id: 'blocking', label: 'Blocking', caps: ['moderate'] },
  { id: 'documents', label: 'Documents', caps: ['manage'] },
];

const BACKGROUND = ['#2A2F45', '#363D5A', '#323854', '#2A2F45'] as const;

/**
 * Admin console on the phone, under Profile. Staff only; each section shows
 * only when the role allows it. Uses the same server routes as the website,
 * which re-check every permission and record each change in the audit log.
 */
export default function AdminConsoleScreen() {
  const { user, getAccessToken } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const [section, setSection] = useState<AdminSectionId>('overview');
  const [refreshing, setRefreshing] = useState(false);

  const getToken = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) throw new Error('Your session expired. Please sign in again.');
    return token;
  }, [getAccessToken]);

  const profileQuery = useQuery({
    queryKey: ['portal-profile', user?.id],
    queryFn: async () => fetchPortalProfile(await getToken()),
    enabled: !!user,
    staleTime: 30_000,
    retry: 1,
  });

  const profile = profileQuery.data;
  const role = profile?.role ?? 'user';
  const visible = useMemo(() => SECTIONS.filter((s) => s.caps.some((cap) => roleCan(role, cap))), [role]);
  const canOpen = useCallback((id: AdminSectionId) => visible.some((s) => s.id === id), [visible]);
  const active = canOpen(section) ? section : 'overview';

  const onRefresh = async () => {
    setRefreshing(true);
    await qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('admin-') || q.queryKey[0] === 'portal-profile' });
    setRefreshing(false);
  };

  if (!user || profileQuery.isLoading) {
    return (
      <View style={styles.container}>
        <LinearGradient colors={BACKGROUND} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
        <View style={styles.center}>
          {user ? (
            <ActivityIndicator size="large" color={Colors.primary} />
          ) : (
            <Text style={ui.body}>Sign in from Profile to open the admin console.</Text>
          )}
        </View>
        <PageBottomNav />
      </View>
    );
  }

  if (!roleCan(role, 'view')) {
    return (
      <View style={styles.container}>
        <LinearGradient colors={BACKGROUND} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}>
          <GlassCard variant="pink" glow style={ui.card}>
            <View style={styles.lockWrap}>
              <Shield size={32} color={Colors.secondary} />
              <Text style={styles.lockTitle}>Staff only</Text>
              <Text style={[ui.body, { textAlign: 'center' }]}>
                {profileQuery.error
                  ? 'Could not check your account. Pull down to try again.'
                  : 'The admin console is for the Zomi Translator team.'}
              </Text>
              <ActionButton
                label="Go back"
                tone="quiet"
                icon={<ArrowLeft size={18} color={Colors.text} />}
                onPress={() => router.back()}
              />
            </View>
          </GlassCard>
        </ScrollView>
        <PageBottomNav />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={BACKGROUND} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFillObject} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: PAGE_BOTTOM_NAV_SPACING }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        <View style={styles.inner}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <LayoutDashboard size={22} color={Colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
                Admin console
              </Text>
              <Text style={ui.label} numberOfLines={1}>
                {ROLE_LABELS[role]} · {profile?.email}
              </Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabs}
            style={styles.tabsScroll}
            accessibilityRole="tablist"
          >
            {visible.map((s) => {
              const on = s.id === active;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    tapFeedback();
                    setSection(s.id);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`admin-tab-${s.id}`}
                  style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && { opacity: 0.8 }]}
                >
                  <Text style={[styles.tabText, on && styles.tabTextOn]} maxFontSizeMultiplier={1.3}>
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {active === 'overview' ? <OverviewSection getToken={getToken} canOpen={canOpen} onOpen={setSection} /> : null}
          {active === 'review' ? <ReviewSection getToken={getToken} canApprove={roleCan(role, 'content')} /> : null}
          {active === 'missing' ? <MissingWordsSection getToken={getToken} /> : null}
          {active === 'feedback' ? <FeedbackSection getToken={getToken} /> : null}
          {active === 'reports' ? <ReportsSection
              getToken={getToken}
              canFix={roleCan(role, 'content')}
              canDismiss={roleCan(role, 'moderate')}
            /> : null}
          {active === 'announcements' ? (
            <AnnouncementsSection getToken={getToken} canEdit={roleCan(role, 'manage')} />
          ) : null}
          {active === 'users' ? (
            <UsersSection getToken={getToken} myRole={role} myUserId={profile?.userId ?? ''} />
          ) : null}
          {active === 'blocking' ? <BlockingSection getToken={getToken} /> : null}
          {active === 'documents' ? <DocumentLimitsSection getToken={getToken} /> : null}

          <StaffAlertsCard getToken={getToken} />

          <GlassCard variant="default" style={ui.card}>
            <Text style={[ui.sectionTitle, { marginBottom: 6 }]}>More on the website</Text>
            <Text style={[ui.body, { marginBottom: 12 }]}>
              Bulk dictionary import and export, detailed analytics, the audit log and backups need a bigger screen.
            </Text>
            <ActionButton
              label="Open website console"
              tone="quiet"
              icon={<ExternalLink size={18} color={Colors.text} />}
              onPress={() => void Linking.openURL(WEBSITE_ADMIN_URL)}
            />
          </GlassCard>
        </View>
      </ScrollView>
      <PageBottomNav />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  scroll: { paddingHorizontal: 16, paddingTop: 60 },
  inner: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(0,240,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(0,240,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 22, fontWeight: '600', color: Colors.text },
  tabsScroll: { marginHorizontal: -16, marginBottom: 16 },
  tabs: { gap: 8, paddingHorizontal: 16 },
  tab: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  tabOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontSize: 15, fontWeight: '500', color: Colors.textSecondary },
  tabTextOn: { color: Colors.background, fontWeight: '600' },
  lockWrap: { alignItems: 'center', gap: 12, paddingVertical: 8 },
  lockTitle: { fontSize: 22, fontWeight: '600', color: Colors.text },
});
