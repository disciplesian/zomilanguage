import { type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation, type LinkProps } from '@tanstack/react-router';
import { Languages, BookOpen, GraduationCap, History, Settings, BadgeCheck, UserRound } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useUiLanguage } from '@/lib/i18n';
import { AnnouncementBanner } from '@/components/AnnouncementBanner';
import { FestiveSplash, HolidayGarland, HolidayTree, Moonlight, Snowfall } from '@/components/HolidayDecorations';
import { useAppearance } from '@/lib/appearance';

interface NavItem {
  to: LinkProps['to'];
  label: string;
  icon: typeof Languages;
  match: (path: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Translate', icon: Languages, match: (p) => p === '/' || p.startsWith('/translate') || p.startsWith('/scan') },
  { to: '/dictionary', label: 'Dictionary', icon: BookOpen, match: (p) => p.startsWith('/dictionary') },
  { to: '/learn', label: 'Learn', icon: GraduationCap, match: (p) => p.startsWith('/learn') },
  { to: '/history', label: 'History', icon: History, match: (p) => p.startsWith('/history') },
  {
    to: '/settings',
    label: 'Settings',
    icon: Settings,
    match: (p) =>
      ['/settings', '/about', '/privacy', '/terms', '/support', '/privacy-choices', '/admin', '/account'].some((r) =>
        p.startsWith(r)
      ),
  },
];

/**
 * App shell shared by every page — the same design and structure as the
 * mobile apps: bottom tabs on phones, a sidebar on tablets and desktops.
 */
export function SiteLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { t } = useUiLanguage();
  const { decorations, inSeason, splash, moonlit } = useAppearance();
  const lights = decorations !== 'off';
  const full = decorations === 'full';

  // Festive opening screen: once per visit, in season, when it is switched on.
  const [showSplash, setShowSplash] = useState(false);
  useEffect(() => {
    if (!inSeason || !splash || decorations === 'off') return;
    try {
      if (sessionStorage.getItem('zomi.festive-splash')) return;
      sessionStorage.setItem('zomi.festive-splash', '1');
    } catch {
      // Private mode: show it anyway, once per mount.
    }
    const showTimer = window.setTimeout(() => setShowSplash(true), 50);
    const hideTimer = window.setTimeout(() => setShowSplash(false), 1750);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
    };
  }, [inSeason, splash, decorations]);

  const brand = (compact: boolean) => (
    <div className={cn('flex items-center gap-1', compact ? 'w-full' : 'mb-7 px-2')}>
      <Link to="/" className="flex min-w-0 items-center gap-3" aria-label="Zomi Translator home">
        <img src="/zomi-mark.png" alt="" width={40} height={40} className={cn('rounded-[10px] object-cover', compact ? 'h-9 w-9' : 'h-10 w-10')} />
        <span className="leading-tight">
          <span className="block text-[15px] font-semibold tracking-tight text-z-ink">Zomi Translator</span>
          <span className="block text-[12px] text-z-ink/60">Zomi ⇄ English</span>
        </span>
      </Link>
      {/* Tapping the tree turns the room lights off and on. */}
      {full && (
        <span className={compact ? 'ml-auto' : '-my-2'}>
          <HolidayTree size={compact ? 26 : 22} />
        </span>
      )}
    </div>
  );

  return (
    <div className="relative min-h-[100dvh] overflow-x-hidden bg-z-bg text-z-ink">
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-z-bg via-z-bg to-z-bg2" />
      {full && <Snowfall />}
      {moonlit && !showSplash && <Moonlight />}
      {showSplash && <FestiveSplash onDone={() => setShowSplash(false)} />}

      <div className="relative flex min-h-[100dvh]">
        {/* Sidebar: tablets and desktops */}
        <aside className="sticky top-0 hidden h-[100dvh] w-64 shrink-0 flex-col border-r border-z-border bg-z-card px-4 py-6 md:flex">
          {brand(false)}
          <nav className="flex flex-col gap-1" aria-label="Main">
            {NAV_ITEMS.map((item) => {
              const active = item.match(location.pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition-colors active:scale-[0.98] motion-reduce:active:scale-100',
                    active ? 'bg-z-primary text-z-on-primary' : 'text-z-ink/75 hover:bg-z-ink/[0.05] hover:text-z-ink'
                  )}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {t(item.label)}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto space-y-1 px-2 text-[13px] text-z-ink/60">
            <Link to="/support" className="block py-1 hover:text-z-ink">{t('Help & Support')}</Link>
            <Link to="/privacy" className="block py-1 hover:text-z-ink">{t('Privacy Policy')}</Link>
            <Link to="/terms" className="block py-1 hover:text-z-ink">{t('Terms of Service')}</Link>
            <p className="pt-2 text-z-ink/55">© {new Date().getFullYear()} Zomi Translator</p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Compact header: phones */}
          <header className="sticky top-0 z-40 border-b border-z-border bg-z-bg/90 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md md:hidden">
            <div className="flex items-center gap-3 px-4 pb-3">{brand(true)}</div>
            {lights && <HolidayGarland className="pointer-events-none -mb-3 block h-6 w-full" />}
          </header>
          {lights && (
            <div className="sticky top-0 z-30 hidden md:block">
              <HolidayGarland />
            </div>
          )}

          <main
            key={location.pathname}
            className="flex-1 animate-in fade-in duration-300 pb-[calc(5.5rem+env(safe-area-inset-bottom))] motion-reduce:animate-none md:pb-10"
          >
            <AnnouncementBanner />
            {children}
          </main>
        </div>
      </div>

      {/* Bottom tabs: phones */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-z-border bg-z-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = item.match(location.pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-[3.5rem] flex-col items-center justify-center gap-1 text-[12px] font-semibold transition-colors',
                  active ? 'text-z-hibiscus' : 'text-z-ink/60'
                )}
              >
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                {t(item.label)}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** Page heading used across the info pages. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-5 pt-6 sm:px-6 md:pt-10">
      {eyebrow && (
        <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-z-primary">{eyebrow}</p>
      )}
      <h1 className="text-[22px] font-semibold tracking-tight sm:text-[22px]">{title}</h1>
      {subtitle && <p className="mt-2 text-base leading-relaxed text-z-ink/75">{subtitle}</p>}
    </div>
  );
}

