import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowLeftRight, BookOpen, Camera, Check, Copy, ImagePlus, RotateCcw, Sparkles, Type } from 'lucide-react';
import { toast } from 'sonner';

import { SiteLayout, GlassCard } from '@/components/SiteLayout';
import { useAuth } from '@/lib/auth';
import { getAnonymousId } from '@/lib/anonymousId';
import { instantTranslation } from '@/lib/dictionary';
import { readPhotoText, streamTranslation } from '@/lib/portalApi';
import { useUiLanguage } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type ScanMode = 'smart' | 'text' | 'dictionary';
type Lang = 'zomi' | 'english';
type Badge = 'verified' | 'ai' | 'none';

interface LineResult {
  source: string;
  text: string;
  badge: Badge;
  status: 'pending' | 'done' | 'error';
}

const MODES: { id: ScanMode; label: string; hint: string; icon: typeof Sparkles }[] = [
  { id: 'smart', label: 'Smart', hint: 'Words use the dictionary; sentences are translated in full.', icon: Sparkles },
  { id: 'text', label: 'Text', hint: 'Translates every line in full, in the original order.', icon: Type },
  { id: 'dictionary', label: 'Dictionary', hint: 'Tap any word for its dictionary meaning. No AI is used.', icon: BookOpen },
];
const MODE_KEY = 'zomi.scanMode';
const MAX_LINES = 30;

/** Shrinks a photo to at most 1600 px on its long side, as JPEG, so uploads stay small. */
async function preparePhoto(file: File): Promise<{ mimeType: string; data: string; url: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('unreadable'));
      el.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    return { mimeType: 'image/jpeg', data: dataUrl.slice(dataUrl.indexOf(',') + 1), url };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Couldn't open that photo. Use a JPEG, PNG or WebP photo.");
  }
}

function isShort(line: string): boolean {
  return line.trim().split(/\s+/).length <= 3 && !/[.!?;:]/.test(line);
}

