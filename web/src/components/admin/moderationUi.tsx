import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type TokenGetter = () => Promise<string>;

export const inputClass =
  'w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-[#00f0ff]/60';

export const errorText = (e: unknown, fallback: string): string => (e instanceof Error && e.message ? e.message : fallback);

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export const langName = (code: string): string =>
  code === 'zomi' || code === 'ctd' ? 'Zomi' : code === 'english' || code === 'en' ? 'English' : code;

type Tone = 'primary' | 'quiet' | 'danger' | 'success';

const TONES: Record<Tone, string> = {
  primary: 'bg-[#00f0ff] text-[#10131f] hover:bg-[#5cf6ff]',
  success: 'bg-[#00e08a] text-[#10131f] hover:bg-[#3ff0a8]',
  quiet: 'border border-white/15 text-white/75 hover:bg-white/[0.06] hover:text-white',
  danger: 'border border-[#ff5e5e]/40 text-[#ffb3b3] hover:bg-[#ff5e5e]/10',
};

export function Btn({
  children,
  onClick,
  tone = 'primary',
  busy,
  disabled,
  type = 'button',
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: Tone;
  busy?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  title?: string;
}) {
  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled || busy}
      className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[15px] font-semibold transition-colors disabled:opacity-40 ${TONES[tone]}`}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
      {children}
    </button>
  );
}

export function Count({ n, label }: { n: number; label: string }) {
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
        n > 0 ? 'border border-[#ffd000]/40 bg-[#ffd000]/15 text-[#ffe066]' : 'border border-white/10 text-white/45'
      }`}
    >
      {n.toLocaleString()} {label}
    </span>
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-8">
      <Loader2 className="h-6 w-6 animate-spin text-[#00f0ff]" />
    </div>
  );
}

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 rounded-xl border border-[#ff5e5e]/30 bg-[#ff5e5e]/10 p-3 text-[15px] text-[#ffb3b3]">
      {message}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[15px] text-white/45">{children}</p>;
}