/** Card surface: solid, with a hairline border and a soft shadow on light themes. */
export function GlassCard({
  children,
  className,
  tint,
}: {
  children: ReactNode;
  className?: string;
  tint?: 'cyan' | 'purple' | 'green' | 'pink' | 'yellow';
}) {
  const tints: Record<string, string> = {
    cyan: 'border-z-primary/25 bg-z-card',
    purple: 'border-z-tertiary/25 bg-z-card',
    green: 'border-z-green/30 bg-z-green/[0.06]',
    pink: 'border-z-hibiscus/30 bg-z-hibiscus/[0.05]',
    yellow: 'border-z-gold/35 bg-z-gold/[0.07]',
  };
  return (
    <div className={cn('z-card-shadow rounded-[20px] border p-5', tint ? tints[tint] : 'border-z-border bg-z-card', className)}>
      {children}
    </div>
  );
}

/** Role badge for the admin screens. */
export function RoleBadge({ role, verified }: { role: string; verified: boolean }) {
  const styles: Record<string, string> = {
    superadmin: 'border-z-gold/45 bg-z-gold/15 text-z-gold',
    admin: 'border-z-hibiscus/40 bg-z-hibiscus/15 text-z-hibiscus',
    editor: 'border-z-primary/40 bg-z-primary/12 text-z-primary',
    moderator: 'border-z-tertiary/40 bg-z-tertiary/15 text-z-tertiary',
    viewer: 'border-z-green/35 bg-z-green/10 text-z-green',
    user: 'border-z-border bg-z-ink/[0.04] text-z-ink/80',
  };
  const labels: Record<string, string> = {
    superadmin: 'Super admin',
    admin: 'Admin',
    editor: 'Editor',
    moderator: 'Moderator',
    viewer: 'Viewer',
    user: 'User',
  };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={cn(
          'rounded-full border px-2.5 py-0.5 text-[12px] font-semibold uppercase tracking-wide',
          styles[role] ?? styles.user
        )}
      >
        {labels[role] ?? role}
      </span>
      {verified && (
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-z-tertiary/40 bg-z-tertiary/15" title="Verified">
          <BadgeCheck className="h-3 w-3 text-z-tertiary" />
        </span>
      )}
    </span>
  );
}

export { UserRound };
