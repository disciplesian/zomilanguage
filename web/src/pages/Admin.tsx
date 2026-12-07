import { useCallback } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  Loader2,
  Users,
  Languages,
  TrendingUp,
  BadgeCheck,
  Lock,
  Trophy,
} from 'lucide-react';

import { SiteLayout, GlassCard } from '@/components/SiteLayout';
import RolesManager from '@/components/admin/RolesManager';
import { SignInPanel } from '@/components/SignInPanel';
import DictionaryManager from '@/components/admin/DictionaryManager';
import UsageDashboard from '@/components/admin/UsageDashboard';
import ProblemReports from '@/components/admin/ProblemReports';
import VerifiedCoverage from '@/components/admin/VerifiedCoverage';
import DocumentLimits from '@/components/admin/DocumentLimits';
import ReviewQueue from '@/components/admin/ReviewQueue';
import FeedbackInbox from '@/components/admin/FeedbackInbox';
import ReportedTranslations from '@/components/admin/ReportedTranslations';
import Announcements from '@/components/admin/Announcements';
import { useAuth } from '@/lib/auth';
import {
  fetchAdminOverview,
  fetchAdminUsers,
  fetchPortalProfile,
  roleCan,
  type AdminOverview,
  type Capability,
  type PortalProfile,
  type PortalUserRecord,
} from '@/lib/portalApi';

const ROLE_TITLES: Record<string, string> = {
  superadmin: 'Super admin',
  admin: 'Administrator',
  editor: 'Editor',
  moderator: 'Moderator',
  viewer: 'Viewer',
};

function StatTile({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5">
      <Icon className={`h-5 w-5 ${tone}`} />
      <p className="mt-3 text-[22px] font-semibold">{value.toLocaleString()}</p>
      <p className="mt-0.5 text-xs font-medium uppercase tracking-wider text-white/40">{label}</p>
    </div>
  );
}

