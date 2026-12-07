import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, X } from 'lucide-react';

import { fetchAnnouncements } from '@/lib/portalApi';

const STORAGE_KEY = 'zomi_dismissed_announcements';

function readDismissed(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** The first live website announcement the visitor has not closed. */
export function AnnouncementBanner() {
  // null until read in the browser, so the server render shows nothing.
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only readable after mount
    setDismissed(readDismissed());
  }, []);

  const query = useQuery({
    queryKey: ['announcements', 'web'],
    queryFn: fetchAnnouncements,
    enabled: dismissed !== null,
    staleTime: 5 * 60_000,
  });

  if (!dismissed) return null;
  const item = (query.data ?? []).find((a) => !dismissed.includes(a.id));
  if (!item) return null;

  const close = () => {
    const next = [...dismissed, item.id].slice(-50);
    setDismissed(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the banner simply comes back next visit.
    }
  };

  return (
    <div
      role="status"
      className="mx-auto mt-4 flex w-[calc(100%-2.5rem)] max-w-6xl items-start gap-3 rounded-2xl border border-[#ffd000]/30 bg-[#ffd000]/10 px-4 py-3"
    >
      <Megaphone className="mt-0.5 h-5 w-5 shrink-0 text-[#ffd000]" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">{item.title}</p>
        <p className="mt-0.5 whitespace-pre-wrap text-sm text-white/75">{item.body}</p>
      </div>
      <button
        onClick={close}
        aria-label="Close announcement"
        className="-m-1 rounded-lg p-2 text-white/55 hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
