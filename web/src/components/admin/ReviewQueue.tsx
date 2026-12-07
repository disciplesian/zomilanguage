import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Inbox, Pencil, X } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import { decideSuggestion, fetchModeration, type SuggestionRow } from '@/lib/portalApi';
import { Btn, Count, Empty, ErrorBox, Loading, errorText, formatWhen, inputClass, type TokenGetter } from './moderationUi';

type Mode = { id: string; kind: 'edit' | 'reject' } | null;

/**
 * Word suggestions from the apps. Editors approve (as sent or edited) and the
 * word becomes a verified Zomi → English answer for everyone within a minute.
 * Moderators and editors can reject with a note.
 */
const ReviewQueue = ({ token, canApprove }: { token: TokenGetter; canApprove: boolean }) => {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await token()),
    refetchInterval: 60_000,
  });
  const [mode, setMode] = useState<Mode>(null);
  const [zomi, setZomi] = useState('');
  const [english, setEnglish] = useState('');
  const [note, setNote] = useState('');

  const decide = useMutation({
    mutationFn: async (input: { row: SuggestionRow; decision: 'approved' | 'rejected'; edited?: boolean }) => {
      const t = await token();
      if (input.decision === 'rejected') {
        return decideSuggestion(t, { id: input.row.id, decision: 'rejected', note: note.trim() || undefined });
      }
      if (input.edited) {
        if (!zomi.trim() || !english.trim()) throw new Error('Fill in both the Zomi word and the English meaning.');
        return decideSuggestion(t, { id: input.row.id, decision: 'approved', zomi: zomi.trim(), english: english.trim() });
      }
      return decideSuggestion(t, { id: input.row.id, decision: 'approved' });
    },
    onSuccess: (_d, input) => {
      toast.success(
        input.decision === 'approved'
          ? `“${input.edited ? zomi.trim() : input.row.zomi}” is now verified. Apps get it within a minute.`
          : 'Suggestion rejected.'
      );
      setMode(null);
      setNote('');
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => toast.error(errorText(e, 'Could not save the decision.')),
  });

  const rows = query.data?.suggestions ?? [];
  const busyId = decide.isPending ? decide.variables?.row.id : null;

  return (
    <GlassCard className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Inbox className="h-5 w-5 text-[#7dffbe]" />
          <h2 className="text-[17px] font-semibold">Review queue</h2>
        </div>
        <Count n={rows.length} label="waiting" />
      </div>
      <p className="mt-2 text-xs text-white/45">
        Words people suggested in the apps. An approved word becomes a verified Zomi → English answer that wins over
        the AI.
        {canApprove ? '' : ' Only editors can approve; you can reject spam.'}
      </p>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox message={errorText(query.error, 'Could not load the queue.')} />
      ) : rows.length === 0 ? (
        <Empty>Nothing waiting. New word suggestions show up here.</Empty>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map((row) => {
            const editing = mode?.id === row.id && mode.kind === 'edit';
            const rejecting = mode?.id === row.id && mode.kind === 'reject';
            const busy = busyId === row.id;
            return (
              <div key={row.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                {editing ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-xs text-white/55">
                      Zomi
                      <input value={zomi} onChange={(e) => setZomi(e.target.value)} className={`${inputClass} mt-1`} />
                    </label>
                    <label className="text-xs text-white/55">
                      English
                      <input
                        value={english}
                        onChange={(e) => setEnglish(e.target.value)}
                        className={`${inputClass} mt-1`}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <p className="text-base font-semibold text-white">{row.zomi}</p>
                    <p className="text-base text-[#7df6ff]">{row.english}</p>
                    {row.partOfSpeech ? <span className="text-xs text-white/45">{row.partOfSpeech}</span> : null}
                  </div>
                )}
                {row.example ? <p className="mt-2 text-[15px] italic text-white/65">“{row.example}”</p> : null}
                <p className="mt-2 text-xs text-white/40">
                  {row.by} · {formatWhen(row.createdAt)}
                </p>

                {rejecting ? (
                  <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      decide.mutate({ row, decision: 'rejected' });
                    }}
                  >
                    <input
                      autoFocus
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Why? (private, optional)"
                      maxLength={300}
                      className={`${inputClass} min-w-[200px] flex-1`}
                    />
                    <Btn type="submit" tone="danger" busy={busy}>
                      Reject
                    </Btn>
                    <Btn tone="quiet" onClick={() => setMode(null)}>
                      Cancel
                    </Btn>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {editing ? (
                      <>
                        <Btn tone="success" busy={busy} onClick={() => decide.mutate({ row, decision: 'approved', edited: true })}>
                          <Check className="h-4 w-4" /> Approve edited
                        </Btn>
                        <Btn tone="quiet" onClick={() => setMode(null)}>
                          Cancel
                        </Btn>
                      </>
                    ) : (
                      <>
                        {canApprove ? (
                          <>
                            <Btn tone="success" busy={busy} onClick={() => decide.mutate({ row, decision: 'approved' })}>
                              <Check className="h-4 w-4" /> Approve
                            </Btn>
                            <Btn
                              tone="quiet"
                              onClick={() => {
                                setZomi(row.zomi);
                                setEnglish(row.english);
                                setMode({ id: row.id, kind: 'edit' });
                              }}
                            >
                              <Pencil className="h-4 w-4" /> Edit, then approve
                            </Btn>
                          </>
                        ) : null}
                        <Btn
                          tone="danger"
                          onClick={() => {
                            setNote('');
                            setMode({ id: row.id, kind: 'reject' });
                          }}
                        >
                          <X className="h-4 w-4" /> Reject
                        </Btn>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
};

export default ReviewQueue;
