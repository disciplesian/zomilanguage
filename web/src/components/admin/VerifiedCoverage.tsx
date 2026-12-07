import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BookCheck, Check, Loader2, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import { cn } from '@/lib/utils';
import {
  deleteCorrection,
  dismissMissingWord,
  fetchVerifiedCoverage,
  saveCorrection,
  type AnswerSourceKind,
  type MissingWordRow,
  type VerifiedCoverageData,
} from '@/lib/portalApi';

const KINDS: { kind: AnswerSourceKind; label: string; color: string }[] = [
  { kind: 'correction', label: 'Corrections', color: 'rgb(var(--z-gold))' },
  { kind: 'verified', label: 'Dictionary', color: 'rgb(var(--z-green))' },
  { kind: 'memory', label: 'Remembered', color: 'rgb(var(--z-tertiary))' },
  { kind: 'ai', label: 'AI', color: 'rgb(var(--z-tertiary))' },
];

const pct = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';

const otherSide = (source: string): string => (source === 'zomi' ? 'english' : 'zomi');
const sideLabel = (s: string): string => (s === 'zomi' ? 'Zomi' : s === 'english' ? 'English' : s);

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-z-border bg-z-card p-4">
      <p className={cn('text-[22px] font-semibold', tone)}>{value}</p>
      <p className="mt-0.5 text-xs font-medium uppercase tracking-wider text-z-ink/55">{label}</p>
      {hint && <p className="mt-1 text-[12px] text-z-ink/55">{hint}</p>}
    </div>
  );
}

