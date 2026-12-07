import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  Check,
  ClipboardPaste,
  Copy,
  MessageSquarePlus,
  Image as ImageIcon,
  ScanText,
  Loader2,
  Megaphone,
  Share2,
  Sparkles,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';

import { SiteLayout, GlassCard } from '@/components/SiteLayout';
import { SiteHero } from '@/components/SiteHero';
import { useAuth } from '@/lib/auth';
import { getAnonymousId } from '@/lib/anonymousId';
import { instantTranslation } from '@/lib/dictionary';
import { history } from '@/lib/history';
import { streamTranslation, WORD_LIMIT_ERROR } from '@/lib/portalApi';
import { useOnline } from '@/hooks/use-online';
import { shareTranslationImage } from '@/lib/shareImage';
import { useUiLanguage } from '@/lib/i18n';
import { ChristmasGreetingCard } from '@/components/HolidayDecorations';
import { setGreetingEnabled, useAppearance } from '@/lib/appearance';
import {
  ConfidencePill,
  LowConfidenceNote,
  OtherWaysList,
  SuggestTranslationDialog,
  UnderlinedResult,
  VerifiedWordsLine,
  confidenceLevelFor,
  verifiedWordsIn,
} from '@/components/TranslationQuality';

const GUEST_MAX_CHARS = 500;
const MEMBER_MAX_CHARS = 5000;
const CONSENT_KEY = 'zomi_ai_consent_v1';

