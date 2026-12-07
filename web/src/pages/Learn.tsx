import { useState } from 'react';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Volume2, Sparkles, BookOpen, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard, PageHeader } from '@/components/SiteLayout';
import { getAnonymousId } from '@/lib/anonymousId';
import { streamTranslation } from '@/lib/portalApi';
import { useAuth } from '@/lib/auth';
import { useUiLanguage } from '@/lib/i18n';
import { markSeen, PHRASEBOOK, speakEnglish, seenCount, visibleTopics, wordOfDay, type Phrase, type PhraseTopic } from '@/lib/learn';
import { cn } from '@/lib/utils';

const CONSENT_KEY = 'zomi_ai_consent_v1';
const learnRoute = getRouteApi('/learn');

/** Learn: the word of the day and the phrasebook, mirroring the mobile apps. */
export default function LearnPage() {
  const { t } = useUiLanguage();
  const { topic: openTopicId } = learnRoute.useSearch();
  const topic = PHRASEBOOK.find((x) => x.id === openTopicId) ?? null;
  const word = wordOfDay();

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-6 sm:px-6">
      <PageHeader title={t('Learn')} subtitle={t('A few minutes a day builds your Zomi.')} />
      <div className="-mt-1 mb-4 flex justify-end">
        <Link
          to="/dictionary"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-z-border bg-z-card px-4 text-[15px] font-semibold transition-transform active:scale-[0.97] motion-reduce:active:scale-100"
        >
          <BookOpen className="h-5 w-5 text-z-hibiscus" aria-hidden="true" />
          {t('Open Dictionary')}
        </Link>
      </div>
      {topic ? (
        <PhraseTopicView topic={topic} />
      ) : (
        <>
          {word && <WordOfDayCard word={word} />}
          <h2 className="mb-2 px-1 text-[17px] font-semibold">{t('Phrasebook topics')}</h2>
          <div className="space-y-2">
            {visibleTopics().map((x) => (
              <TopicRow key={x.id} topic={x} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Today's word, picked only from the verified dictionary pool. */
function WordOfDayCard({ word }: { word: { english: string; zomi: string; pos?: string | null } }) {
  const { t } = useUiLanguage();
  return (
    <GlassCard tint="yellow" className="mb-5">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-z-gold/15 text-z-gold">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-z-gold">{t('Word of the day')}</p>
          <p className="mt-1 text-[20px] font-semibold leading-tight text-z-ink">{word.zomi}</p>
          <p className="text-[15px] text-z-ink/70">
            {word.english}
            {word.pos ? ` · ${word.pos}` : ''}
          </p>
          <Link
            to="/dictionary"
            search={{ q: word.english }}
            className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-[13px] font-semibold text-z-gold underline-offset-4 hover:underline"
          >
            {t('Look it up')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <button
          type="button"
          onClick={() => speakEnglish(word.english)}
          aria-label={t('Hear English')}
          className="flex h-11 w-11 items-center justify-center rounded-full text-z-ink/70 transition-colors hover:bg-z-ink/[0.05]"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </GlassCard>
  );
}

function TopicRow({ topic }: { topic: PhraseTopic }) {
  const { t } = useUiLanguage();
  const seasonal = topic.id === 'christmas';
  const subtitle = seasonal
    ? t('%d of %d practised').replace('%d', String(seenCount(topic))).replace('%d', String(topic.phrases.length))
    : t('%d of %d phrases verified')
        .replace('%d', String(topic.phrases.filter((p) => p.zomi).length))
        .replace('%d', String(topic.phrases.length));
  return (
    <Link
      to="/learn"
      search={{ topic: topic.id }}
      className="z-card-shadow flex min-h-[72px] w-full items-center gap-3.5 rounded-[18px] border border-z-border bg-z-card p-4 text-left transition-transform active:scale-[0.99] motion-reduce:active:scale-100"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: `${topic.color}26`, color: topic.color }}
        aria-hidden="true"
      >
        {seasonal ? <Sparkles className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold text-z-ink">{t(topic.name)}</span>
        <span className="block text-[13px] leading-snug text-z-ink/60">{t(topic.blurb)}</span>
        <span className="mt-0.5 block text-[12px] font-medium" style={{ color: topic.color }}>
          {subtitle}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-z-ink/40" aria-hidden="true" />
    </Link>
  );
}

/** One topic's phrases. Verified Zomi shows straight away; the rest is translated on request. */
function PhraseTopicView({ topic }: { topic: PhraseTopic }) {
  const { t } = useUiLanguage();
  const seasonal = topic.id === 'christmas';
  return (
    <div>
      <Link
        to="/learn"
        search={{}}
        className="mb-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-[15px] font-semibold text-z-ink/75 hover:bg-z-ink/[0.04]"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        {t('Phrasebook')}
      </Link>
      <div className="mb-3 flex items-center gap-2 px-1 text-[13px] font-medium text-z-ink/60">
        <Sparkles className="h-4 w-4 text-z-green" aria-hidden="true" />
        {seasonal
          ? t('%d of %d practised').replace('%d', String(seenCount(topic))).replace('%d', String(topic.phrases.length))
          : t('%d of %d phrases verified')
              .replace('%d', String(topic.phrases.filter((p) => p.zomi).length))
              .replace('%d', String(topic.phrases.length))}
      </div>
      <div className="space-y-2.5">
        {topic.phrases.map((phrase) => (
          <PhraseCard key={phrase.id} phrase={phrase} />
        ))}
      </div>
    </div>
  );
}

function PhraseCard({ phrase }: { phrase: Phrase }) {
  const { t } = useUiLanguage();
  const { user, getAccessToken } = useAuth();
  const [shown, setShown] = useState<{ text: string } | null>(phrase.zomi ? { text: phrase.zomi } : null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [needsConsent, setNeedsConsent] = useState(false);

  const reveal = async (): Promise<void> => {
    if (!user && localStorage.getItem(CONSENT_KEY) !== '1') {
      setNeedsConsent(true);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const token = user ? await getAccessToken() : null;
      const result = await streamTranslation(
        { text: phrase.english, sourceLanguage: 'english', targetLanguage: 'zomi', token, anonymousId: getAnonymousId() },
        () => {},
      );
      setShown({ text: result.text });
      markSeen(phrase.id);
    } catch (err) {
      setFailed(true);
      toast.error(err instanceof Error ? err.message : t("That didn't work. Please try again."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="z-card-shadow rounded-[18px] border border-z-border bg-z-card p-4">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[15px] leading-snug text-z-ink/70">{phrase.english}</p>
        <button
          type="button"
          onClick={() => {
            markSeen(phrase.id);
            speakEnglish(phrase.english);
          }}
          aria-label={t('Hear English')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-z-ink/60 transition-colors hover:bg-z-ink/[0.05]"
        >
          <Volume2 className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {shown ? (
        <p className="mt-1 text-[20px] font-medium leading-snug text-z-ink">{shown.text}</p>
      ) : loading ? (
        <p className="mt-2 flex min-h-11 items-center gap-2 text-[13px] text-z-ink/60">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-z-ink/20 border-t-z-ink/60 motion-reduce:animate-none" aria-hidden="true" />
          {t('Translating…')}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => void reveal()}
          className={cn(
            'mt-1 flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-semibold transition-all active:scale-[0.97] motion-reduce:active:scale-100',
            failed ? 'border-z-danger/40 text-z-danger' : 'border-z-primary/30 bg-z-primary/[0.07] text-z-primary'
          )}
        >
          {failed ? t('Try again') : t('Show in Zomi')}
        </button>
      )}
      {needsConsent && (
        <p className="mt-2 text-[13px] leading-snug text-z-ink/60">
          {t('AI translation is off')} ·{' '}
          {t("This phrase isn't in the dictionary yet. Open Translate once and agree to AI translation to see it in Zomi.")}{' '}
          <Link
            to="/"
            search={{ text: phrase.english, from: 'english' }}
            className="font-semibold text-z-primary underline underline-offset-2"
          >
            {t('Open Translate')}
          </Link>
        </p>
      )}
    </div>
  );
}
