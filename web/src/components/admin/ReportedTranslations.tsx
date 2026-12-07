import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Wrench, X } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import { fetchModeration, resolveReport, type ReportRow } from '@/lib/portalApi';
import {
  Btn,
  Count,
  Empty,
  ErrorBox,
  Loading,
  errorText,
  formatWhen,
  inputClass,
  langName,
  type TokenGetter,
} from './moderationUi';

/**
 * Translations people flagged as wrong, side by side. "Fix" saves the right
 * answer as a correction the translator always uses; moderators can dismiss.
 */
const ReportedTranslations = ({
  token,
  canFix,
  canDismiss,
}: {
  token: TokenGetter;
  canFix: boolean;
  canDismiss: boolean;
}) => {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await token()),
    refetchInterval: 60_000,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [fix, setFix] = useState('');

  const resolve = useMutation({
    mutationFn: async (input: { row: ReportRow; status: 'fixed' | 'dismissed' }) => {
      const t = await token();
      if (input.status === 'dismissed') return resolveReport(t, { id: input.row.id, status: 'dismissed' });
      if (!fix.trim()) throw new Error('Type the right translation first.');
      return resolveReport(t, {
        id: input.row.id,
        status: 'fixed',
        sourceText: input.row.sourceText,
        translation: fix.trim(),
        sourceLang: input.row.sourceLang,
        targetLang: input.row.targetLang,
      });
    },
    onSuccess: (_d, input) => {
      toast.success(
        input.status === 'fixed' ? 'Saved. Everyone gets the fixed translation within a minute.' : 'Report dismissed.'
      );
      setOpenId(null);
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
      void qc.invalidateQueries({ queryKey: ['admin-verified'] });
    },
    onError: (e) => toast.error(errorText(e, 'Could not update the report.')),
  });

  const rows = query.data?.reports ?? [];
  const busyId = resolve.isPending ? resolve.variables?.row.id : null;

  return (
    <GlassCard className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Flag className="h-5 w-5 text-[#ff9ecb]" />
          <h2 className="text-[17px] font-semibold">Reported translations</h2>
        </div>
        <Count n={rows.length} label="open" />
      </div>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox message={errorText(query.error, 'Could not load reports.')} />
      ) : rows.length === 0 ? (
        <Empty>No open reports. Translations people flag as wrong show up here.</Empty>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map((row) => {
            const fixing = openId === row.id;
            const busy = busyId === row.id;
            return (
              <div key={row.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium text-white/45">{langName(row.sourceLang)}</p>
                    <p className="mt-1 whitespace-pre-wrap text-[15px] text-white">{row.sourceText}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-white/45">{langName(row.targetLang)} · what the app said</p>
                    <p className="mt-1 whitespace-pre-wrap text-[15px] text-[#ffb3b3]">{row.translatedText}</p>
                  </div>
                </div>
                {row.reason ? (
                  <p className="mt-3 text-[15px] text-white/75">
                    <span className="text-xs text-white/45">Reason: </span>
                    {row.reason}
                  </p>
                ) : null}
                <p className="mt-2 text-xs text-white/40">
                  {row.signedIn ? 'Signed-in member' : 'Guest'} · {formatWhen(row.createdAt)}
                </p>

                {fixing ? (
                  <form
                    className="mt-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      resolve.mutate({ row, status: 'fixed' });
                    }}
                  >
                    <label className="text-xs text-white/55">
                      Right translation in {langName(row.targetLang)}
                      <textarea
                        autoFocus
                        rows={3}
                        value={fix}
                        onChange={(e) => setFix(e.target.value)}
                        className={`${inputClass} mt-1 resize-y`}
                      />
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Btn type="submit" busy={busy} disabled={!fix.trim()}>
                        Save as correction
                      </Btn>
                      <Btn tone="quiet" onClick={() => setOpenId(null)}>
                        Cancel
                      </Btn>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canFix ? (
                      <Btn
                        onClick={() => {
                          setFix(row.translatedText);
                          setOpenId(row.id);
                        }}
                      >
                        <Wrench className="h-4 w-4" /> Fix
                      </Btn>
                    ) : null}
                    {canDismiss ? (
                      <Btn tone="quiet" busy={busy} onClick={() => resolve.mutate({ row, status: 'dismissed' })}>
                        <X className="h-4 w-4" /> Dismiss
                      </Btn>
                    ) : null}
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

export default ReportedTranslations;