/** Copies text with a temporary textarea; works where the async Clipboard API is blocked. */
function legacyCopy(text: string): boolean {
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
const BANNER_KEY = 'zomi_get_app_dismissed';
/** Change WHATS_NEW_ID with each announcement so the banner shows again once. */
const WHATS_NEW_KEY = 'zomi_whats_new_dismissed';
const WHATS_NEW_ID = '2026-12-favorites-confidence';

type Lang = 'zomi' | 'english';

/** `?text=…&from=english|zomi` opens the translator with that text filled in (used by Learn's phrasebook). */
export type TranslateSearch = { text?: string; from?: Lang };
export function validateTranslateSearch(search: Record<string, unknown>): TranslateSearch {
  const out: TranslateSearch = {};
  if (typeof search.text === 'string' && search.text.trim()) out.text = search.text.slice(0, GUEST_MAX_CHARS);
  if (search.from === 'english' || search.from === 'zomi') out.from = search.from;
  return out;
}

const Translate = () => {
  const { user, getAccessToken } = useAuth();
  const online = useOnline();
  const [source, setSource] = useState<Lang>('zomi');
  const [copied, setCopied] = useState<boolean>(false);
  const target: Lang = source === 'zomi' ? 'english' : 'zomi';
  const { t } = useUiLanguage();
  const [input, setInput] = useState<string>('');
  const [output, setOutput] = useState<string>('');
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  /** AI confidence 0–100 for the current result; null when unknown (e.g. shown from history). */
  const [confidence, setConfidence] = useState<number | null>(null);
  /** The server's Zomi check could not confirm the answer. */
  const [needsReview, setNeedsReview] = useState<boolean>(false);
  /** Shown from this browser's saved history while the network answer is pending or failed. */
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [verifiedSourceWords, setVerifiedSourceWords] = useState<number>(0);
  const [suggestOpen, setSuggestOpen] = useState<boolean>(false);
  const navigate = useNavigate();
  // Prefill from Learn: /?text=Good%20morning&from=english
  const prefill = useSearch({ strict: false }) as TranslateSearch;
  useEffect(() => {
    if (!prefill.text) return;
    if (prefill.from) setSource(prefill.from);
    setInput(prefill.text);
  }, [prefill.text, prefill.from]);
  // Seasonal settings: the greeting card shows in December and early January.
  const { inSeason, greeting, decorations } = useAppearance();
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isLimit, setIsLimit] = useState<boolean>(false);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);
  // Saved choices live in the browser; the page is first rendered on the server, so they are read after mount.
  const [prefsLoaded, setPrefsLoaded] = useState<boolean>(false);
  const [consent, setConsent] = useState<boolean>(false);
  // Read by runTranslation so agreeing takes effect immediately (state updates land a render later).
  const consentRef = useRef<boolean>(consent);
  const [showBanner, setShowBanner] = useState<boolean>(false);
  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(false);
  useEffect(() => {
    let savedConsent = false;
    let bannerDismissed = false;
    let whatsNewDismissed = false;
    try {
      savedConsent = localStorage.getItem(CONSENT_KEY) === '1';
      bannerDismissed = localStorage.getItem(BANNER_KEY) === '1';
      whatsNewDismissed = localStorage.getItem(WHATS_NEW_KEY) === WHATS_NEW_ID;
    } catch {
      // storage unavailable (private mode)
    }
    consentRef.current = savedConsent;
    setConsent(savedConsent);
    setShowBanner(!bannerDismissed);
    setShowWhatsNew(!whatsNewDismissed);
    setPrefsLoaded(true);
  }, []);
  const [turns, setTurns] = useState<number>(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);
  const historyRef = useRef<number | null>(null);
  const lastKeyRef = useRef<string>('');

  const sourceLabel = source === 'zomi' ? 'Zomi' : t('English');
  const targetLabel = target === 'zomi' ? 'Zomi' : t('English');
  const maxChars = user ? MEMBER_MAX_CHARS : GUEST_MAX_CHARS;

  const resetOutput = useCallback((): void => {
    setOutput('');
    setAlternatives([]);
    setIsVerified(false);
    setConfidence(null);
    setNeedsReview(false);
    setIsSaved(false);
    setVerifiedSourceWords(0);
    setError(null);
    setIsLimit(false);
    setIsTranslating(false);
    setIsConnecting(false);
  }, []);

  const showInstant = useCallback(
    (text: string, from: Lang): boolean => {
      const hit = instantTranslation(text, from === 'zomi');
      if (!hit) return false;
      abortRef.current?.abort();
      lastKeyRef.current = `${from}|${text}`;
      setOutput(hit.text);
      setAlternatives(hit.alternatives);
      setIsVerified(true);
      setConfidence(100);
      setNeedsReview(false);
      setIsSaved(false);
      setVerifiedSourceWords(0);
      setError(null);
      setIsLimit(false);
      setIsTranslating(false);
      if (historyRef.current) window.clearTimeout(historyRef.current);
      historyRef.current = window.setTimeout(() => {
        history.save({
          sourceText: text,
          translatedText: hit.text,
          sourceLanguage: from,
          targetLanguage: from === 'zomi' ? 'english' : 'zomi',
        });
      }, 1200);
      return true;
    },
    []
  );

  const runTranslation = useCallback(
    async (text: string, from: Lang, force = false): Promise<void> => {
      if (!text) return;
      if (showInstant(text, from)) return;
      if (!consentRef.current) {
        setError('Please review the AI notice above to translate sentences.');
        return;
      }
      const key = `${from}|${text}`;
      if (!force && key === lastKeyRef.current) return;
      lastKeyRef.current = key;
      const to: Lang = from === 'zomi' ? 'english' : 'zomi';

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const cached = history.lookup(text, to);
      setOutput(cached?.translatedText ?? '');
      setAlternatives([]);
      setIsVerified(false);
      setConfidence(null);
      setNeedsReview(false);
      setIsSaved(Boolean(cached));
      setVerifiedSourceWords(0);
      setError(null);
      setIsLimit(false);
      setIsTranslating(!cached);
      setIsConnecting(false);

      try {
        const token = user ? await getAccessToken() : null;
        let streamed = '';
        const result = await streamTranslation(
          { text, sourceLanguage: from, targetLanguage: to, token, anonymousId: getAnonymousId() },
          (chunk) => {
            streamed += chunk;
            setIsConnecting(false);
            setIsTranslating(false);
            setIsSaved(false);
            setOutput(streamed);
          },
          controller.signal,
          () => setIsConnecting(true)
        );
        if (controller.signal.aborted) return;
        setOutput(result.text);
        setAlternatives(result.alternatives);
        setIsVerified(result.model === 'verified-dictionary' || result.source === 'verified' || result.source === 'correction');
        setConfidence(result.confidence > 0 ? Math.min(100, Math.round(result.confidence)) : null);
        setNeedsReview(result.needsReview === true);
        setIsSaved(false);
        setVerifiedSourceWords(result.coverage?.verified ?? 0);
        if (result.usage) {
          const u = result.usage;
          if (u.authed || u.wordsUsed < 0 || u.wordLimit <= 0) setFreeLeft(u.authed ? null : freeLeft);
          else setFreeLeft(u.wordsUsed * 2 > u.wordLimit ? Math.max(0, u.wordLimit - u.wordsUsed) : null);
        }
        history.save({ sourceText: text, translatedText: result.text, sourceLanguage: from, targetLanguage: to });
      } catch (err) {
        if (controller.signal.aborted) return;
        if (cached) {
          setOutput(cached.translatedText);
        } else {
          const limit = err instanceof Error && err.message === WORD_LIMIT_ERROR;
          setIsLimit(limit);
          if (limit) setFreeLeft(0);
          setOutput('');
          setError(
            limit
              ? "You've used today's free words. Sign in for unlimited translation, or come back tomorrow. Dictionary words still work."
              : err instanceof Error
                ? err.message
                : "Translation didn't come through. Please try again."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsTranslating(false);
          setIsConnecting(false);
        }
      }
    },
    [getAccessToken, showInstant, user, freeLeft]
  );

  const acceptConsent = (): void => {
    localStorage.setItem(CONSENT_KEY, '1');
    consentRef.current = true;
    setConsent(true);
    setError(null);
    lastKeyRef.current = '';
    const text = input.trim();
    if (text) void runTranslation(text, source, true);
  };

  // Auto-translate: dictionary words instantly, sentences after a short pause.
  useEffect(() => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    const text = input.trim();
    if (!text) {
      abortRef.current?.abort();
      lastKeyRef.current = '';
      resetOutput();
      return;
    }
    if (showInstant(text, source)) return;
    debounceRef.current = window.setTimeout(() => void runTranslation(text, source), 250);
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
    // runTranslation intentionally excluded: it changes with streaming state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, source]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // The copied check stays until the user edits the text.
  useEffect(() => {
    setCopied(false);
  }, [input]);

  const swap = (): void => {
    const canReverse = output && !error;
    setTurns((t) => t + 180);
    lastKeyRef.current = '';
    if (canReverse) {
      setInput(output);
      setOutput(input);
    }
    setSource(target);
  };

  const copy = async (): Promise<void> => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(output);
      ok = true;
    } catch {
      // Clipboard API blocked (older browsers, iframes, strict permissions): use the legacy path.
      ok = legacyCopy(output);
    }
    if (ok) {
      navigator.vibrate?.(10);
      setCopied(true);
    } else {
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  };

  const paste = async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setInput(text.slice(0, maxChars));
    } catch {
      toast.error('Paste is blocked by your browser. Use your keyboard instead.');
    }
  };

  const shareText = async (): Promise<void> => {
    const text = `${sourceLabel}: ${input.trim()}\n\n${targetLabel}: ${output}\n\nTranslated with Zomi Translator`;
    if (navigator.share) {
      await navigator.share({ text }).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(text).catch(() => undefined);
      toast.success('Copied to share');
    }
  };

  const hasResult = output.length > 0 && !error && !isTranslating;
  const qualityLevel = hasResult
    ? confidenceLevelFor({ isVerified, isSaved, confidence, needsReview, verifiedSourceWords })
    : null;
  const words = input.trim() ? input.trim().split(/\s+/).length : 0;

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 md:pt-10">
        <SiteHero />

        <div className="mb-5 flex items-end justify-between gap-3">
          <div className="hidden md:block">
            <h2 className="text-[22px] font-semibold tracking-tight">{t('Translate')}</h2>
            <p className="mt-1 text-[15px] text-z-ink/70">{t('Free, instant Zomi ⇄ English. No sign-in needed.')}</p>
          </div>
          <Link
            to="/scan"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-z-border bg-z-card px-4 text-[15px] font-semibold transition-transform active:scale-[0.97] motion-reduce:active:scale-100 md:ml-auto"
          >
            <ScanText className="h-5 w-5 text-z-hibiscus" aria-hidden="true" />
            {t('Scan a photo')}
          </Link>
        </div>

        {showWhatsNew && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl border border-z-gold/30 bg-gradient-to-r from-z-gold/[0.12] to-z-primary/[0.06] px-4 py-3 text-[15px]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-z-gold/15">
              <Megaphone className="h-4 w-4 text-z-gold" aria-hidden="true" />
            </span>
            <span className="flex-1 text-z-ink/85">
              <span className="font-semibold text-z-ink">What&rsquo;s new: </span>
              star dictionary words to save them to Favorites, and see how confident each translation is.{' '}
              <Link to="/dictionary" className="font-semibold text-z-gold hover:underline">
                Try it
              </Link>
            </span>
            <button
              type="button"
              aria-label="Dismiss update"
              onClick={() => {
                try {
                  localStorage.setItem(WHATS_NEW_KEY, WHATS_NEW_ID);
                } catch {
                  // storage unavailable: hide for this visit only
                }
                setShowWhatsNew(false);
              }}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-z-ink/60 hover:bg-z-ink/[0.05] hover:text-z-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {showBanner && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-z-border bg-z-card px-4 py-3 text-[15px]">
            <span className="flex-1 text-z-ink/80">Get Zomi Translator on your phone.</span>
            <a href="https://apps.apple.com/app/id6843541330" target="_blank" rel="noreferrer" className="font-semibold text-z-primary hover:underline">App Store</a>
            <a href="https://play.google.com/store/apps/details?id=com.zomitranslator.app" target="_blank" rel="noreferrer" className="font-semibold text-z-primary hover:underline">Google Play</a>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => {
                localStorage.setItem(BANNER_KEY, '1');
                setShowBanner(false);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-z-ink/60 hover:bg-z-ink/[0.05] hover:text-z-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!online && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-z-gold/35 bg-z-gold/10 px-4 py-3 text-[15px] font-medium text-z-gold">
            <WifiOff className="h-4 w-4" aria-hidden="true" />
            {t('Offline: dictionary words still work.')}
          </div>
        )}

        {prefsLoaded && !consent && (
          <GlassCard tint="cyan" className="mb-4">
            <p className="text-[15px] leading-relaxed text-z-ink/85">
              Dictionary words are translated in your browser. Sentences are sent securely to the Zomi AI translation
              service, which uses a third-party AI provider, with a secure backup AI service. Your text is not used to identify
              you. See the <Link to="/privacy" className="text-z-primary underline">Privacy Policy</Link>.
            </p>
            <button
              type="button"
              onClick={acceptConsent}
              className="mt-3 inline-flex min-h-11 items-center rounded-full bg-z-primary px-5 text-[15px] font-semibold text-z-on-primary transition-transform active:scale-95"
            >
              Agree &amp; continue
            </button>
          </GlassCard>
        )}

        {/* Seasonal greeting card (December 1 to January 6). */}
        {inSeason && greeting && decorations !== 'off' && (
          <ChristmasGreetingCard onPick={(phrase) => setInput(phrase)} onClose={() => setGreetingEnabled(false)} />
        )}

        {/* Language selector */}
        <GlassCard tint="cyan" className="mb-3 p-2">
          <div className="flex items-center gap-2">
            <span className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-z-primary/10 text-[17px] font-semibold">{sourceLabel}</span>
            <button
              type="button"
              onClick={swap}
              aria-label={`Swap languages. Now translating ${sourceLabel} to ${targetLabel}`}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-z-primary/85 to-z-tertiary/85 text-z-ink shadow-lg transition-transform active:scale-90"
            >
              <ArrowLeftRight
                className="h-5 w-5 transition-transform duration-300 motion-reduce:transition-none"
                style={{ transform: `rotate(${turns}deg)` }}
                aria-hidden="true"
              />
            </button>
            <span className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-z-primary/20 text-[17px] font-semibold text-z-primary">{targetLabel}</span>
          </div>
        </GlassCard>

        <div className="grid gap-3 md:grid-cols-2 md:gap-4">
          {/* Input */}
          <GlassCard tint="purple" className="flex flex-col">
            <div className="mb-2 flex items-center">
              <span className="flex-1 text-[15px] font-semibold">{sourceLabel}</span>
              <button type="button" onClick={() => void paste()} aria-label="Paste" className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 hover:bg-z-ink/[0.05]">
                <ClipboardPaste className="h-5 w-5" />
              </button>
              {input && (
                <button type="button" onClick={() => setInput('')} aria-label="Clear text" className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 hover:bg-z-ink/[0.05]">
                  <XCircle className="h-5 w-5" />
                </button>
              )}
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, maxChars))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void runTranslation(input.trim(), source, true);
                }
              }}
              placeholder={t('Type or paste text')}
              aria-label={`Text to translate from ${sourceLabel}`}
              rows={5}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              className="min-h-[8rem] w-full flex-1 resize-none bg-transparent text-[20px] leading-relaxed text-z-ink placeholder:text-z-ink/60 focus:outline-none md:min-h-[14rem]"
            />
            <div className="mt-2 flex justify-between text-xs tabular-nums text-z-ink/60">
              <span>
                {input.length}/{maxChars}
              </span>
              <span>
                {words} {words === 1 ? 'word' : 'words'}
              </span>
            </div>
          </GlassCard>

          {/* Output */}
          <GlassCard tint="green" className="flex flex-col">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[15px] font-semibold">{targetLabel}</span>
              {hasResult && !isVerified && !isSaved && (
                <span className="inline-flex items-center gap-1 rounded-full bg-z-gold/15 px-2 py-0.5 text-[12px] font-semibold text-z-gold">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {t('AI')}
                </span>
              )}
              <span className="flex-1" />
              {hasResult && (
                <>
                  <button
                    type="button"
                    onClick={() => setSuggestOpen(true)}
                    aria-label={t('Suggest a better translation')}
                    title={t('Suggest a better translation')}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 hover:bg-z-ink/[0.05]"
                  >
                    <MessageSquarePlus className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void shareTranslationImage({ sourceLabel, targetLabel, sourceText: input.trim(), translatedText: output }).catch(() =>
                        toast.error("Couldn't create the image.")
                      )
                    }
                    aria-label={t('Share as image')}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 hover:bg-z-ink/[0.05]"
                  >
                    <ImageIcon className="h-5 w-5" />
                  </button>
                  <button type="button" onClick={() => void shareText()} aria-label={t('Share as text')} className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 hover:bg-z-ink/[0.05]">
                    <Share2 className="h-5 w-5" />
                  </button>
                  <span aria-live="polite" className="min-w-[3.5rem] text-right text-xs font-semibold text-z-green">
                    {copied ? t('Copied') : ''}
                  </span>
                  <button type="button" onClick={() => void copy()} aria-label={t('Copy')} className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/80 transition-transform hover:bg-z-ink/[0.05] active:scale-90">
                    {copied ? <Check className="h-5 w-5 text-z-green" /> : <Copy className="h-5 w-5" />}
                  </button>
                </>
              )}
            </div>
            <div className="min-h-[5rem] flex-1 md:min-h-[14rem]" aria-live="polite">
              {error ? (
                <div className="flex flex-col items-center gap-3 py-2 text-center">
                  {isLimit ? <Sparkles className="h-5 w-5 text-z-primary" /> : null}
                  <p className="text-[15px] leading-relaxed text-z-ink/85">{error}</p>
                  {isLimit ? (
                    <Link to="/settings" className="inline-flex min-h-11 items-center rounded-full bg-z-primary px-5 text-[15px] font-semibold text-z-on-primary">
                      {t('Sign in')}
                    </Link>
                  ) : !consent ? (
                    <button
                      type="button"
                      onClick={acceptConsent}
                      className="inline-flex min-h-11 items-center rounded-full bg-z-primary px-5 text-[15px] font-semibold text-z-on-primary transition-transform active:scale-95"
                    >
                      Agree &amp; continue
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void runTranslation(input.trim(), source, true)}
                      className="inline-flex min-h-11 items-center rounded-full bg-z-ink/[0.05] px-5 text-[15px] font-semibold"
                    >
                      {t('Try again')}
                    </button>
                  )}
                </div>
              ) : output ? (
                <>
                  {qualityLevel && (
                    <div className="mb-3">
                      <ConfidencePill level={qualityLevel} t={t} />
                    </div>
                  )}
                  {hasResult ? (
                    <UnderlinedResult
                      text={output}
                      zomi={target === 'zomi'}
                      onWord={(word) => void navigate({ href: `/dictionary?q=${encodeURIComponent(word)}` })}
                    />
                  ) : (
                    <p className="whitespace-pre-wrap text-[20px] leading-relaxed text-z-ink">{output}</p>
                  )}
                  {hasResult && <VerifiedWordsLine count={verifiedWordsIn(output, target === 'zomi').length} t={t} />}
                  {qualityLevel === 'low' && <LowConfidenceNote t={t} />}
                </>
              ) : isTranslating ? (
                <div className="flex items-center gap-2 text-z-ink/75">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isConnecting ? 'Connecting…' : 'Translating…'}
                </div>
              ) : (
                <p className="text-[20px] text-z-ink/60">{t('Translation appears here')}</p>
              )}
            </div>
            {alternatives.length > 0 && hasResult && (
              <OtherWaysList
                alternatives={alternatives}
                t={t}
                onPick={(i) => {
                  const previous = output;
                  setOutput(alternatives[i]);
                  setAlternatives(alternatives.map((a, j) => (j === i ? previous : a)));
                }}
              />
            )}
            <SuggestTranslationDialog
              open={suggestOpen}
              onOpenChange={setSuggestOpen}
              sourceText={input.trim()}
              translatedText={output}
              sourceLang={source}
              targetLang={target}
              getToken={async () => (user ? await getAccessToken() : null)}
              anonymousId={getAnonymousId}
              t={t}
            />
          </GlassCard>
        </div>

        {freeLeft !== null && freeLeft > 0 && !user && (
          <p className="mt-3 text-center text-[15px] text-z-ink/65">{t('Free today')}: {freeLeft.toLocaleString()} {t('words left')}</p>
        )}
      </div>
    </SiteLayout>
  );
};

export default Translate;
