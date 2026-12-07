import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type TokenGetter = () => Promise<string>;

export const inputClass =
  'w-full rounded-lg border border-z-border bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-z-primary/60';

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
  primary: 'bg-z-primary text-z-on-primary hover:bg-z-primary',
  success: 'bg-z-green text-z-on-color hover:bg-z-green',
  quiet: 'border border-z-border text-z-ink/75 hover:bg-z-ink/[0.04] hover:text-z-ink',
  danger: 'border border-z-danger/40 text-z-danger hover:bg-z-danger/10',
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
        n > 0 ? 'border border-z-gold/40 bg-z-gold/15 text-z-gold' : 'border border-z-border text-z-ink/60'
      }`}
    >
      {n.toLocaleString()} {label}
    </span>
  );
}

export function Loading() {
  return (
    <div className="flex justify-center py-8">
      <Loader2 className="h-6 w-6 animate-spin text-z-primary" />
    </div>
  );
}

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 rounded-xl border border-z-danger/30 bg-z-danger/10 p-3 text-[15px] text-z-danger">
      {message}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="mt-4 text-[15px] text-z-ink/60">{children}</p>;
}
