import { Check } from 'lucide-react';

import { GlassCard } from '@/components/SiteLayout';
import { HolidayGarland, HolidayTree } from '@/components/HolidayDecorations';
import {
  DECORATION_OPTIONS,
  THEMES,
  isChristmasTheme,
  setDecorations,
  setGreetingEnabled,
  setSplashEnabled,
  setTheme,
  useAppearance,
} from '@/lib/appearance';
import { useUiLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Settings › Appearance: theme picker, and Christmas decorations in season. */
export function AppearanceSettings() {
  const { theme, decorations, inSeason, greeting, splash } = useAppearance();
  const { t } = useUiLanguage();

  return (
    <section aria-labelledby="appearance-heading" className="space-y-3">
      <h2 id="appearance-heading" className="text-[17px] font-semibold">{t('Appearance')}</h2>

      {inSeason && (
        <GlassCard className="overflow-hidden p-0">
          <div className="relative bg-z-bg px-5 pb-5 pt-1 text-z-ink">
            <HolidayGarland className="pointer-events-none -mx-5 block h-7 w-[calc(100%+2.5rem)]" />
            <div className="mt-2 flex items-center gap-3">
              {decorations === 'full' ? <HolidayTree size={36} /> : <HolidayTree size={36} interactive={false} />}
              <div>
                <p className="text-[17px] font-semibold">{t('Merry Christmas')}</p>
                <p className="text-[13px] text-z-ink/70">{t('Decorations stay up until January 6.')}</p>
                {decorations === 'full' && (
                  <p className="text-[12px] text-z-ink/60">{t('Tap the tree to turn the lights off.')}</p>
                )}
              </div>
            </div>
          </div>
          <div role="radiogroup" aria-label={t('Christmas decorations')} className="grid grid-cols-3 gap-1.5 p-2">
            {DECORATION_OPTIONS.map((o) => {
              const active = decorations === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setDecorations(o.id)}
                  className={cn(
                    'min-h-11 rounded-xl px-2 text-[13px] font-semibold transition-all active:scale-[0.97] motion-reduce:active:scale-100',
                    active ? 'bg-z-primary text-z-on-primary' : 'text-z-ink/75 hover:bg-z-ink/[0.05]'
                  )}
                >
                  {t(o.label)}
                </button>
              );
            })}
          </div>
          <div className="border-t border-z-border p-2">
            <FestiveToggle label={t('Greeting card on Translate')} checked={greeting} onChange={setGreetingEnabled} />
            <FestiveToggle label={t('Christmas opening screen')} checked={splash} onChange={setSplashEnabled} />
            <p className="px-3 pb-1 pt-1 text-[12px] text-z-ink/60">{t('Shown from December 1 to January 6.')}</p>
          </div>
        </GlassCard>
      )}

      <GlassCard className="p-2">
        <div role="radiogroup" aria-labelledby="appearance-heading" className="flex flex-col">
          {THEMES.filter((th) => inSeason || !isChristmasTheme(th.id) || th.id === theme).map((th) => {
            const active = theme === th.id;
            return (
              <button
                key={th.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(th.id)}
                className={cn(
                  'flex min-h-14 items-center gap-3.5 rounded-xl px-3 text-left transition-colors active:scale-[0.99] motion-reduce:active:scale-100',
                  active ? 'bg-z-ink/[0.05]' : 'hover:bg-z-ink/[0.03]'
                )}
              >
                <span className="flex h-10 w-10 shrink-0 flex-wrap overflow-hidden rounded-xl border border-z-border" aria-hidden="true">
                  {th.swatches.map((c) => (
                    <span key={c} className="h-1/2 w-1/2" style={{ backgroundColor: c }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{t(th.label)}</span>
                  <span className="block text-[13px] text-z-ink/60">{t(th.subtitle)}</span>
                </span>
                {active && <Check className="h-5 w-5 text-z-hibiscus" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </GlassCard>
      <p className="px-1 text-[15px] text-z-ink/65">
        {t('Saved in this browser. Lights stay steady and snow is off when your device asks for less motion.')}
      </p>
    </section>
  );
}

/** A settings row with a small switch, for the festive extras. */
function FestiveToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-[15px] font-medium transition-colors hover:bg-z-ink/[0.04]"
    >
      {label}
      <span
        aria-hidden="true"
        className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-z-green' : 'bg-z-ink/20')}
      >
        <span
          className={cn(
            'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all motion-reduce:transition-none',
            checked ? 'left-[22px]' : 'left-0.5'
          )}
        />
      </span>
    </button>
  );
}
