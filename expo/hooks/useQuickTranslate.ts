import { useCallback } from 'react';

import { offlineLookup } from '@/constants/offlineDictionary';
import { useAuth } from '@/contexts/AuthContext';
import { useGlossary } from '@/contexts/GlossaryContext';
import { useTranslationCache } from '@/contexts/TranslationCacheContext';
import { getAnonymousId } from '@/lib/anonymousId';
import { useStreamingTranslation } from '@/hooks/useStreamingTranslation';

export type QuickLanguage = 'zomi' | 'english';

export interface QuickResult {
  ok: boolean;
  text: string;
  /** "verified" when it came from the dictionary or a confident cached answer. */
  source: 'verified' | 'ai' | 'offline' | 'error';
  /** For errors: an English message (pass through t()). */
  message?: string;
  limit?: boolean;
}

/**
 * One-shot translation for the voice, camera and conversation screens. Uses the
 * same server path as the home screen (verified dictionary first, AI only for
 * what it lacks, guest word allowance applied), and saves results to history.
 * Falls back to the offline dictionary when the server can't be reached.
 */
export function useQuickTranslate() {
  const stream = useStreamingTranslation();
  const cache = useTranslationCache();
  const glossary = useGlossary();
  const { user, getAccessToken } = useAuth();

  const translate = useCallback(
    async (text: string, source: QuickLanguage, target: QuickLanguage, options?: { save?: boolean }): Promise<QuickResult> => {
      const clean = text.trim();
      if (!clean) return { ok: false, text: '', source: 'error', message: 'Nothing to translate.' };

      const hit = cache.lookup(clean, target);
      if (hit && (hit.confidence ?? 0) >= 90) {
        return { ok: true, text: hit.translatedText, source: /verified|dictionary|correction|phrase/i.test(hit.model ?? '') ? 'verified' : 'ai' };
      }

      let failure = '';
      try {
        const authToken = (await getAccessToken()) ?? undefined;
        const result = await stream.start(clean, target, {
          sourceLanguage: source,
          extraGlossary: glossary.asRecord(),
          authToken,
          anonymousId: await getAnonymousId(),
        });
        if (result.ok && result.text) {
          const conf = result.confidence > 0 ? result.confidence : 95;
          if (options?.save !== false) {
            cache.save({
              sourceText: clean,
              translatedText: result.text,
              sourceLanguage: source,
              targetLanguage: target,
              confidence: conf,
              model: result.model ?? 'ai',
            });
          }
          const verified = !!result.model && /verified|dictionary|correction|phrase/i.test(result.model);
          return { ok: true, text: result.text, source: verified ? 'verified' : 'ai' };
        }
        failure = result.error ?? '';
        if (failure === 'cancelled') return { ok: false, text: '', source: 'error', message: '' };
        if (/word.?limit/i.test(failure) || (!user && /401|unauthorized|sign.?in/i.test(failure))) {
          return {
            ok: false,
            text: '',
            source: 'error',
            limit: true,
            message: "You've used today's free words. Sign in for unlimited translation, or come back tomorrow.",
          };
        }
        if (/401|unauthorized|sign.?in/i.test(failure)) {
          return { ok: false, text: '', source: 'error', message: 'Your session expired. Please sign in again from Settings.' };
        }
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
      }

      const dict = offlineLookup(clean, source, target, glossary.asRecord());
      if (dict) return { ok: true, text: dict.translation, source: 'offline' };
      if (hit) return { ok: true, text: hit.translatedText, source: 'offline' };

      const msg = /429|rate.?limit|quota/i.test(failure)
        ? 'Please wait a moment and try again.'
        : /network|fetch/i.test(failure)
          ? 'Network error. Please check your internet connection.'
          : 'Translation failed. Please try again.';
      return { ok: false, text: '', source: 'error', message: msg };
    },
    [cache, glossary, getAccessToken, stream, user]
  );

  return { translate, cancel: stream.cancel };
}
