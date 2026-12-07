import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, CircleHelp, Download, Hand, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { isVerifiedWord } from '@/lib/dictionary';
import { sendTranslationSuggestion } from '@/lib/portalApi';

export type ConfidenceLevel = 'verified' | 'highChecked' | 'high' | 'medium' | 'low' | 'saved';

const LEVELS: Record<ConfidenceLevel, { title: string; color: string; Icon: typeof CheckCircle2 }> = {
  verified: { title: 'Verified · from the Zomi dictionary', color: 'rgb(var(--z-green))', Icon: CheckCircle2 },
  highChecked: { title: 'High confidence · checked with the Zomi dictionary', color: 'rgb(var(--z-green))', Icon: CheckCircle2 },
  high: { title: 'High confidence', color: 'rgb(var(--z-green))', Icon: CheckCircle2 },
  medium: { title: 'Medium confidence', color: 'rgb(var(--z-gold))', Icon: CircleHelp },
  low: { title: 'Low confidence', color: 'rgb(var(--z-danger))', Icon: AlertTriangle },
  saved: { title: 'Saved on this device', color: 'rgb(var(--z-ink) / 0.65)', Icon: Download },
};

/** The same rules as the phone apps: verified, saved, or by the AI's score and the Zomi check. */
export function confidenceLevelFor(input: {
  isVerified: boolean;
  isSaved: boolean;
  confidence: number | null;
  needsReview: boolean;
  verifiedSourceWords: number;
}): ConfidenceLevel | null {
  if (input.isVerified) return 'verified';
  if (input.isSaved) return 'saved';
  if (input.confidence === null) return null;
  if (input.needsReview || input.confidence < 65) return 'low';
  if (input.confidence >= 85) return input.verifiedSourceWords > 0 ? 'highChecked' : 'high';
  return 'medium';
}

export function ConfidencePill({ level, t }: { level: ConfidenceLevel; t: (s: string) => string }) {
  const { title, color, Icon } = LEVELS[level];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium"
      style={{ color, backgroundColor: `color-mix(in srgb, ${color} 12%, transparent)` }}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {t(title)}
    </span>
  );
}

/** Words of the result found in the verified dictionary, once each. */
export function verifiedWordsIn(text: string, zomi: boolean): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const core = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!core || !isVerifiedWord(core, zomi)) continue;
    const key = core.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(core);
  }
  return out;
}

/** The result with verified words underlined in green; each opens its dictionary entry. */
export function UnderlinedResult({ text, zomi, onWord }: { text: string; zomi: boolean; onWord: (word: string) => void }) {
  const tokens = text.split(/(\s+)/);
  return (
    <p className="whitespace-pre-wrap text-[20px] leading-relaxed text-z-ink">
      {tokens.map((token, i) => {
        const m = token.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su);
        const core = m?.[2] ?? '';
        if (!m || !core || !isVerifiedWord(core, zomi)) return <span key={i}>{token}</span>;
        return (
          <span key={i}>
            {m[1]}
            <button
              type="button"
              onClick={() => onWord(core)}
              className="rounded-sm underline decoration-[rgb(var(--z-green))] decoration-2 underline-offset-4 hover:bg-[rgb(var(--z-green)/0.1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--z-green))]"
              aria-label={`${core}: open in the dictionary`}
            >
              {core}
            </button>
            {m[3]}
          </span>
        );
      })}
    </p>
  );
}

export function VerifiedWordsLine({ count, t }: { count: number; t: (s: string) => string }) {
  if (count <= 0) return null;
  const label = count === 1 ? t('1 verified word') : t('%d verified words').replace('%d', String(count));
  return (
    <p className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: 'rgb(var(--z-green))' }} title={t('Underlined words open in the dictionary')}>
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </p>
  );
}

export function LowConfidenceNote({ t }: { t: (s: string) => string }) {
  return (
    <div className="mt-3 flex items-start gap-2.5 rounded-xl px-3 py-3" style={{ backgroundColor: 'rgb(var(--z-gold) / 0.12)' }}>
      <Hand className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'rgb(var(--z-gold))' }} aria-hidden="true" />
      <p className="text-[13px] leading-snug text-z-ink/85">
        {t('This one may not be exact. Please double-check it with a fluent speaker, or suggest a better translation below.')}
      </p>
    </div>
  );
}

export function OtherWaysList({ alternatives, onPick, t }: { alternatives: string[]; onPick: (index: number) => void; t: (s: string) => string }) {
  return (
    <div className="mt-4">
      <h3 className="mb-2 text-[17px] font-semibold text-z-ink">{t('Other ways to say it')}</h3>
      <ul className="overflow-hidden rounded-[14px] border border-z-border bg-z-card">
        {alternatives.map((alt, i) => (
          <li key={`${alt}-${i}`} className={i > 0 ? 'border-t border-z-border' : ''}>
            <button
              type="button"
              onClick={() => onPick(i)}
              title={t('Use this translation')}
              className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2.5 text-left text-[15px] text-z-ink transition-colors hover:bg-z-ink/[0.04] active:bg-z-ink/[0.07]"
            >
              <span className="flex-1">{alt}</span>
              <ChevronRight className="h-4 w-4 text-z-ink/50" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Suggest a better translation": the same review queue as the phone apps. */
export function SuggestTranslationDialog({
  open,
  onOpenChange,
  sourceText,
  translatedText,
  sourceLang,
  targetLang,
  getToken,
  anonymousId,
  t,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  getToken: () => Promise<string | null>;
  anonymousId: () => string;
  t: (s: string) => string;
}) {
  const [better, setBetter] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const close = (next: boolean) => {
    if (!next) {
      setBetter('');
      setNote('');
    }
    onOpenChange(next);
  };

  const send = async () => {
    if (!better.trim() && !note.trim()) return;
    setSending(true);
    try {
      const token = await getToken().catch(() => null);
      await sendTranslationSuggestion({ sourceText, translatedText, sourceLang, targetLang, better, note, token, anonymousId: anonymousId() });
      toast.success(t('Thank you!'), { description: t('An editor checks every suggestion before anything changes.') });
      close(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send your suggestion. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Suggest a better translation')}</DialogTitle>
          <DialogDescription>{t('An editor checks every suggestion before anything changes.')}</DialogDescription>
        </DialogHeader>
        <div className="rounded-[14px] border border-z-border bg-z-ink/[0.03] p-3.5 text-[15px]">
          <p className="text-z-ink/70">{sourceText}</p>
          <p className="mt-1.5 font-medium text-z-ink">{translatedText}</p>
        </div>
        <label className="block text-[13px] font-medium text-z-ink/80">
          {t('Better translation')}
          <textarea
            value={better}
            onChange={(e) => setBetter(e.target.value.slice(0, 400))}
            rows={2}
            className="mt-1.5 w-full rounded-xl border border-z-border bg-transparent px-3 py-2 text-[15px] text-z-ink focus:outline-none focus:ring-2 focus:ring-z-primary/40"
          />
        </label>
        <label className="block text-[13px] font-medium text-z-ink/80">
          {t('Note (optional)')}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            rows={2}
            className="mt-1.5 w-full rounded-xl border border-z-border bg-transparent px-3 py-2 text-[15px] text-z-ink focus:outline-none focus:ring-2 focus:ring-z-primary/40"
          />
        </label>
        <button
          type="button"
          disabled={sending || (!better.trim() && !note.trim())}
          onClick={() => void send()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-z-primary px-5 text-[15px] font-semibold text-z-on-primary transition-transform active:scale-95 disabled:opacity-50"
        >
          {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {t('Send')}
        </button>
      </DialogContent>
    </Dialog>
  );
}
