import { useMemo, type CSSProperties } from 'react';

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
