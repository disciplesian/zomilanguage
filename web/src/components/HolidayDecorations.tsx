import { useMemo, type CSSProperties } from 'react';
import { X } from 'lucide-react';

import { useUiLanguage } from '@/lib/i18n';

import { setLightsOff, useAppearance } from '@/lib/appearance';

const BULB_COLORS = ['#C8323F', '#D9A441', '#2E8556', '#FFE7B8', '#5E86C9'];

/** Seconds for one on-off blink, as on iPhone and Android. */
const BLINK = 1.65;

/**
 * Colourful chase, as on iPhone and Android: bulbs blink in three groups one
 * after another, and each bulb takes the next colour while it is dark, so the
 * colours travel along the string. Steady under reduced motion (see index.css).
 */
function bulbStyle(i: number): CSSProperties {
  const group = i % 3;
  const blinkDelay = -(group * BLINK) / 3;
  // Colour steps every blink, at the darkest point (about 72% of the blink).
  const colorDelay = blinkDelay + BLINK * 0.72 - (i % BULB_COLORS.length) * BLINK - BLINK * BULB_COLORS.length * 2;
  return {
    color: BULB_COLORS[i % BULB_COLORS.length],
    animationDelay: `${blinkDelay}s, ${colorDelay}s`,
  };
}

/** A garland of lights draped along the top of the page, blinking in colour. */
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
          <ellipse className="z-garland-bulb" style={bulbStyle(i)} cx={0} cy={6} rx={4} ry={6} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

function TreeArt({ size }: { size: number }) {
  const lights: [number, number][] = [
    [11.2, 9.6],
    [13.6, 12.2],
    [9.6, 13.4],
    [12.4, 14.9],
    [15.4, 16.6],
    [8.2, 16.8],
  ];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="z-tree overflow-visible">
      <path className="z-tree-star" d="M12 2.2l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2L8.8 4.5 11 4.2z" fill="#E6B34A" />
      <path d="M12 6.5l5 6h-2.5l4 5H5.5l4-5H7z" fill="#2F7A55" />
      <rect x="10.8" y="17.5" width="2.4" height="3.6" rx="0.6" fill="#8A5A2B" />
      {lights.map(([cx, cy], i) => (
        <circle key={i} className="z-garland-bulb" style={bulbStyle(i)} cx={cx} cy={cy} r="0.85" fill="currentColor" />
      ))}
    </svg>
  );
}

/**
 * A small tree, shown next to the logo. Tapping it turns the room lights off
 * (moonlit Christmas night) and on again; pass interactive={false} for a picture only.
 */
export function HolidayTree({ size = 22, interactive = true }: { size?: number; interactive?: boolean }) {
  const { t } = useUiLanguage();
  const { lightsOff } = useAppearance();
  if (!interactive) return <TreeArt size={size} />;
  return (
    <button
      type="button"
      onClick={() => setLightsOff(!lightsOff)}
      aria-pressed={lightsOff}
      aria-label={t('Christmas tree')}
      title={lightsOff ? t('Turn the lights on') : t('Turn the lights off')}
      className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-xl transition-transform hover:bg-z-ink/[0.05] active:scale-90 motion-reduce:active:scale-100"
    >
      <TreeArt size={size} />
    </button>
  );
}

/** A full moon that rises when the room lights are off. Never takes clicks. */
export function Moonlight() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[55]" aria-hidden="true">
      <div className="z-moon-wash absolute inset-0" />
      <div className="z-moon absolute right-[30%] top-[max(3.5rem,calc(env(safe-area-inset-top)+3rem))] md:right-[22%] md:top-10">
        <div className="z-moon-halo absolute left-1/2 top-1/2 h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full" />
        <svg width="56" height="56" viewBox="0 0 56 56" className="relative">
          <defs>
            <radialGradient id="z-moon-face" cx="38%" cy="36%" r="75%">
              <stop offset="0%" stopColor="#FFFCEF" />
              <stop offset="60%" stopColor="#F4EBCB" />
              <stop offset="100%" stopColor="#E2D6AE" />
            </radialGradient>
          </defs>
          <circle cx="28" cy="28" r="27" fill="url(#z-moon-face)" />
          <g fill="#B9AE8E" opacity="0.32">
            <circle cx="19.4" cy="23.1" r="8.1" />
            <circle cx="33.9" cy="18.8" r="4.9" />
            <circle cx="36.1" cy="32.9" r="7" />
            <circle cx="24.8" cy="37.7" r="4.3" />
            <circle cx="16.7" cy="33.9" r="3.2" />
            <circle cx="29.4" cy="28.5" r="2.7" />
          </g>
        </svg>
      </div>
    </div>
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
