import { useState } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BadgeCheck,
  Check,
  Copy,
  Link2,
} from 'lucide-react';

import { SiteLayout, PageHeader, GlassCard } from '@/components/SiteLayout';
import { API_BASE_URL } from '@/lib/config';

interface SharedTranslation {
  shareId: string;
  sourceText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
  confidence: number;
  model: string | null;
  createdAt: string;
}

/** Display name for a language code ('zomi', 'english', or any other code). */
function languageLabel(code: string): string {
  if (code === 'zomi') return 'Zomi';
  if (code === 'english') return 'English';
  return code
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

async function fetchSharedTranslation(id: string): Promise<SharedTranslation> {
  const res = await fetch(`${API_BASE_URL}/api/share/${encodeURIComponent(id)}`);
  if (!res.ok) {
    if (res.status === 404) throw new Error('not_found');
    throw new Error('fetch_failed');
  }
  return (await res.json()) as SharedTranslation;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      className="inline-flex items-center gap-1.5 rounded-lg border border-z-border bg-z-card px-2.5 py-1.5 text-xs font-medium text-z-ink/70 transition hover:border-z-primary/40 hover:text-z-ink"
    >
      {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

function TranslationPanel({
  language,
  text,
  confidence,
}: {
  language: string;
  text: string;
  confidence?: number;
}) {
  return (
    <div className="rounded-xl border border-z-border bg-z-card p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-z-primary">
            {language}
          </span>
          {confidence !== undefined && confidence > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-z-tertiary/10 px-2 py-0.5 text-[12px] font-medium text-z-tertiary">
              <BadgeCheck size={12} />
              Official · {confidence}% confidence
            </span>
          )}
        </div>
        <CopyButton text={text} label={`${language} text`} />
      </div>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-z-ink/90">{text}</p>
    </div>
  );
}

const SharedTranslation = () => {
  const { id = '' } = useParams({ strict: false }) as { id?: string };
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['shared-translation', id],
    queryFn: () => fetchSharedTranslation(id),
    enabled: id.length > 0,
    retry: 0,
  });

  const [copiedLink, setCopiedLink] = useState(false);
  const shareUrl = typeof window !== 'undefined' ? window.location.href : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      return;
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <SiteLayout>
      <PageHeader
        eyebrow="Shared Translation"
        title="Zomi Translation"
        subtitle="Shared with you via Zomi Translator"
      />

      <div className="mx-auto w-full max-w-3xl px-5 pb-20">
        {isLoading && (
          <GlassCard>
            <div className="flex items-center gap-3 text-[15px] text-z-ink/60">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-z-primary/70 border-t-transparent" />
              Loading translation…
            </div>
          </GlassCard>
        )}

        {isError && (
          <GlassCard>
            <p className="text-[15px] text-z-ink/70">
              {error instanceof Error && error.message === 'not_found'
                ? 'This shared translation could not be found. The link may have expired or been mistyped.'
                : 'We could not load this shared translation right now. Please check your connection and try again.'}
            </p>
            <Link
              to="/translate"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-z-primary px-4 py-2 text-[15px] font-semibold text-z-on-primary transition hover:bg-z-primary/90"
            >
              Translate your own text
            </Link>
          </GlassCard>
        )}

        {data && (
          <GlassCard>
            <div className="space-y-4">
              <TranslationPanel
                language={languageLabel(data.sourceLanguage)}
                text={data.sourceText}
              />

              <div className="flex items-center gap-3 text-z-ink/55">
                <span className="h-px flex-1 bg-z-ink/[0.05]" />
                <ArrowLeftRight size={16} />
                <span className="h-px flex-1 bg-z-ink/[0.05]" />
              </div>

              <TranslationPanel
                language={languageLabel(data.targetLanguage)}
                text={data.translatedText}
                confidence={data.confidence}
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-z-border pt-5">
              <button
                type="button"
                onClick={copyLink}
                className="inline-flex items-center gap-2 rounded-lg border border-z-border bg-z-card px-3.5 py-2 text-[15px] font-medium text-z-ink/80 transition hover:border-z-primary/40 hover:text-z-ink"
              >
                {copiedLink ? (
                  <Check size={15} className="text-emerald-400" />
                ) : (
                  <Link2 size={15} />
                )}
                {copiedLink ? 'Link copied' : 'Copy link'}
              </button>
              <Link
                to="/translate"
                className="ml-auto inline-flex items-center gap-2 rounded-lg bg-z-primary px-4 py-2 text-[15px] font-semibold text-z-on-primary transition hover:bg-z-primary/90"
              >
                Translate your own text
              </Link>
            </div>

            <p className="mt-4 text-xs text-z-ink/55">
              Translated with Zomi Translator ·{' '}
              <Link to="/privacy" className="underline decoration-z-ink/20 hover:text-z-ink/60">
                Privacy Policy
              </Link>
            </p>
          </GlassCard>
        )}
      </div>
    </SiteLayout>
  );
};

export default SharedTranslation;
