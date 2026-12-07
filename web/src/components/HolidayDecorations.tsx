import { useMemo, type CSSProperties } from 'react';
import { X } from 'lucide-react';

import { useUiLanguage } from '@/lib/i18n';

const BULB_COLORS = ['#D23B45', '#E6B34A', '#2F9E6B', '#4F7BD9', '#E6B34A'];

/** A garland of lights draped along the top of the page. Twinkles; steady under reduced motion. */
export function HolidayGarland({ className }: { className?: string }) {
  const bulbs = 24;
  const width = 1200;
  const sag = 10;
  const points = Array.from({ length: bulbs }, (_, i) => {
    const x = ((i + 0.5) / bulbs) * width;
    const t = ((i + 0.5) % (bulbs / 6)) / (bulbs / 6);
    const y = 6 + Math.sin(t * Math.PI) * sag;
    return { x, y };
  });
  const wire = Array.from({ length: 6 }, (_, i) => {
    const x0 = (i / 6) * width;
    const x1 = ((i + 1) / 6) * width;
    return `M${x0},6 Q${(x0 + x1) / 2},${6 + sag * 2} ${x1},6`;
  }).join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} 34`}
      preserveAspectRatio="none"
      className={className ?? 'pointer-events-none block h-7 w-full'}
      aria-hidden="true"
    >
      <path d={wire} fill="none" stroke="rgb(var(--z-ink) / 0.35)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => (
        <g key={i} transform={`translate(${p.x} ${p.y + 4})`}>
          <rect x={-2.5} y={-3} width={5} height={4} rx={1} fill="rgb(var(--z-ink) / 0.45)" />
          <ellipse
            className="z-garland-bulb"
            style={{ color: BULB_COLORS[i % BULB_COLORS.length], animationDelay: `${(i * 0.37) % 2.4}s` }}
            cx={0}
            cy={6}
            rx={4}
            ry={6}
            fill="currentColor"
          />
        </g>
      ))}
    </svg>
  );
}

/** A small tree, shown next to the logo. */
export function HolidayTree({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.2l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2L8.8 4.5 11 4.2z" fill="#E6B34A" />
      <path d="M12 6.5l5 6h-2.5l4 5H5.5l4-5H7z" fill="#2F7A55" />
      <rect x="10.8" y="17.5" width="2.4" height="3.6" rx="0.6" fill="#8A5A2B" />
      <circle cx="10" cy="12.4" r="0.9" fill="#D23B45" />
      <circle cx="14.2" cy="15" r="0.9" fill="#E6B34A" />
      <circle cx="9.4" cy="16" r="0.9" fill="#E6B34A" />
      <circle cx="13.5" cy="10.6" r="0.8" fill="#D23B45" />
    </svg>
  );
}

// MARK: - Greeting card

/** Seasonal greetings, in English until a fluent reviewer approves the Zomi wording. */
const GREETING_PHRASES = ['Merry Christmas', 'Happy New Year', 'Peace on earth', 'God bless you', 'Joy to the world'];

/**
 * Seasonal card on Translate: a greeting and English phrases that translate into
 * Zomi in one tap. Mirrors ChristmasGreetingCard on iPhone and Android.
 */
export function ChristmasGreetingCard({
  onPick,
  onClose,
}: {
  onPick: (phrase: string) => void;
  onClose: () => void;
}) {
  const { t } = useUiLanguage();
  return (
    <section
      aria-label={t('Merry Christmas')}
      className="relative mb-3 overflow-hidden rounded-[18px] border border-z-border bg-z-card z-card-shadow"
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-z-green" />
      <div className="flex items-start gap-2 py-3.5 pl-5 pr-1">
        <div className="min-w-0 flex-1">
          <h3 className="text-[22px] font-semibold leading-tight text-z-ink">{t('Merry Christmas')}</h3>
          <p className="mt-0.5 text-[13px] leading-snug text-z-ink/65">{t('Tap a greeting to translate it into Zomi.')}</p>
        </div>
        <HolidayTree size={40} />
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Hide greeting card')}
          className="flex h-11 w-11 shrink-0 items-start justify-center rounded-full pt-3 text-z-ink/50 transition-colors hover:bg-z-ink/[0.05]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2 pb-3.5 pl-5 pr-3">
        {GREETING_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => onPick(phrase)}
            className="min-h-9 rounded-full border border-z-green/30 bg-z-green/[0.07] px-3 text-[13px] font-semibold text-z-green transition-all hover:bg-z-green/[0.13] active:scale-[0.97] motion-reduce:active:scale-100"
          >
            {phrase}
          </button>
        ))}
      </div>
    </section>
  );
}

// MARK: - Festive opening screen

/**
 * Short festive opening screen shown once per visit during the season: the
 * wordmark with garland and snow. A tap skips it; still under reduced motion.
 */
export function FestiveSplash({ onDone }: { onDone: () => void }) {
  const { t } = useUiLanguage();
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Zomi Translator"
      onClick={onDone}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onDone();
      }}
      className="fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center bg-z-bg text-z-ink"
    >
      <HolidayGarland className="pointer-events-none absolute inset-x-0 top-0 h-8 w-full" />
      <Snowfall />
      <div className="relative flex flex-col items-center">
        <img src="/zomi-mark.png" alt="" width={96} height={96} className="mb-5 rounded-2xl" />
        <p className="text-[46px] font-black leading-none tracking-[0.12em] text-z-ink">ZOMI</p>
        <p className="mt-1.5 text-[13px] font-semibold tracking-[0.3em] text-z-ink/60">{t('Translator').toUpperCase()}</p>
        <p className="mt-4 text-[15px] italic text-z-gold">{t('Merry Christmas')}</p>
      </div>
    </div>
  );
}

/** Gentle snow over the page. Hidden under reduced motion (see .z-snow-layer in index.css). */
export function Snowfall() {
  const flakes = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => {
        // Deterministic spread so server and client markup match.
        const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
        return {
          left: `${r(1) * 100}%`,
          size: 2 + r(2) * 4,
          duration: 9 + r(3) * 10,
          delay: -r(4) * 18,
          drift: `${(r(5) - 0.5) * 80}px`,
          opacity: 0.5 + r(6) * 0.5,
        };
      }),
    []
  );
  return (
    <div className="z-snow-layer pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden="true">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="z-snowflake"
          style={
            {
              left: f.left,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              '--drift': f.drift,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
