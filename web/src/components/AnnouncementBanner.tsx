import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';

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

/** The website banner itself, with the app icon. The admin preview reuses it. */
export function AnnouncementCard({
  title,
  body,
  onClose,
  className = '',
}: {
  title: string;
  body: string;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={`flex items-start gap-3 rounded-2xl border border-[#ffd000]/30 bg-[#ffd000]/10 px-4 py-3 ${className}`}
    >
      <img src="/icon.png" alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-white/20" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-white">{title}</p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-[15px] text-white/75">{body}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        disabled={!onClose}
        aria-label="Close announcement"
        className="-m-1 rounded-lg p-2 text-white/55 hover:bg-white/10 hover:text-white disabled:pointer-events-none"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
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
    <AnnouncementCard
      title={item.title}
      body={item.body}
      onClose={close}
      className="mx-auto mt-4 w-[calc(100%-2.5rem)] max-w-6xl"
    />
  );
}