const ScanPage = () => {
  const { t } = useUiLanguage();
  const { user, getAccessToken } = useAuth();
  const [mode, setMode] = useState<ScanMode>('smart');
  const [from, setFrom] = useState<Lang>('zomi');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [reading, setReading] = useState<boolean>(false);
  const [locked, setLocked] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [results, setResults] = useState<LineResult[]>([]);
  const [picked, setPicked] = useState<{ word: string; meaning: string | null } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const libraryInput = useRef<HTMLInputElement>(null);
  const runId = useRef<number>(0);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === 'smart' || saved === 'text' || saved === 'dictionary') setMode(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  const pickMode = (m: ScanMode) => {
    setMode(m);
    setPicked(null);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      // ignore
    }
  };

  const translateLines = useCallback(
    async (source: string[], m: ScanMode, lang: Lang) => {
      const id = ++runId.current;
      if (m === 'dictionary') {
        setResults([]);
        return;
      }
      const zomiToEnglish = lang === 'zomi';
      const initial: LineResult[] = source.map((s) => ({ source: s, text: '', badge: 'none', status: 'pending' }));
      setResults(initial);
      const token = user ? await getAccessToken() : null;
      for (let i = 0; i < source.length; i++) {
        if (runId.current !== id) return;
        const line = source[i];
        let next: LineResult;
        const hit = m === 'smart' && isShort(line) ? instantTranslation(line, zomiToEnglish) : null;
        if (hit) {
          next = { source: line, text: hit.text, badge: 'verified', status: 'done' };
        } else {
          try {
            const r = await streamTranslation(
              { text: line, sourceLanguage: lang, targetLanguage: zomiToEnglish ? 'english' : 'zomi', token, anonymousId: getAnonymousId() },
              () => undefined
            );
            next = { source: line, text: r.text, badge: r.model === 'verified-dictionary' ? 'verified' : 'ai', status: 'done' };
          } catch {
            next = { source: line, text: '', badge: 'none', status: 'error' };
          }
        }
        if (runId.current !== id) return;
        setResults((prev) => prev.map((p, j) => (j === i ? next : p)));
      }
    },
    [user, getAccessToken]
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    navigator.vibrate?.(10);
    setError(null);
    setLines([]);
    setResults([]);
    setPicked(null);
    setLocked(false);
    try {
      const photo = await preparePhoto(file);
      setPhotoUrl(photo.url);
      setReading(true);
      const token = user ? await getAccessToken() : null;
      const found = (await readPhotoText({ mimeType: photo.mimeType, data: photo.data, token, anonymousId: getAnonymousId() })).slice(0, MAX_LINES);
      setLines(found);
      setLocked(true);
      void translateLines(found, mode, from);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read the photo right now. Please try again.");
    } finally {
      setReading(false);
    }
  };

  // Re-run when the mode or direction changes after a photo was read.
  useEffect(() => {
    if (lines.length) void translateLines(lines, mode, from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, from]);

  const reset = () => {
    runId.current++;
    setPhotoUrl(null);
    setLines([]);
    setResults([]);
    setError(null);
    setLocked(false);
    setPicked(null);
  };

  const copyAll = async () => {
    const text = results.filter((r) => r.status === 'done').map((r) => r.text).join('\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Couldn't copy.");
    }
  };

  const lookUp = (word: string) => {
    const clean = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!clean) return;
    const hit = instantTranslation(clean, from === 'zomi');
    setPicked({ word: clean, meaning: hit ? hit.text : null });
  };

  const activeMode = MODES.find((m) => m.id === mode) ?? MODES[0];
  const doneCount = results.filter((r) => r.status === 'done').length;

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6 md:pt-10">
        <div className="mb-4 flex items-center gap-3">
          <Link to="/" aria-label={t('Back')} className="flex h-11 w-11 items-center justify-center rounded-full border border-z-border bg-z-card hover:bg-z-bg2">
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] font-semibold tracking-tight">{t('Scan a photo')}</h1>
            <p className="text-[15px] text-z-ink/65">{t('Point, shoot and translate signs, letters and labels.')}</p>
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label={t('Scan mode')} className="flex rounded-full border border-z-border bg-z-card p-1">
            {MODES.map((m) => {
              const Icon = m.icon;
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pickMode(m.id)}
                  className={cn(
                    'flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors',
                    active ? 'bg-z-primary text-z-on-primary' : 'text-z-ink/70 hover:text-z-ink'
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {t(m.label)}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setFrom((f) => (f === 'zomi' ? 'english' : 'zomi'))}
            className="flex min-h-11 items-center gap-2 rounded-full border border-z-border bg-z-card px-4 text-[13px] font-semibold"
          >
            {from === 'zomi' ? 'Zomi' : 'English'}
            <ArrowLeftRight className="h-4 w-4 text-z-hibiscus" aria-hidden="true" />
            {from === 'zomi' ? 'English' : 'Zomi'}
          </button>
        </div>
        <p className="mb-4 px-1 text-[13px] text-z-ink/60">{t(activeMode.hint)}</p>

        <div className="relative overflow-hidden rounded-[24px] border border-z-border bg-[#12151F]">
          <div className="relative flex aspect-[4/3] items-center justify-center">
            {photoUrl ? (
              <img src={photoUrl} alt={t('Your photo')} className="h-full w-full object-contain" />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center text-[#F3EDE2]/75">
                <Camera className="h-10 w-10" aria-hidden="true" />
                <p className="text-[15px]">{t('Take a photo or choose one from your library.')}</p>
              </div>
            )}
            {/* Corner brackets */}
            {(['left-4 top-4 border-l-2 border-t-2 rounded-tl-xl', 'right-4 top-4 border-r-2 border-t-2 rounded-tr-xl', 'bottom-4 left-4 border-b-2 border-l-2 rounded-bl-xl', 'bottom-4 right-4 border-b-2 border-r-2 rounded-br-xl'] as const).map((c) => (
              <span
                key={c}
                aria-hidden="true"
                className={cn('pointer-events-none absolute h-9 w-9 transition-colors', c, locked ? 'border-[#5FB38A]' : 'border-[#F3EDE2]/80')}
              />
            ))}
            {(reading || locked) && <span aria-hidden="true" className={cn('z-scan-laser', locked && 'is-locked')} />}
            {reading && (
              <span className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-semibold text-white" role="status">
                {t('Reading text…')}
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => cameraInput.current?.click()}
            disabled={reading}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-z-primary px-5 text-[16px] font-semibold text-z-on-primary transition-transform active:scale-[0.97] disabled:opacity-50 motion-reduce:active:scale-100"
          >
            <Camera className="h-5 w-5" aria-hidden="true" />
            {t('Take photo')}
          </button>
          <button
            type="button"
            onClick={() => libraryInput.current?.click()}
            disabled={reading}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-z-border bg-z-card px-5 text-[16px] font-semibold transition-transform active:scale-[0.97] disabled:opacity-50 motion-reduce:active:scale-100"
          >
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
            {t('Choose photo')}
          </button>
          {photoUrl && (
            <button
              type="button"
              onClick={reset}
              className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-z-border bg-z-card px-5 text-[16px] font-semibold"
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
              {t('Retake')}
            </button>
          )}
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={libraryInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-2xl border border-z-danger/30 bg-z-danger/[0.06] px-4 py-3 text-[15px] text-z-danger">
            {t(error)}
          </p>
        )}

        {lines.length > 0 && mode === 'dictionary' && (
          <GlassCard className="mt-5">
            <p className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-z-ink/60">{t('Tap a word')}</p>
            <div className="space-y-2">
              {lines.map((line, i) => (
                <div key={i} className="flex flex-wrap gap-1.5">
                  {line.split(/\s+/).filter(Boolean).map((w, j) => (
                    <button
                      key={`${i}-${j}`}
                      type="button"
                      onClick={() => lookUp(w)}
                      className={cn(
                        'min-h-9 rounded-lg border px-2.5 text-[15px] transition-colors',
                        picked?.word === w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') ? 'border-z-green bg-z-green/10' : 'border-z-border bg-z-bg hover:border-z-ink/20'
                      )}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            {picked && (
              <div className="mt-4 rounded-xl border border-z-border bg-z-bg px-4 py-3" aria-live="polite">
                <p className="text-[17px] font-semibold">{picked.word}</p>
                {picked.meaning ? (
                  <p className="mt-1 flex items-center gap-2 text-[15px]">
                    {picked.meaning}
                    <span className="rounded-full bg-z-green/12 px-2 py-0.5 text-[12px] font-semibold text-z-green">{t('Verified')}</span>
                  </p>
                ) : (
                  <p className="mt-1 text-[15px] text-z-ink/60">{t('Not in the dictionary yet.')}</p>
                )}
              </div>
            )}
          </GlassCard>
        )}

        {results.length > 0 && (
          <section className="mt-5 space-y-3" aria-label={t('Translations')}>
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-z-ink/60">
                {doneCount} / {results.length} {t('lines')}
              </p>
              <button
                type="button"
                onClick={() => void copyAll()}
                disabled={doneCount === 0}
                className="flex min-h-11 items-center gap-2 rounded-full border border-z-border bg-z-card px-4 text-[15px] font-semibold disabled:opacity-40"
              >
                {copied ? <Check className="h-4 w-4 text-z-green" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {t(copied ? 'Copied' : 'Copy all')}
              </button>
            </div>
            {results.map((r, i) => (
              <GlassCard key={i} className="p-4">
                <p className="text-[13px] text-z-ink/60">{r.source}</p>
                {r.status === 'pending' && <div className="mt-2 h-4 w-2/3 animate-pulse rounded bg-z-ink/[0.07] motion-reduce:animate-none" />}
                {r.status === 'error' && <p className="mt-1 text-[15px] text-z-danger">{t("Couldn't translate this line.")}</p>}
                {r.status === 'done' && (
                  <div className="mt-1 flex items-start gap-2">
                    <p className="flex-1 text-[17px] leading-snug">{r.text}</p>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold',
                        r.badge === 'verified' ? 'bg-z-green/12 text-z-green' : 'bg-z-gold/15 text-z-gold'
                      )}
                    >
                      {r.badge === 'verified' ? t('Verified') : 'AI'}
                    </span>
                  </div>
                )}
              </GlassCard>
            ))}
          </section>
        )}
      </div>
    </SiteLayout>
  );
};

export default ScanPage;
