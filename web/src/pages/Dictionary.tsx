import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import {
  BadgeCheck,
  BookOpen,
  Check,
  Clock,
  Copy,
  Loader2,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Star,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  favoriteKey,
  favorites,
  recentSearches,
  useFavorites,
  useRecentSearches,
} from '@/lib/wordLists';

import { SiteLayout, GlassCard } from '@/components/SiteLayout';
import { useAuth } from '@/lib/auth';
import { getAnonymousId } from '@/lib/anonymousId';
import {
  streamTranslation,
  WORD_LIMIT_ERROR,
  fetchLatestDictionary,
  fetchEntryExamples,
  type EntryExample,
} from '@/lib/portalApi';
import {
  CATEGORY_COLORS,
  activeDictionaryCount,
  activeDictionaryVersion,
  applyRemoteDataset,
  browseLetters,
  cacheDictionary,
  entriesForLetter,
  hasExactMatch,
  loadCachedDictionary,
  posLabel,
  relatedEntries,
  CATEGORY_DESCRIPTIONS,
  searchDictionary,
  suggestTerms,
  type DictionaryEntry,
} from '@/lib/dictionary';
import { useUiLanguage } from '@/lib/i18n';

type Direction = 'en-zo' | 'zo-en';

const AI_DEBOUNCE_MS = 700;

/** A search counts as "recent" once the user has paused typing this long. */
const RECENT_SAVE_MS = 1500;

/** Favorites shown before the list is expanded. */
const FAVORITES_PREVIEW_COUNT = 5;

/** Entries shown per letter in browse mode before the user expands the list. */
const BROWSE_PREVIEW_COUNT = 4;

/** Splits text into segments so the part matching the current search query can
 *  be rendered bold/accented inside the word. Case-insensitive. */
function highlightParts(text: string, query: string): { text: string; match: boolean }[] {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const parts: { text: string; match: boolean }[] = [];
  const lower = text.toLowerCase();
  let start = 0;
  let idx = lower.indexOf(q);
  while (idx !== -1) {
    if (idx > start) parts.push({ text: text.slice(start, idx), match: false });
    parts.push({ text: text.slice(idx, idx + q.length), match: true });
    start = idx + q.length;
    idx = lower.indexOf(q, start);
  }
  if (start < text.length) parts.push({ text: text.slice(start), match: false });
  return parts.length > 0 ? parts : [{ text, match: false }];
}

const OFFLINE_MESSAGE =
  'You appear to be offline. The verified dictionary still works — reconnect for AI answers.';

/** Dictionary — instant search over the 33,444 English ⇄ Zomi entries,
 *  with a Zomi AI fallback for words that are not in the verified dataset. */
const dictionaryRoute = getRouteApi('/dictionary');

