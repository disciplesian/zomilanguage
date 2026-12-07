import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import {
  deleteAnnouncement,
  fetchAdminAnnouncements,
  saveAnnouncement,
  type Announcement,
  type AnnouncementPlatform,
} from '@/lib/portalApi';
import { AnnouncementPreview } from './AnnouncementPreview';
import { Btn, Empty, ErrorBox, Loading, errorText, formatWhen, inputClass, type TokenGetter } from './moderationUi';

const PLATFORMS: { id: AnnouncementPlatform; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'web', label: 'Website' },
];

/** "YYYY-MM-DD" in the admin's time zone, for <input type="date">. */
function toDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fromDay(day: string, endOfDay: boolean): string | null {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  const date = endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function status(a: Announcement): { label: string; live: boolean } {
  const now = Date.now();
  if (a.endsAt && new Date(a.endsAt).getTime() < now) return { label: 'Ended', live: false };
  if (new Date(a.startsAt).getTime() > now) return { label: `Starts ${formatWhen(a.startsAt)}`, live: false };
  return { label: 'Live', live: true };
}

interface Draft {
  id?: string;
  title: string;
  body: string;
  platform: AnnouncementPlatform;
  start: string;
  end: string;
}

const EMPTY: Draft = { title: '', body: '', platform: 'all', start: '', end: '' };

/** Banners at the top of the apps and the website. Admins write them; all staff can see them. */
const Announcements = ({ token, canEdit }: { token: TokenGetter; canEdit: boolean }) => {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: async () => fetchAdminAnnouncements(await token()),
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin-announcements'] });

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      if (!d.title.trim() || !d.body.trim()) throw new Error('Add a title and a message.');
      if (d.start && d.end && d.end < d.start) throw new Error('The end date must be after the start date.');
      await saveAnnouncement(await token(), {
        id: d.id,
        title: d.title.trim(),
        body: d.body.trim(),
        platform: d.platform,
        startsAt: fromDay(d.start, false),
        endsAt: fromDay(d.end, true),
      });
    },
    onSuccess: (_r, d) => {
      toast.success(d.id ? 'Announcement updated.' : 'Announcement saved. Apps show it within a few minutes.');
      setDraft(null);
      refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not save the announcement.')),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => deleteAnnouncement(await token(), id),
    onSuccess: () => {
      toast.success('Announcement deleted.');
      refresh();
    },
    onError: (e) => toast.error(errorText(e, 'Could not delete the announcement.')),
  });

  const rows = query.data ?? [];

  return (
    <GlassCard className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-[#ffd000]" />
          <h2 className="text-[17px] font-semibold">Announcements</h2>
        </div>
        {canEdit && !draft ? (
          <Btn onClick={() => setDraft({ ...EMPTY })}>
            <Plus className="h-4 w-4" /> New announcement
          </Btn>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-white/45">
        Shown as a banner at the top of the apps and the website. People can close it.
        {canEdit ? '' : ' Only admins can create or change announcements.'}
      </p>

      {draft ? (
        <form
          className="mt-4 rounded-xl border border-[#ffd000]/25 bg-black/20 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft);
          }}
        >
          <label className="block text-xs text-white/55">
            Title
            <input
              autoFocus
              maxLength={80}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="mt-3 block text-xs text-white/55">
            Message
            <textarea
              rows={3}
              maxLength={500}
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              className={`${inputClass} mt-1 resize-y`}
            />
          </label>
          <fieldset className="mt-3">
            <legend className="text-xs text-white/55">Who sees it</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={draft.platform === p.id}
                  onClick={() => setDraft({ ...draft, platform: p.id })}
                  className={`rounded-full border px-3 py-1 text-xs font-medium ${
                    draft.platform === p.id
                      ? 'border-[#ffd000] bg-[#ffd000] text-[#10131f]'
                      : 'border-white/15 text-white/65 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </fieldset>
          <AnnouncementPreview title={draft.title} body={draft.body} platform={draft.platform} />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-white/55">
              Starts (empty = now)
              <input
                type="date"
                value={draft.start}
                onChange={(e) => setDraft({ ...draft, start: e.target.value })}
                className={`${inputClass} mt-1 [color-scheme:dark]`}
              />
            </label>
            <label className="text-xs text-white/55">
              Ends (empty = no end)
              <input
                type="date"
                value={draft.end}
                onChange={(e) => setDraft({ ...draft, end: e.target.value })}
                className={`${inputClass} mt-1 [color-scheme:dark]`}
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Btn type="submit" busy={save.isPending} disabled={!draft.title.trim() || !draft.body.trim()}>
              {draft.id ? 'Save changes' : 'Publish announcement'}
            </Btn>
            <Btn tone="quiet" onClick={() => setDraft(null)}>
              Cancel
            </Btn>
          </div>
        </form>
      ) : null}

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox message={errorText(query.error, 'Could not load announcements.')} />
      ) : rows.length === 0 ? (
        <Empty>No announcements yet.</Empty>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map((a) => {
            const s = status(a);
            return (
              <div key={a.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      s.live ? 'bg-[#00e08a]/15 text-[#7dffbe]' : 'bg-white/10 text-white/55'
                    }`}
                  >
                    {s.label}
                  </span>
                  <span className="text-xs text-white/45">
                    {PLATFORMS.find((p) => p.id === a.platform)?.label ?? a.platform}
                    {a.endsAt ? ` · until ${formatWhen(a.endsAt)}` : ''}
                  </span>
                </div>
                <p className="mt-2 text-[15px] font-semibold">{a.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-[15px] text-white/75">{a.body}</p>
                {canEdit ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Btn
                      tone="quiet"
                      onClick={() =>
                        setDraft({
                          id: a.id,
                          title: a.title,
                          body: a.body,
                          platform: a.platform,
                          start: toDay(a.startsAt),
                          end: toDay(a.endsAt),
                        })
                      }
                    >
                      <Pencil className="h-4 w-4" /> Edit
                    </Btn>
                    <Btn
                      tone="danger"
                      busy={remove.isPending && remove.variables === a.id}
                      onClick={() => {
                        if (window.confirm(`Delete “${a.title}”? People will stop seeing it.`)) remove.mutate(a.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </Btn>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
};

export default Announcements;
