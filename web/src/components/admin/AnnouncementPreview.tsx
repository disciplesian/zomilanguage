import { EyeOff, Lock, X } from 'lucide-react';

import { AnnouncementCard } from '@/components/AnnouncementBanner';
import type { AnnouncementPlatform } from '@/lib/portalApi';

type Device = 'ios' | 'android' | 'web';

const LABELS: Record<Device, string> = { ios: 'iPhone', android: 'Android', web: 'Website' };

/** The phone apps' banner (expo/components/AnnouncementBanner.tsx): icon 36, title 15, body 14. */
function AppCard({ title, body, android }: { title: string; body: string; android: boolean }) {
  return (
    <div
      className={`flex items-start gap-2.5 border border-z-gold/35 bg-z-gold/10 p-3 pr-1 ${
        android ? 'rounded-xl' : 'rounded-2xl'
      }`}
    >
      <img
        src="/icon.png"
        alt=""
        width={30}
        height={30}
        className={`h-[30px] w-[30px] shrink-0 ring-1 ring-z-border ${android ? 'rounded-full' : 'rounded-lg'}`}
      />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-tight text-z-ink">{title}</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-snug text-z-ink/85">{body}</p>
      </div>
      <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-z-ink/70" aria-hidden />
    </div>
  );
}

function Bars() {
  return (
    <div className="mt-3 space-y-2" aria-hidden>
      <div className="h-12 rounded-lg bg-z-card" />
      <div className="h-2.5 w-3/5 rounded-full bg-z-card" />
      <div className="h-2.5 w-4/5 rounded-full bg-z-card" />
    </div>
  );
}

function Phone({ title, body, android }: { title: string; body: string; android: boolean }) {
  return (
    <div
      className={`mx-auto w-full max-w-[240px] overflow-hidden border-[5px] border-z-border bg-z-bg px-2.5 pb-4 ${
        android ? 'rounded-[20px]' : 'rounded-[30px]'
      }`}
    >
      <div className="flex items-center justify-between px-1.5 pt-1.5 text-[12px] font-semibold text-z-ink">
        <span>9:41</span>
        {android ? (
          <span className="h-2 w-2 rounded-full bg-black" />
        ) : (
          <span className="h-4 w-16 rounded-full bg-black" />
        )}
        <span className="tracking-tighter">▮▮▮</span>
      </div>
      <p className={`my-2.5 text-[15px] text-z-ink ${android ? 'ml-1 font-medium' : 'text-center font-semibold'}`}>
        Zomi Translator
      </p>
      <AppCard title={title} body={body} android={android} />
      <Bars />
    </div>
  );
}

function Browser({ title, body }: { title: string; body: string }) {
  return (
    <div className="w-full overflow-hidden rounded-xl border border-z-border bg-z-card">
      <div className="flex items-center gap-2 bg-z-card px-2.5 py-2">
        <span className="h-2 w-2 rounded-full bg-[#ff5f57]" />
        <span className="h-2 w-2 rounded-full bg-[#febc2e]" />
        <span className="h-2 w-2 rounded-full bg-[#28c840]" />
        <span className="ml-1 flex min-w-0 flex-1 items-center gap-1 rounded-md bg-z-card px-2 py-0.5 text-[12px] text-z-ink/60">
          <Lock className="h-2.5 w-2.5" aria-hidden /> zomitranslator.com
        </span>
      </div>
      <div className="p-2.5">
        <div className="mb-2.5 flex items-center gap-1.5">
          <img src="/icon.png" alt="" width={16} height={16} className="h-4 w-4 rounded" />
          <span className="text-[12px] font-semibold text-z-ink">Zomi Translator</span>
        </div>
        <div className="origin-top-left">
          <AnnouncementCard title={title} body={body} className="!px-3 !py-2.5 [&_p]:!text-xs" />
        </div>
        <Bars />
      </div>
    </div>
  );
}

/**
 * Live preview of an announcement on iPhone, Android and the website while
 * it's written. Platforms it isn't sent to are dimmed and marked.
 */
export function AnnouncementPreview({
  title,
  body,
  platform,
}: {
  title: string;
  body: string;
  platform: AnnouncementPlatform;
}) {
  const t = title.trim() || 'Your title';
  const b = body.trim() || 'Your message appears here.';
  const devices: Device[] = ['ios', 'android', 'web'];

  return (
    <div className="mt-4">
      <p className="text-xs text-z-ink/65">Preview</p>
      <div className="mt-1 grid gap-3 rounded-xl bg-black/25 p-3 sm:grid-cols-3">
        {devices.map((d) => {
          const shown = platform === 'all' || platform === d;
          return (
            <figure key={d} className="relative flex flex-col items-center gap-2">
              <div className={`w-full transition-opacity ${shown ? '' : 'opacity-25'}`} aria-hidden={!shown}>
                {d === 'web' ? <Browser title={t} body={b} /> : <Phone title={t} body={b} android={d === 'android'} />}
              </div>
              {!shown ? (
                <span className="absolute top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-full border border-z-border bg-z-card/95 px-3 py-1.5 text-xs font-semibold text-z-ink">
                  <EyeOff className="h-3.5 w-3.5" aria-hidden /> Not shown on {LABELS[d]}
                </span>
              ) : null}
              <figcaption className={`text-xs font-medium ${shown ? 'text-z-ink/75' : 'text-z-ink/55'}`}>
                {LABELS[d]}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