export default function Dictionary() {
  const { t } = useUiLanguage();
  const [query, setQuery] = useState<string>('');
  // An underlined word on Translate or Learn's word of the day opens here as /dictionary?q=word.
  const { q } = dictionaryRoute.useSearch();
  useEffect(() => {
    if (q) setQuery(q.slice(0, 80));
  }, [q]);
  const [direction, setDirection] = useState<Direction>('en-zo');
  const [isAskingAI, setIsAskingAI] = useState<boolean>(false);
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [selectedLetter, setSelectedLetter] = useState<string>('A');
  /** Whether the browse list shows every entry for the selected letter.
   *  Collapsed by default so the page shows a clean 4-entry preview. */
  const [browseExpanded, setBrowseExpanded] = useState<boolean>(false);
  /** Bumped when an over-the-air dataset update is applied, so the search and
   *  browse memos recompute against the refreshed dictionary. */
  const [datasetVersion, setDatasetVersion] = useState<number>(() => activeDictionaryVersion());

  // Expanded entry detail view.
  const [detail, setDetail] = useState<DictionaryEntry | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [detailExamples, setDetailExamples] = useState<EntryExample[]>([]);
  const [examplesPhase, setExamplesPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  /** Example sentences cached per English headword for this session. */
  const examplesCache = useRef(new Map<string, EntryExample[]>());

  // Recent searches and favorite words, kept only in this browser.
  const recents = useRecentSearches();
  const favoriteList = useFavorites();
  const favoriteKeys = useMemo(() => new Set(favoriteList.map(favoriteKey)), [favoriteList]);
  const [confirmClearRecents, setConfirmClearRecents] = useState<boolean>(false);
  const [favoritesExpanded, setFavoritesExpanded] = useState<boolean>(false);

  const toggleFavorite = useCallback((entry: DictionaryEntry) => {
    const added = favorites.toggle(entry);
    navigator.vibrate?.(10);
    toast.success(added ? `“${entry.english}” saved to Favorites` : `“${entry.english}” removed from Favorites`);
  }, []);

  const { user, getAccessToken } = useAuth();
  const abortRef = useRef<AbortController | null>(null);
  const queryRef = useRef<string>(query);
  queryRef.current = query;

  const trimmed = query.trim();
  const results = useMemo(() => searchDictionary(query, 60), [query, datasetVersion]);
  // Real-time completions for the search bar (works fully offline).
  const suggestions = useMemo(() => suggestTerms(query, 8), [query, datasetVersion]);
  const needsAI = trimmed.length >= 2 && results.length === 0 && !hasExactMatch(trimmed);

  // Offline browsing: with no query, list entries alphabetically by letter.
  const isBrowsing = trimmed.length === 0;
  const letters = useMemo(() => browseLetters(), [datasetVersion]);
  const fullBrowseData = useMemo(
    () => (isBrowsing ? entriesForLetter(selectedLetter) : []),
    [isBrowsing, selectedLetter, datasetVersion]
  );
  const browseData = useMemo(
    () => (browseExpanded ? fullBrowseData : fullBrowseData.slice(0, BROWSE_PREVIEW_COUNT)),
    [fullBrowseData, browseExpanded]
  );

  // Over-the-air dataset update: apply the cached copy first (works offline),
  // then check /api/dictionary/latest for a newer published version.
  useEffect(() => {
    loadCachedDictionary();
    setDatasetVersion(activeDictionaryVersion());
    let cancelled = false;
    void refreshDictionary(false).then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Immediate OTA dictionary update check. Used at startup and via pull/refresh. */
  async function refreshDictionary(showSpinner = true): Promise<void> {
    if (showSpinner) setRefreshing(true);
    try {
      const latest = await fetchLatestDictionary();
      if (latest && applyRemoteDataset(latest.version, latest.entries)) {
        cacheDictionary();
        setDatasetVersion(activeDictionaryVersion());
      }
    } catch {
      // Offline or backend unreachable — the bundled/cached dictionary still works.
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }

  // Debounced AI fallback when the word is not in the verified dictionary.
  useEffect(() => {
    setAiResult(null);
    setAiError(null);
    setIsAskingAI(false);
    abortRef.current?.abort();

    if (trimmed.length < 2 || !needsAI) return;

    const timer = setTimeout(async () => {
      const current = queryRef.current.trim();
      if (current !== trimmed || current.length < 2) return;
      if (!navigator.onLine) {
        setAiError(OFFLINE_MESSAGE);
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsAskingAI(true);
      try {
        const token = user ? await getAccessToken() : null;
        const result = await streamTranslation(
          {
            text: current,
            sourceLanguage: direction === 'en-zo' ? 'english' : 'zomi',
            targetLanguage: direction === 'en-zo' ? 'zomi' : 'english',
            token,
            anonymousId: getAnonymousId(),
          },
          () => {},
          controller.signal
        );
        if (queryRef.current.trim() !== current) return;
        const answer = result.text.trim();
        if (answer) {
          setAiResult(answer);
        } else {
          setAiError('AI lookup returned no result. Please try again.');
        }
      } catch (err) {
        if (controller.signal.aborted || queryRef.current.trim() !== current) return;
        if (err instanceof Error && err.message === WORD_LIMIT_ERROR) {
          setAiError("You've used today's free words. Sign in for unlimited lookups, or come back tomorrow. Dictionary words still work.");
        } else if (!navigator.onLine) {
          setAiError(OFFLINE_MESSAGE);
        } else {
          setAiError('AI lookup is unavailable right now. Check your connection and try again.');
        }
      } finally {
        if (queryRef.current.trim() === current) setIsAskingAI(false);
      }
    }, AI_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, needsAI, direction]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  // Remember a search once the user pauses on it and it found something.
  useEffect(() => {
    if (trimmed.length < 2 || (results.length === 0 && !needsAI)) return;
    const timer = setTimeout(() => recentSearches.add(trimmed), RECENT_SAVE_MS);
    return () => clearTimeout(timer);
  }, [trimmed, results.length, needsAI]);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch (err) {
      console.error('Clipboard error:', err);
    }
  }, []);

  const copyIcon = (text: string) =>
    copied === text ? (
      <Check className="h-4 w-4 text-z-green" />
    ) : (
      <Copy className="h-4 w-4 text-z-ink/55" />
    );

  // Related terms for the open entry (local, offline-safe).
  const detailRelated = useMemo(
    () => (detail ? relatedEntries(detail) : []),
    [detail, datasetVersion]
  );

  // Example sentences for the open entry: session cache first, then the AI
  // endpoint (offline-tolerant — the rest of the detail view works without it).
  useEffect(() => {
    if (!detail) return;
    const key = detail.english.toLowerCase();
    const cached = examplesCache.current.get(key);
    if (cached) {
      setDetailExamples(cached);
      setExamplesPhase('ready');
      return;
    }
    const controller = new AbortController();
    let cancelled = false;
    setDetailExamples([]);
    setExamplesPhase('loading');
    void (async () => {
      try {
        const token = user ? await getAccessToken() : null;
        const result = await fetchEntryExamples(
          { english: detail.english, zomi: detail.zomi, pos: detail.pos },
          { token, anonymousId: getAnonymousId(), signal: controller.signal }
        );
        if (cancelled) return;
        if (result.length > 0) {
          examplesCache.current.set(key, result);
          setDetailExamples(result);
          setExamplesPhase('ready');
        } else {
          setExamplesPhase('error');
        }
      } catch {
        if (!cancelled) setExamplesPhase('error');
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [detail, user, getAccessToken]);

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6 md:pt-10">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-z-primary/10 border border-z-primary/30">
            <BookOpen className="h-5 w-5 text-z-primary" />
          </span>
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight text-z-ink">{t('Zomi Dictionary')}</h1>
            <p className="text-[15px] text-z-ink/75">
              {activeDictionaryCount().toLocaleString()} verified entries · English ⇄ Zomi
            </p>
          </div>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-z-gold/35 bg-z-gold/10 px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide text-z-gold">
            <WifiOff className="h-3 w-3" /> {t('Offline ready')}
          </span>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void refreshDictionary()}
            aria-label="Check for dictionary updates"
            className="ml-2 inline-flex items-center rounded-full border border-z-border bg-z-ink/[0.03] p-2 text-z-ink/70 transition-colors hover:border-z-ink/20 hover:text-z-ink disabled:opacity-50"
          >
            {refreshing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Search */}
        <div className="relative mt-6">
          <div className="flex items-center gap-3 rounded-2xl border border-z-border bg-z-ink/[0.03] px-4 py-3 backdrop-blur-md focus-within:border-z-primary/40">
            <Search className="h-5 w-5 shrink-0 text-z-ink/55" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('Search English or Zomi…')}
              aria-label="Search English or Zomi"
              className="min-h-7 w-full bg-transparent text-base text-z-ink placeholder:text-z-ink/60 focus:outline-none"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              enterKeyHint="search"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  recentSearches.add(query);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              spellCheck={false}
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label={t('Clear')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-z-ink/60 transition hover:bg-z-ink/[0.05] hover:text-z-ink/70"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Real-time suggestions */}
          {suggestions.length > 0 && (
            <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-z-border bg-z-card/95 shadow-2xl shadow-black/50 backdrop-blur-xl">
              {suggestions.map((s) => (
                <button
                  key={`${s.lang}-${s.text}`}
                  type="button"
                  onClick={() => setQuery(s.text)}
                  aria-label={`Search for ${s.text}`}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left transition hover:bg-z-ink/[0.04]"
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-z-ink/55" />
                  <span className="truncate text-[15px] font-semibold text-z-ink">{s.text}</span>
                  <span className="ml-auto max-w-[45%] truncate text-xs text-z-primary">
                    {s.hint}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Direction toggle */}
        <div className="mt-4 flex gap-2">
          {(
            [
              ['en-zo', 'English → Zomi'],
              ['zo-en', 'Zomi → English'],
            ] as const
          ).map(([dir, label]) => (
            <button
              key={dir}
              onClick={() => setDirection(dir)}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                direction === dir
                  ? 'border-z-primary/40 bg-z-primary/10 text-z-primary'
                  : 'border-z-border bg-z-ink/[0.03] text-z-ink/60 hover:text-z-ink/85'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Recent searches (this browser only) */}
        {isBrowsing && recents.length > 0 && (
          <div className="mt-5">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-z-ink/60" />
              <p className="text-[12px] font-semibold uppercase tracking-widest text-z-ink/60">
                Recent searches
              </p>
              <button
                type="button"
                onClick={() => setConfirmClearRecents(true)}
                className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-z-danger transition hover:bg-z-danger/10"
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear history
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {recents.map((term) => (
                <span
                  key={term}
                  className="inline-flex items-center rounded-full border border-z-border bg-z-ink/[0.03] text-[15px] text-z-ink/85"
                >
                  <button
                    type="button"
                    onClick={() => setQuery(term)}
                    aria-label={`Search for ${term} again`}
                    className="py-1.5 pl-3.5 pr-1.5 transition hover:text-z-ink"
                  >
                    {term}
                  </button>
                  <button
                    type="button"
                    onClick={() => recentSearches.remove(term)}
                    aria-label={`Remove ${term} from recent searches`}
                    className="mr-1 rounded-full p-1 text-z-ink/55 transition hover:bg-z-ink/[0.05] hover:text-z-ink"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Favorites (this browser only) */}
        {isBrowsing && favoriteList.length > 0 && (
          <div className="mt-6">
            <div className="flex items-center gap-2">
              <Star className="h-3.5 w-3.5 fill-z-gold text-z-gold" />
              <p className="text-[12px] font-semibold uppercase tracking-widest text-z-ink/60">
                Favorites · {favoriteList.length}
              </p>
            </div>
            <div className="mt-2 flex flex-col gap-2.5">
              {(favoritesExpanded ? favoriteList : favoriteList.slice(0, FAVORITES_PREVIEW_COUNT)).map((entry) => (
                <ResultRow
                  key={`fav-${favoriteKey(entry)}`}
                  entry={entry}
                  query=""
                  onOpen={setDetail}
                  onCopy={copy}
                  copyIcon={copyIcon(entry.zomi)}
                  isFavorite
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
            {favoriteList.length > FAVORITES_PREVIEW_COUNT && (
              <button
                type="button"
                onClick={() => setFavoritesExpanded((v) => !v)}
                className="mx-auto mt-3 block rounded-full border border-z-border bg-z-ink/[0.03] px-5 py-2 text-[13px] font-semibold text-z-gold transition hover:border-z-gold/30 hover:text-z-ink"
              >
                {favoritesExpanded ? 'Show fewer favorites' : `Show all ${favoriteList.length} favorites`}
              </button>
            )}
          </div>
        )}

        <AlertDialog open={confirmClearRecents} onOpenChange={setConfirmClearRecents}>
          <AlertDialogContent className="border-z-border bg-z-card text-z-ink">
            <AlertDialogHeader>
              <AlertDialogTitle>Clear recent searches?</AlertDialogTitle>
              <AlertDialogDescription className="text-z-ink/65">
                This removes all {recents.length} recent {recents.length === 1 ? 'search' : 'searches'} from this
                device. Your favorite words stay saved.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="border-z-border bg-z-ink/[0.03] text-z-ink hover:bg-z-ink/[0.05] hover:text-z-ink">
                Cancel
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  recentSearches.clear();
                  toast.success('Recent searches cleared');
                }}
                className="bg-z-danger text-z-on-color hover:bg-z-danger/90"
              >
                Clear history
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Browse letter index (offline) */}
        {isBrowsing && (
          <div className="mt-5">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {letters.map((letter) => (
                <button
                  key={letter}
                  onClick={() => {
                    setSelectedLetter(letter);
                    setBrowseExpanded(false);
                  }}
                  aria-label={`Browse entries under ${letter}`}
                  className={`h-9 w-9 shrink-0 rounded-xl border text-[15px] font-semibold transition ${
                    selectedLetter === letter
                      ? 'border-z-primary/40 bg-z-primary/10 text-z-primary'
                      : 'border-z-border bg-z-ink/[0.03] text-z-ink/60 hover:text-z-ink/85'
                  }`}
                >
                  {letter}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-z-ink/55">
              {fullBrowseData.length.toLocaleString()}{' '}
              {fullBrowseData.length === 1 ? 'entry' : 'entries'} under
              &ldquo;{selectedLetter}&rdquo;
            </p>
          </div>
        )}

        {/* Match count */}
        {trimmed && results.length > 0 && (
          <p className="mt-5 text-xs text-z-ink/55">
            {results.length === 60 ? '60+' : results.length} verified{' '}
            {results.length === 1 ? 'match' : 'matches'} for &ldquo;{trimmed}&rdquo;
          </p>
        )}

        {/* Results / browse list */}
        {(trimmed ? results : browseData).length > 0 && (
          <div className="mt-4 flex flex-col gap-2.5">
            {(trimmed ? results : browseData).map((entry, i) => (
              <ResultRow
                key={`${selectedLetter}-${i}-${entry.english}-${entry.pos}-${entry.zomi}`}
                entry={entry}
                query={trimmed}
                onOpen={setDetail}
                onCopy={copy}
                copyIcon={copyIcon(entry.zomi)}
                isFavorite={favoriteKeys.has(favoriteKey(entry))}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
        )}

        {/* Browse expansion toggle — the page stays light with a 4-entry preview */}
        {isBrowsing && fullBrowseData.length > BROWSE_PREVIEW_COUNT && (
          <button
            type="button"
            onClick={() => setBrowseExpanded((v) => !v)}
            className="mx-auto mt-4 block rounded-full border border-z-border bg-z-ink/[0.03] px-5 py-2 text-[13px] font-semibold text-z-primary transition hover:border-z-primary/30 hover:text-z-ink"
          >
            {browseExpanded
              ? 'Show fewer entries'
              : `Show all ${fullBrowseData.length.toLocaleString()} entries`}
          </button>
        )}

        {!isBrowsing && results.length === 0 && !(needsAI || isAskingAI || aiResult || aiError) && (
          <div className="flex flex-col items-center py-12 text-center" role="status">
            <SearchX className="h-10 w-10 text-z-ink/50" aria-hidden="true" />
            <p className="mt-3 text-[17px] font-semibold">{t('No matches')}</p>
            <p className="mt-1 text-[15px] text-z-ink/75">{t('Check the spelling or try another word.')}</p>
          </div>
        )}

        {/* AI fallback */}
        {(needsAI || isAskingAI || aiResult || aiError) && (
          <GlassCard className="mt-4 !border-z-gold/25 !bg-z-gold/[0.04]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-z-gold" />
              <p className="text-[15px] font-semibold text-z-ink/70">
                No verified entry for &ldquo;{trimmed}&rdquo;
              </p>
            </div>
            {isAskingAI ? (
              <div className="mt-4 flex items-center gap-3">
                <Loader2 className="h-4 w-4 animate-spin text-z-gold" />
                <span className="text-[15px] text-z-ink/60">Asking Zomi AI...</span>
              </div>
            ) : aiResult ? (
              <div className="mt-4">
                <p className="text-[17px] font-semibold leading-relaxed text-z-ink">{aiResult}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-z-gold/35 bg-z-gold/10 px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide text-z-gold">
                    <Sparkles className="h-3 w-3" /> Zomi AI
                  </span>
                  <button
                    onClick={() => copy(aiResult)}
                    aria-label="Copy AI result"
                    className="rounded-full bg-z-ink/[0.03] p-2 transition hover:bg-z-ink/[0.05]"
                  >
                    {copyIcon(aiResult)}
                  </button>
                </div>
              </div>
            ) : aiError ? (
              <p className="mt-4 text-[15px] text-z-ink/60">{aiError}</p>
            ) : null}
          </GlassCard>
        )}

        {/* Expanded entry detail: definition, grammatical category, AI example
            sentences and related terms from the verified dataset. */}
        {detail && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
            onClick={() => setDetail(null)}
          >
            <div
              role="dialog"
              aria-label={`Details for ${detail.english}`}
              className="max-h-[86vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-z-border bg-z-card p-6 shadow-2xl sm:rounded-3xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-[22px] font-semibold tracking-tight text-z-ink">{detail.english}</h2>
                <FavoriteButton
                  className="ml-auto"
                  entry={detail}
                  active={favoriteKeys.has(favoriteKey(detail))}
                  onToggle={toggleFavorite}
                />
                <button
                  onClick={() => setDetail(null)}
                  aria-label="Close details"
                  className="shrink-0 rounded-full p-1 text-z-ink/60 transition hover:bg-z-ink/[0.05] hover:text-z-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full border px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide"
                  style={{
                    color: CATEGORY_COLORS[detail.category] ?? 'rgb(var(--z-ink) / 0.6)',
                    borderColor: `color-mix(in srgb, ${CATEGORY_COLORS[detail.category] ?? 'rgb(var(--z-ink) / 0.6)'} 33%, transparent)`,
                    backgroundColor: `color-mix(in srgb, ${CATEGORY_COLORS[detail.category] ?? 'rgb(var(--z-ink) / 0.6)'} 13%, transparent)`,
                  }}
                >
                  {posLabel(detail)}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-z-green/35 bg-z-green/10 px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-z-green">
                  <BadgeCheck className="h-3 w-3" /> Verified
                </span>
              </div>

              <p className="mt-5 mb-2 text-[12px] font-semibold uppercase tracking-widest text-z-ink/55">
                Definition
              </p>
              <div className="flex items-center gap-3">
                <p className="flex-1 text-xl font-semibold leading-relaxed text-z-primary">
                  {detail.zomi}
                </p>
                <button
                  onClick={() => copy(detail.zomi)}
                  aria-label="Copy definition"
                  className="shrink-0 rounded-full bg-z-ink/[0.03] p-2 transition hover:bg-z-ink/[0.05]"
                >
                  {copyIcon(detail.zomi)}
                </button>
              </div>

              <p className="mt-5 mb-2 text-[12px] font-semibold uppercase tracking-widest text-z-ink/55">
                Grammatical category
              </p>
              <p className="text-[15px] font-semibold capitalize text-z-ink">{detail.category}</p>
              <p className="mt-1 text-[15px] leading-relaxed text-z-ink/60">
                {CATEGORY_DESCRIPTIONS[detail.category] ??
                  'A word that does not fit the standard grammatical categories.'}
              </p>

              <p className="mt-5 mb-2 text-[12px] font-semibold uppercase tracking-widest text-z-ink/55">
                Example sentences
              </p>
              {examplesPhase === 'loading' ? (
                <div className="flex items-center gap-3">
                  <Loader2 className="h-4 w-4 animate-spin text-z-gold" />
                  <span className="text-[15px] text-z-ink/60">Asking Zomi AI...</span>
                </div>
              ) : examplesPhase === 'error' ? (
                <p className="text-[15px] leading-relaxed text-z-ink/60">
                  Examples need an internet connection — the dictionary itself works offline.
                </p>
              ) : (
                <div>
                  {detailExamples.map((example, i) => (
                    <button
                      key={`${example.english}-${i}`}
                      onClick={() => copy(example.zomi)}
                      aria-label={`Copy Zomi example: ${example.zomi}`}
                      className="mb-2.5 block w-full rounded-xl border border-z-border bg-z-card p-3 text-left transition hover:bg-z-ink/[0.04]"
                    >
                      <p className="text-[15px] text-z-ink">{example.english}</p>
                      <p className="mt-1 text-[15px] text-z-primary">{example.zomi}</p>
                    </button>
                  ))}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-z-gold/35 bg-z-gold/10 px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide text-z-gold">
                    <Sparkles className="h-3 w-3" /> Zomi AI
                  </span>
                </div>
              )}

              {detailRelated.length > 0 && (
                <>
                  <p className="mt-5 mb-1 text-[12px] font-semibold uppercase tracking-widest text-z-ink/55">
                    Related terms
                  </p>
                  <div className="flex flex-col">
                    {detailRelated.map((related) => (
                      <button
                        key={`${related.english}-${related.pos}`}
                        onClick={() => setDetail(related)}
                        aria-label={`Open details for ${related.english}`}
                        className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 text-left transition hover:bg-z-ink/[0.03]"
                      >
                        <span className="shrink-0 text-[15px] font-semibold text-z-ink">
                          {related.english}
                        </span>
                        <span className="text-z-ink/55">→</span>
                        <span className="truncate text-[15px] text-z-primary">{related.zomi}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

      </div>
    </SiteLayout>
  );
}

function ResultRow({
  entry,
  query,
  onOpen,
  onCopy,
  copyIcon,
  isFavorite,
  onToggleFavorite,
}: {
  entry: DictionaryEntry;
  /** Current search input — matching substrings are rendered bold/accented. */
  query: string;
  onOpen: (entry: DictionaryEntry) => void;
  onCopy: (text: string) => void;
  copyIcon: React.ReactNode;
  isFavorite: boolean;
  onToggleFavorite: (entry: DictionaryEntry) => void;
}) {
  /** Renders text with every occurrence of the query bolded and accented. */
  const highlight = (text: string, matchClass: string) =>
    highlightParts(text, query).map((part, i) =>
      part.match ? (
        <mark key={i} className={`bg-transparent font-semibold ${matchClass}`}>
          {part.text}
        </mark>
      ) : (
        <span key={i}>{part.text}</span>
      )
    );
  const color = CATEGORY_COLORS[entry.category] ?? 'rgb(var(--z-ink) / 0.6)';
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(entry)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(entry);
        }
      }}
      className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-z-border bg-z-ink/[0.03] p-4 text-left backdrop-blur-md transition hover:border-z-border hover:bg-z-ink/[0.04]"
      aria-label={`${entry.english}, ${entry.pos}, ${entry.zomi}. Verified. Open details.`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold text-z-ink">{highlight(entry.english, 'text-z-primary')}</span>
          <span
            className="rounded-full border px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide"
            style={{ color, borderColor: `color-mix(in srgb, ${color} 33%, transparent)`, backgroundColor: `color-mix(in srgb, ${color} 13%, transparent)` }}
          >
            {posLabel(entry)}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-z-green/35 bg-z-green/10 px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-z-green">
            <BadgeCheck className="h-3 w-3" /> Verified
          </span>
        </div>
        <p className="mt-1.5 text-[15px] leading-relaxed text-z-primary">{highlight(entry.zomi, 'text-z-ink')}</p>
      </div>
      <FavoriteButton entry={entry} active={isFavorite} onToggle={onToggleFavorite} />
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCopy(entry.zomi);
        }}
        aria-label={`Copy ${entry.zomi}`}
        className="shrink-0 rounded-full p-2 transition hover:bg-z-ink/[0.05]"
      >
        {copyIcon}
      </button>
    </div>
  );
}

/** Star that saves a dictionary word to Favorites on this device. */
function FavoriteButton({
  entry,
  active,
  onToggle,
  className = '',
}: {
  entry: DictionaryEntry;
  active: boolean;
  onToggle: (entry: DictionaryEntry) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle(entry);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      aria-pressed={active}
      aria-label={active ? `Remove ${entry.english} from Favorites` : `Save ${entry.english} to Favorites`}
      className={`shrink-0 rounded-full p-2 transition hover:bg-z-ink/[0.05] active:scale-90 ${className}`}
    >
      <Star
        className={`h-4 w-4 transition-colors ${active ? 'fill-z-gold text-z-gold' : 'text-z-ink/55'}`}
      />
    </button>
  );
}
