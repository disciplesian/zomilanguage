import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { useQuickTranslate } from '@/hooks/useQuickTranslate';

const KEY = '@zomi_phrasebook_reveals_v1';
const MAX_AGE = 14 * 86_400_000;

export interface Reveal {
  text: string;
  source: 'verified' | 'ai' | 'offline';
  at: number;
}

type State = Record<string, Reveal>;

/**
 * Zomi for phrasebook phrases not in the trusted glossary, fetched once through
 * the verified-first engine and kept on the phone. Entries refresh after two
 * weeks so admin corrections reach people who looked earlier.
 */
export function usePhraseReveal() {
  const quick = useQuickTranslate();
  const [reveals, setReveals] = useState<State>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string; limit?: boolean } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as State;
        const now = Date.now();
        const fresh: State = {};
        for (const [k, v] of Object.entries(parsed)) if (v && typeof v.text === 'string' && now - v.at < MAX_AGE) fresh[k] = v;
        setReveals((cur) => ({ ...fresh, ...cur }));
      })
      .catch(() => undefined);
  }, []);

  const reveal = useCallback(
    async (id: string, english: string): Promise<Reveal | null> => {
      setBusy(id);
      setError(null);
      const r = await quick.translate(english, 'english', 'zomi', { save: false });
      setBusy(null);
      if (!r.ok || r.source === 'error') {
        if (r.message) setError({ id, message: r.message, limit: r.limit });
        return null;
      }
      const next: Reveal = { text: r.text, source: r.source, at: Date.now() };
      setReveals((cur) => {
        const all = { ...cur, [id]: next };
        // Offline answers are not kept, so the real one is fetched next time.
        const toStore: State = {};
        for (const [k, v] of Object.entries(all)) if (v.source !== 'offline') toStore[k] = v;
        AsyncStorage.setItem(KEY, JSON.stringify(toStore)).catch(() => undefined);
        return all;
      });
      if (__DEV__) console.log('phrase_reveal id=', id, 'source=', r.source);
      return next;
    },
    [quick]
  );

  return { reveals, reveal, busy, error };
}