const Admin = () => {
  const { user, isLoading, getAccessToken } = useAuth();

  const token = useCallback(async (): Promise<string> => {
    const value = await getAccessToken();
    if (!value) throw new Error('Your session expired. Please sign in again.');
    return value;
  }, [getAccessToken]);

  const profileQuery = useQuery<PortalProfile>({
    queryKey: ['portal-profile'],
    enabled: Boolean(user),
    queryFn: async () => fetchPortalProfile(await token()),
  });

  const role = profileQuery.data?.role;
  const can = useCallback((cap: Capability): boolean => roleCan(role, cap), [role]);
  const isStaff = can('view');

  const overviewQuery = useQuery<AdminOverview>({
    queryKey: ['admin-overview'],
    enabled: isStaff,
    queryFn: async () => fetchAdminOverview(await token()),
  });

  const usersQuery = useQuery<PortalUserRecord[]>({
    queryKey: ['admin-users'],
    enabled: can('manage'),
    queryFn: async () => fetchAdminUsers(await token()),
  });

  if (isLoading || (user && profileQuery.isLoading)) {
    return (
      <SiteLayout>
        <div className="flex min-h-[60vh] items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#00f0ff]" />
        </div>
      </SiteLayout>
    );
  }

  if (!user) {
    return (
      <SiteLayout>
        <div className="mx-auto w-full max-w-6xl px-5 py-20">
          <SignInPanel
            title="Administrator sign-in"
            message="This area is restricted to portal administrators."
          />
        </div>
      </SiteLayout>
    );
  }

  if (!isStaff) {
    return (
      <SiteLayout>
        <div className="mx-auto w-full max-w-md px-5 py-20">
          <GlassCard className="text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ff5e5e]/30 bg-[#ff5e5e]/10">
              <Lock className="h-6 w-6 text-[#ff8a8a]" />
            </span>
            <h1 className="mt-5 text-xl font-semibold">Staff only</h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-white/55">
              Your account does not have staff access to the admin console.
            </p>
            <Link
              to="/account"
              className="mt-6 inline-flex rounded-xl border border-white/20 px-5 py-2.5 text-[15px] font-semibold text-white/80 hover:border-white/40 hover:text-white"
            >
              Back to my account
            </Link>
          </GlassCard>
        </div>
      </SiteLayout>
    );
  }

  const overview = overviewQuery.data;
  const users = usersQuery.data ?? [];

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-5xl px-5 pb-20 pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">Admin console</h1>
            <p className="mt-1.5 text-[15px] text-white/50">
              Users, verification and translation activity.
            </p>
          </div>
          <span className="rounded-full border border-[#ff4d9e]/40 bg-[#ff4d9e]/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#ff9ecb]">
            {ROLE_TITLES[role ?? ''] ?? 'Staff'}
          </span>
        </div>

        {/* Stats */}
        {overview ? (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile icon={Users} label="Users" value={overview.totalUsers} tone="text-[#00f0ff]" />
            <StatTile
              icon={Languages}
              label="Translations"
              value={overview.totalTranslations}
              tone="text-[#8c5cff]"
            />
            <StatTile
              icon={TrendingUp}
              label="Today"
              value={overview.translationsToday}
              tone="text-[#00ff88]"
            />
            <StatTile
              icon={BadgeCheck}
              label="Verified"
              value={overview.verifiedUsers}
              tone="text-[#63c0ff]"
            />
          </div>
        ) : (
          <GlassCard className="mt-8 flex items-center justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-[#00f0ff]" />
          </GlassCard>
        )}

        {/* Items waiting for action: same routes and audit log as the phone console */}
        {(can('content') || can('moderate')) && <ReviewQueue token={token} canApprove={can('content')} />}
        {(can('content') || can('moderate')) && (
          <ReportedTranslations token={token} canFix={can('content')} canDismiss={can('moderate')} />
        )}
        {can('moderate') && <FeedbackInbox token={token} />}
        <Announcements token={token} canEdit={can('manage')} />

        {can('manage') && profileQuery.data && (
          <RolesManager
            token={token}
            me={profileQuery.data}
            users={users}
            isLoading={usersQuery.isLoading}
            error={usersQuery.error}
          />
        )}

        {/* Dictionary dataset manager */}
        {can('content') && <DictionaryManager token={token} />}

        {/* AI usage, spend estimate & rate-limit alerts */}
        <UsageDashboard token={token} />

        {/* Crashes, errors & slow screens from all apps (aggregate only) */}
        <ProblemReports token={token} />
        <VerifiedCoverage token={token} />
        {can('manage') && <DocumentLimits token={token} />}

        {/* Top translators */}
        {overview && overview.topUsers.length > 0 && (
          <GlassCard className="mt-6">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-[#ffd000]" />
              <h2 className="text-[17px] font-semibold">Top translators</h2>
            </div>
            <div className="mt-4 space-y-2">
              {overview.topUsers.map((entry, index) => (
                <div
                  key={entry.userId}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3"
                >
                  <span className="w-6 text-[15px] font-semibold text-white/35">#{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold">{entry.name ?? entry.email}</p>
                    <p className="truncate text-xs text-white/40">{entry.email}</p>
                  </div>
                  <span className="text-[15px] font-semibold text-[#00f0ff]">
                    {entry.total.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>
        )}

        {/* Recent translations */}
        {overview && overview.recentTranslations.length > 0 && (
          <GlassCard className="mt-6">
            <h2 className="text-[17px] font-semibold">Recent translations</h2>
            <div className="mt-4 space-y-3">
              {overview.recentTranslations.map((log, index) => (
                <div
                  key={`${log.userId}-${log.createdAt}-${index}`}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-white/60">
                      {log.name ?? log.email}
                    </p>
                    <p className="text-xs text-white/35">
                      {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                    </p>
                  </div>
                  <p className="mt-2 line-clamp-2 text-[15px] text-white/80">{log.sourceText}</p>
                  <p className="mt-1 line-clamp-2 text-[15px] text-[#00f0ff]/85">
                    {log.translatedText}
                  </p>
                  <p className="mt-2 text-[12px] uppercase tracking-wider text-white/30">
                    → {log.targetLanguage} · {log.wordCount} words · {log.confidence}%
                  </p>
                </div>
              ))}
            </div>
          </GlassCard>
        )}
      </div>
    </SiteLayout>
  );
};

export default Admin;