function summarize(data: VerifiedCoverageData) {
  const byKind: Record<AnswerSourceKind, number> = { correction: 0, verified: 0, memory: 0, ai: 0 };
  let wordsTotal = 0;
  let wordsVerified = 0;
  const perDay = new Map<string, Record<AnswerSourceKind, number>>();
  for (const row of data.days) {
    byKind[row.kind] += row.count;
    if (row.kind === 'memory' || row.kind === 'ai') {
      wordsTotal += row.wordsTotal;
      wordsVerified += row.wordsVerified;
    }
    const day = perDay.get(row.day) ?? { correction: 0, verified: 0, memory: 0, ai: 0 };
    day[row.kind] += row.count;
    perDay.set(row.day, day);
  }
  const total = byKind.correction + byKind.verified + byKind.memory + byKind.ai;
  const days = [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const peak = Math.max(1, ...days.map(([, d]) => d.correction + d.verified + d.memory + d.ai));
  return { byKind, total, wordsTotal, wordsVerified, days, peak };
}

/** Inline "Add to dictionary" row for one missing word. */
function AddWordRow({
  row,
  busy,
  onSave,
  onDismiss,
}: {
  row: MissingWordRow;
  busy: boolean;
  onSave: (translation: string) => void;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  return (
    <div className="rounded-xl border border-z-border bg-z-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{row.word}</span>
          <span className="rounded-full border border-z-border px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wider text-z-ink/60">
            {sideLabel(row.source)}
          </span>
          <span className="text-xs text-z-ink/55">{row.hits.toLocaleString()}×</span>
        </div>
        {!open && (
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-z-green px-2.5 py-1.5 text-xs font-semibold text-z-on-color transition-transform hover:scale-[1.03] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add to dictionary
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDismiss}
              aria-label={`Dismiss ${row.word}`}
              className="rounded-lg border border-z-border px-2 py-1.5 text-z-ink/60 transition-colors hover:border-z-ink/20 hover:text-z-ink disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
      {open && (
        <form
          className="mt-2.5 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) onSave(value.trim());
          }}
        >
          <span className="inline-flex items-center gap-1 text-xs text-z-ink/60">
            {sideLabel(row.source)} <ArrowRight className="h-3 w-3" /> {sideLabel(otherSide(row.source))}
          </span>
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={`${sideLabel(otherSide(row.source))} meaning`}
            className="min-w-[180px] flex-1 rounded-lg border border-z-border bg-black/30 px-3 py-1.5 text-[15px] outline-none focus:border-z-green/60"
          />
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-z-green px-3 py-1.5 text-xs font-semibold text-z-on-color disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Save
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg px-2 py-1.5 text-xs text-z-ink/60 hover:text-z-ink"
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
}

/** New correction form: an exact answer that always wins, on every app. */
function NewCorrection({ busy, onSave }: { busy: boolean; onSave: (v: { text: string; source: string; translation: string; note: string }) => void }) {
  const [text, setText] = useState('');
  const [translation, setTranslation] = useState('');
  const [note, setNote] = useState('');
  const [source, setSource] = useState<'english' | 'zomi'>('english');
  return (
    <form
      className="mt-3 grid gap-2 rounded-xl border border-z-border bg-black/20 p-3 sm:grid-cols-[1fr_auto_1fr]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || !translation.trim()) return;
        onSave({ text: text.trim(), source, translation: translation.trim(), note: note.trim() });
        setText('');
        setTranslation('');
        setNote('');
      }}
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={`${sideLabel(source)} word or phrase`}
        className="rounded-lg border border-z-border bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-z-primary/60"
      />
      <button
        type="button"
        onClick={() => setSource(source === 'english' ? 'zomi' : 'english')}
        className="inline-flex items-center justify-center gap-1 rounded-lg border border-z-border px-3 py-2 text-xs font-semibold text-z-ink/70 hover:text-z-ink"
        title="Swap direction"
      >
        {sideLabel(source)} <ArrowRight className="h-3 w-3" /> {sideLabel(otherSide(source))}
      </button>
      <input
        value={translation}
        onChange={(e) => setTranslation(e.target.value)}
        placeholder={`${sideLabel(otherSide(source))} answer`}
        className="rounded-lg border border-z-border bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-z-primary/60"
      />
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional)"
        className="rounded-lg border border-z-border bg-black/30 px-3 py-2 text-[15px] outline-none focus:border-z-primary/60 sm:col-span-2"
      />
      <button
        type="submit"
        disabled={busy || !text.trim() || !translation.trim()}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-z-primary px-3 py-2 text-[15px] font-semibold text-z-on-primary disabled:opacity-40"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Save correction
      </button>
    </form>
  );
}

/**
 * Admin card: how translations were answered (corrections, dictionary,
 * remembered, AI), the most frequent words the dictionary lacks with one-click
 * "Add to dictionary", and the list of saved corrections.
 */
const VerifiedCoverage = ({ token }: { token: () => Promise<string> }) => {
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState('');
  const [showNew, setShowNew] = useState(false);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-verified', days],
    queryFn: async () => fetchVerifiedCoverage(await token(), days),
    refetchInterval: 60_000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin-verified'] });

  const save = useMutation({
    mutationFn: async (v: { text: string; source: string; translation: string; note?: string }) =>
      saveCorrection(await token(), { ...v, target: otherSide(v.source) }),
    onSuccess: (_d, v) => {
      toast.success(`“${v.text}” is now verified on every app.`);
      void refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not save.'),
  });
  const dismiss = useMutation({
    mutationFn: async (row: MissingWordRow) => dismissMissingWord(await token(), row.word, row.source),
    onSuccess: () => void refresh(),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not dismiss.'),
  });
  const remove = useMutation({
    mutationFn: async (id: number) => deleteCorrection(await token(), id),
    onSuccess: () => {
      toast.success('Correction removed.');
      void refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not remove.'),
  });

  const data = query.data;
  const stats = useMemo(() => (data ? summarize(data) : null), [data]);
  const corrections = useMemo(() => {
    const list = data?.correctionList ?? [];
    const f = filter.trim().toLowerCase();
    return f ? list.filter((c) => c.text.toLowerCase().includes(f) || c.translation.toLowerCase().includes(f)) : list;
  }, [data, filter]);
  const busy = save.isPending || dismiss.isPending || remove.isPending;

  return (
    <GlassCard className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookCheck className="h-5 w-5 text-z-green" />
          <h2 className="text-[17px] font-semibold">Verified coverage</h2>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                days === d
                  ? 'border-z-green/50 bg-z-green/15 text-z-green'
                  : 'border-z-border text-z-ink/60 hover:text-z-ink/80'
              )}
            >
              {d} days
            </button>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[12px] text-z-ink/55">
        Answers come from corrections first, then the dictionary, then remembered sentences, then AI guided by the
        dictionary. Missing words store the word only, never the sentence or who asked.
      </p>

      {query.isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-z-green" />
        </div>
      ) : query.isError || !data || !stats ? (
        <p className="mt-4 rounded-xl border border-z-danger/30 bg-z-danger/10 p-4 text-[15px] text-z-danger">
          {query.error instanceof Error ? query.error.message : 'Could not load coverage.'}
        </p>
      ) : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              label="Fully verified answers"
              value={pct(stats.byKind.correction + stats.byKind.verified, stats.total)}
              hint={`${(stats.byKind.correction + stats.byKind.verified).toLocaleString()} of ${stats.total.toLocaleString()}`}
              tone="text-z-green"
            />
            <Tile
              label="Verified words in AI sentences"
              value={pct(stats.wordsVerified, stats.wordsTotal)}
              hint={`${stats.wordsVerified.toLocaleString()} of ${stats.wordsTotal.toLocaleString()} words`}
              tone="text-z-tertiary"
            />
            <Tile label="AI answers" value={stats.byKind.ai.toLocaleString()} tone="text-z-tertiary" />
            <Tile label="Saved corrections" value={data.corrections.toLocaleString()} tone="text-z-gold" />
          </div>

          {/* Answers per day, stacked by source */}
          {stats.days.length > 0 && (
            <div className="mt-5">
              <div className="flex h-28 items-end gap-[3px]">
                {stats.days.map(([day, d]) => {
                  const sum = d.correction + d.verified + d.memory + d.ai;
                  return (
                    <div
                      key={day}
                      className="flex min-w-[4px] flex-1 flex-col-reverse overflow-hidden rounded-t"
                      style={{ height: `${Math.max(4, (sum / stats.peak) * 100)}%` }}
                      title={`${day}: ${KINDS.map((k) => `${k.label} ${d[k.kind]}`).join(', ')}`}
                    >
                      {KINDS.map((k) => (
                        <div key={k.kind} style={{ flexGrow: d[k.kind], background: k.color, opacity: 0.85 }} />
                      ))}
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-3">
                {KINDS.map((k) => (
                  <span key={k.kind} className="inline-flex items-center gap-1.5 text-[12px] text-z-ink/65">
                    <span className="h-2 w-2 rounded-full" style={{ background: k.color }} />
                    {k.label} {stats.byKind[k.kind].toLocaleString()}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {/* Missing words */}
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-z-tertiary" />
                <h3 className="text-[15px] font-semibold">Missing words</h3>
                <span className="text-xs text-z-ink/55">most asked, AI only</span>
              </div>
              {data.missing.length === 0 ? (
                <p className="mt-3 text-[15px] text-z-ink/60">No missing words waiting. Nice.</p>
              ) : (
                <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {data.missing.map((row) => (
                    <AddWordRow
                      key={`${row.source}:${row.word}`}
                      row={row}
                      busy={busy}
                      onSave={(translation) =>
                        save.mutate({ text: row.word, source: row.source, translation, note: 'Added from missing words' })
                      }
                      onDismiss={() => dismiss.mutate(row)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Corrections */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-z-gold" />
                  <h3 className="text-[15px] font-semibold">Corrections</h3>
                  <span className="text-xs text-z-ink/55">always win, every app</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-z-border px-2.5 py-1 text-xs font-semibold text-z-ink/70 hover:text-z-ink"
                >
                  {showNew ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  {showNew ? 'Close' : 'New'}
                </button>
              </div>
              {showNew && <NewCorrection busy={save.isPending} onSave={(v) => save.mutate(v)} />}
              <label className="mt-3 flex items-center gap-2 rounded-lg border border-z-border bg-black/20 px-3 py-1.5">
                <Search className="h-3.5 w-3.5 text-z-ink/55" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search corrections"
                  className="w-full bg-transparent text-[15px] outline-none"
                />
              </label>
              {corrections.length === 0 ? (
                <p className="mt-3 text-[15px] text-z-ink/60">
                  {filter ? 'No corrections match.' : 'No corrections yet. Add a missing word or a new correction.'}
                </p>
              ) : (
                <div className="mt-3 max-h-[380px] space-y-2 overflow-y-auto pr-1">
                  {corrections.map((c) => (
                    <div key={c.id} className="flex items-start justify-between gap-3 rounded-xl border border-z-border bg-z-card p-3">
                      <div className="min-w-0">
                        <p className="text-[15px]">
                          <span className="font-semibold">{c.text}</span>
                          <span className="mx-1.5 text-z-ink/55">→</span>
                          <span className="text-z-green">{c.translation}</span>
                        </p>
                        <p className="mt-0.5 text-[12px] text-z-ink/55">
                          {sideLabel(c.source)} to {sideLabel(c.target)}
                          {c.note ? ` · ${c.note}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Remove the correction for “${c.text}”?`)) remove.mutate(c.id);
                        }}
                        aria-label={`Remove correction for ${c.text}`}
                        className="shrink-0 rounded-lg p-1.5 text-z-ink/55 transition-colors hover:bg-z-danger/10 hover:text-z-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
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

export default VerifiedCoverage;
