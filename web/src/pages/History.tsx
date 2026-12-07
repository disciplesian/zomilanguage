import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Copy, History as HistoryIcon, Search, Star, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { SiteLayout, GlassCard } from '@/components/SiteLayout';
import { history, useHistory } from '@/lib/history';
import { cn } from '@/lib/utils';
import { useUiLanguage } from '@/lib/i18n';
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

type Filter = 'all' | 'favorites' | 'toEnglish' | 'toZomi';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'toEnglish', label: 'Zomi → English' },
  { id: 'toZomi', label: 'English → Zomi' },
];

const HistoryPage = () => {
  const items = useHistory();
  const { t } = useUiLanguage();
  const [query, setQuery] = useState<string>('');
  const [filter, setFilter] = useState<Filter>('all');
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (filter === 'favorites' && !i.isFavorite) return false;
      if (filter === 'toEnglish' && i.targetLanguage !== 'english') return false;
      if (filter === 'toZomi' && i.targetLanguage !== 'zomi') return false;
      return !q || i.sourceText.toLowerCase().includes(q) || i.translatedText.toLowerCase().includes(q);
    });
  }, [items, query, filter]);

  return (
    <SiteLayout>
      <div className="mx-auto w-full max-w-3xl px-4 pt-5 sm:px-6 md:pt-10">
        <div className="mb-4 flex items-center">
          <h1 className="flex-1 text-[22px] font-semibold tracking-tight sm:text-[22px]">{t('History')}</h1>
          {items.length > 0 && (
            <button type="button" onClick={() => setConfirmClear(true)} className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-z-danger hover:bg-z-ink/[0.03]">
              {t('Clear all')}
            </button>
          )}
        </div>

        <div className="mb-3 flex items-center gap-2 rounded-2xl border border-z-border bg-z-card px-4">
          <Search className="h-5 w-5 text-z-ink/60" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search history')}
            aria-label={t('Search history')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="min-h-12 flex-1 bg-transparent text-base text-z-ink placeholder:text-z-ink/60 focus:outline-none"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="flex h-9 w-9 items-center justify-center rounded-full text-z-ink/60 hover:bg-z-ink/[0.05]">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                'min-h-9 shrink-0 rounded-full border px-4 text-[15px] font-semibold',
                filter === f.id ? 'border-z-primary/50 bg-z-primary/15 text-z-primary' : 'border-z-border bg-z-card text-z-ink/80'
              )}
            >
              {f.id === 'all' ? t('All') : f.id === 'favorites' ? t('Favorites') : f.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-center">
            <HistoryIcon className="h-12 w-12 text-z-ink/60" aria-hidden="true" />
            <p className="mt-3 text-xl font-semibold">{items.length === 0 ? t('No history yet') : t('No matches')}</p>
            <p className="mt-1 text-z-ink/75">
              {items.length === 0 ? t('Your translations will appear here.') : t('Try a different word or filter.')}
            </p>
            {items.length === 0 && (
              <Link to="/" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-z-primary px-5 text-[15px] font-semibold text-z-on-primary">
                {t('Start translating')}
              </Link>
            )}
          </div>
        ) : (
          <ul className="space-y-3">
            {filtered.map((item) => (
              <li key={item.id}>
                <GlassCard tint="purple" className="p-4">
                  <div className="flex items-center text-xs text-z-ink/70">
                    <span className="flex-1 font-semibold">
                      {item.sourceLanguage === 'zomi' ? 'Zomi' : 'English'} → {item.targetLanguage === 'zomi' ? 'Zomi' : 'English'}
                    </span>
                    <time>{new Date(item.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  </div>
                  <p className="mt-2 line-clamp-3 text-z-ink/80">{item.sourceText}</p>
                  <p className="mt-1 line-clamp-4 font-semibold">{item.translatedText}</p>
                  <div className="mt-2 flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => history.toggleFavorite(item.id)}
                      aria-label={item.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                      className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-z-ink/[0.05]"
                    >
                      <Star className={cn('h-5 w-5', item.isFavorite ? 'fill-z-gold text-z-gold' : 'text-z-ink/70')} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(item.translatedText).then(() => toast.success(t('Copied')));
                      }}
                      aria-label="Copy translation"
                      className="flex h-11 w-11 items-center justify-center rounded-full text-z-primary hover:bg-z-ink/[0.05]"
                    >
                      <Copy className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => history.remove(item.id)}
                      aria-label={t('Delete')}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-z-danger hover:bg-z-ink/[0.05]"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </div>
                </GlassCard>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent className="border-z-border bg-z-card text-z-ink">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Clear all history?')}</AlertDialogTitle>
            <AlertDialogDescription className="text-z-ink/75">
              This removes every saved translation in this browser. It can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-z-border bg-transparent text-z-ink hover:bg-z-ink/[0.05]">{t('Cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={() => history.clear()} className="bg-z-danger text-z-on-color hover:bg-z-danger/90">
              {t('Clear all')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SiteLayout>
  );
};

export default HistoryPage;
