import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Loader2, RotateCcw, Save, UserCog } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import {
  fetchDocumentOverview,
  saveDocumentSettings,
  setUserDocumentLimit,
} from '@/lib/portalApi';

const n = (v: number | undefined): string => Number(v ?? 0).toLocaleString();

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
      <p className={`text-[22px] font-semibold ${tone}`}>{value}</p>
      <p className="mt-0.5 text-xs font-medium uppercase tracking-wider text-white/40">{label}</p>
      {hint && <p className="mt-1 text-[12px] text-white/40">{hint}</p>}
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-[#00f0ff]/60';

/** Monday 00:00 UTC after the given week start, shown in the admin's time. */
function nextReset(weekStart: string | undefined): string {
  if (!weekStart) return '—';
  const d = new Date(`${weekStart}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 7);
  return d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/**
 * Admin card: document usage this week, totals, the weekly limit and longest
 * document for everyone, and personal weekly limits for single users.
 */
const DocumentLimits = ({ token }: { token: () => Promise<string> }) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-documents'],
    queryFn: async () => fetchDocumentOverview(await token()),
    refetchInterval: 60_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-documents'] });

  // null = untouched, so the field shows the saved value.
  const [weeklyDraft, setWeekly] = useState<string | null>(null);
  const [maxWordsDraft, setMaxWords] = useState<string | null>(null);
  const [userId, setUserId] = useState('');
  const [userLimit, setUserLimit] = useState('');

  const settings = query.data?.settings;
  const weekly = weeklyDraft ?? (settings ? String(settings.weeklyLimit) : '');
  const maxWords = maxWordsDraft ?? (settings ? String(settings.maxWords) : '');

  const saveSettings = useMutation({
    mutationFn: async () => {
      const w = Number(weekly);
      const m = Number(maxWords);
      if (!Number.isInteger(w) || w < 0 || w > 1000) throw new Error('Weekly limit must be a whole number from 0 to 1,000.');
      if (!Number.isInteger(m) || m < 100 || m > 100000) throw new Error('Longest document must be 100 to 100,000 words.');
      await saveDocumentSettings(await token(), w, m);
    },
    onSuccess: () => {
      toast.success('Document limits saved. Apps use them right away.');
      setWeekly(null);
      setMaxWords(null);
      void refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not save.'),
  });

  const saveUser = useMutation({
    mutationFn: async (input: { userId: string; limit: number | null }) => {
      if (!input.userId.trim()) throw new Error('Enter a user ID.');
      if (input.limit !== null && (!Number.isInteger(input.limit) || input.limit < 0 || input.limit > 1000)) {
        throw new Error('Limit must be a whole number from 0 to 1,000.');
      }
      await setUserDocumentLimit(await token(), input.userId.trim(), input.limit);
    },
    onSuccess: (_d, input) => {
      toast.success(input.limit === null ? 'Personal limit removed.' : 'Personal limit saved.');
      setUserId('');
      setUserLimit('');
      void refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not save.'),
  });

  const data = query.data;
  const changed =
    !!settings && (weekly !== String(settings.weeklyLimit) || maxWords !== String(settings.maxWords));

  return (
    <GlassCard className="mt-6">
      <div className="flex items-center gap-2">
        <FileText className="h-5 w-5 text-[#00f0ff]" />
        <h2 className="text-[17px] font-semibold">Documents</h2>
      </div>
      <p className="mt-2 text-[12px] text-white/40">
        Signed-in users only. The weekly count resets every Monday at 00:00 UTC. Deleting a document does not give
        the allowance back.
      </p>

      {query.isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-[#00f0ff]" />
        </div>
      ) : query.isError || !data ? (
        <p className="mt-4 rounded-xl border border-[#ff5e5e]/30 bg-[#ff5e5e]/10 p-4 text-[15px] text-[#ffb3b3]">
          {query.error instanceof Error ? query.error.message : 'Could not load documents.'}
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              label="Documents this week"
              value={n(data.week.documents)}
              hint={`${n(data.week.people)} people · resets ${nextReset(data.week.start)}`}
              tone="text-[#7df6ff]"
            />
            <Tile label="Words this week" value={n(data.week.words)} tone="text-white" />
            <Tile
              label="Verified words, all documents"
              value={
                data.totals.wordsTotal > 0
                  ? `${Math.round((data.totals.wordsVerified / data.totals.wordsTotal) * 100)}%`
                  : '—'
              }
              hint={`${n(data.totals.wordsVerified)} of ${n(data.totals.wordsTotal)}`}
              tone="text-[#7dffbe]"
            />
            <Tile
              label="All documents"
              value={n(data.totals.documents)}
              hint={`${n(data.totals.done)} done · ${n(data.totals.translating)} in progress · ${n(data.totals.failed)} failed`}
              tone={data.totals.failed > 0 ? 'text-[#ffe066]' : 'text-white'}
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <form
              className="rounded-xl border border-white/10 bg-black/20 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                saveSettings.mutate();
              }}
            >
              <h3 className="text-[15px] font-semibold">Limits for everyone</h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-white/55">
                  Documents a week
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={weekly}
                    onChange={(e) => setWeekly(e.target.value)}
                    className={`${inputClass} mt-1`}
                  />
                </label>
                <label className="text-xs text-white/55">
                  Longest document (words)
                  <input
                    type="number"
                    min={100}
                    max={100000}
                    step={100}
                    value={maxWords}
                    onChange={(e) => setMaxWords(e.target.value)}
                    className={`${inputClass} mt-1`}
                  />
                </label>
              </div>
              <p className="mt-2 text-[12px] text-white/40">
                A longer document is offered split into parts. Only admins can change this; every change goes to the
                audit log.
              </p>
              <button
                type="submit"
                disabled={!changed || saveSettings.isPending}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#00f0ff] px-3 py-2 text-[15px] font-semibold text-[#10131f] transition-transform hover:scale-[1.02] disabled:opacity-40"
              >
                {saveSettings.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save limits
              </button>
            </form>

            <div className="rounded-xl border border-white/10 bg-black/20 p-4">
              <div className="flex items-center gap-2">
                <UserCog className="h-4 w-4 text-[#ffe066]" />
                <h3 className="text-[15px] font-semibold">Personal weekly limits</h3>
              </div>
              <form
                className="mt-3 flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveUser.mutate({ userId, limit: Number(userLimit) });
                }}
              >
                <input
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="User ID"
                  className={`${inputClass} min-w-[160px] flex-1`}
                />
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={userLimit}
                  onChange={(e) => setUserLimit(e.target.value)}
                  placeholder="A week"
                  className={`${inputClass} w-24`}
                />
                <button
                  type="submit"
                  disabled={saveUser.isPending || !userId.trim() || userLimit === ''}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#ffd000] px-3 py-2 text-[15px] font-semibold text-[#10131f] disabled:opacity-40"
                >
                  {saveUser.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Set
                </button>
              </form>
              <p className="mt-2 text-[12px] text-white/40">Copy the user ID from the Users list. 0 turns documents off for that person.</p>
              {data.userLimits.length === 0 ? (
                <p className="mt-3 text-[15px] text-white/45">Everyone uses the shared limit.</p>
              ) : (
                <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
                  {data.userLimits.map((u) => (
                    <div
                      key={u.userId}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[15px]">{u.email ?? u.userId}</p>
                        <p className="text-[12px] text-white/40">
                          {u.weeklyLimit} a week{u.email ? ` · ${u.userId}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={saveUser.isPending}
                        onClick={() => saveUser.mutate({ userId: u.userId, limit: null })}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-xs text-white/60 hover:text-white disabled:opacity-50"
                        title="Back to the shared limit"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </GlassCard>
  );
};

export default DocumentLimits;
