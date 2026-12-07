import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CornerDownRight, Mail, MessageSquare, Send, StickyNote } from 'lucide-react';
import { toast } from 'sonner';

import { GlassCard } from '@/components/SiteLayout';
import { fetchModeration, replyFeedback, updateFeedback, type FeedbackRow, type FeedbackStatus } from '@/lib/portalApi';
import { Btn, Count, Empty, ErrorBox, Loading, errorText, formatWhen, inputClass, type TokenGetter } from './moderationUi';

const STATUSES: { id: FeedbackStatus; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'Working on it' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
];

const TYPE_LABEL: Record<FeedbackRow['type'], string> = {
  bug: 'Bug',
  feature: 'Idea',
  translation: 'Translation',
  general: 'General',
};

const TYPE_TONE: Record<FeedbackRow['type'], string> = {
  bug: 'border-[#ff5e5e]/40 text-[#ffb3b3]',
  feature: 'border-[#00f0ff]/40 text-[#7df6ff]',
  translation: 'border-[#ffd000]/40 text-[#ffe066]',
  general: 'border-[#00e08a]/40 text-[#7dffbe]',
};

const isOpen = (f: FeedbackRow) => f.status === 'new' || f.status === 'in_progress';

/** Messages from every app and the website: status, a private note and email replies. */
const FeedbackInbox = ({ token }: { token: TokenGetter }) => {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await token()),
    refetchInterval: 60_000,
  });
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const sendReply = useMutation({
    mutationFn: async (input: { id: string; reply: string }) => replyFeedback(await token(), input.id, input.reply),
    onSuccess: () => {
      toast.success('Reply saved. The sender sees it under My messages.');
      setReplyFor(null);
      setReplyText('');
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => toast.error(errorText(e, 'Could not send the reply.')),
  });

  const save = useMutation({
    mutationFn: async (input: { id: string; status: FeedbackStatus; note?: string }) =>
      updateFeedback(await token(), input.id, input.status, input.note),
    onSuccess: (_d, input) => {
      if (input.note !== undefined) toast.success('Note saved.');
      setNoteFor(null);
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => toast.error(errorText(e, 'Could not update the message.')),
  });

  const all = query.data?.feedback ?? [];
  const rows = filter === 'open' ? all.filter(isOpen) : all;
  const openCount = all.filter(isOpen).length;

  const replyHref = (row: FeedbackRow) => {
    const subject = encodeURIComponent(`Re: ${row.title || 'Your Zomi Translator feedback'}`);
    const quoted = row.content
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n');
    return `mailto:${row.email}?subject=${subject}&body=${encodeURIComponent(`\n\n${quoted}`)}`;
  };

  return (
    <GlassCard className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-[#00f0ff]" />
          <h2 className="text-[17px] font-semibold">Feedback inbox</h2>
        </div>
        <div className="flex items-center gap-2">
          <Count n={openCount} label="open" />
          <div className="flex rounded-lg border border-white/15 p-0.5" role="tablist">
            {(['open', 'all'] as const).map((f) => (
              <button
                key={f}
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  filter === f ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'
                }`}
              >
                {f === 'open' ? 'Open' : 'All'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {query.isLoading ? (
        <Loading />
      ) : query.isError ? (
        <ErrorBox message={errorText(query.error, 'Could not load feedback.')} />
      ) : rows.length === 0 ? (
        <Empty>{filter === 'open' ? 'No open messages.' : 'No feedback yet.'}</Empty>
      ) : (
        <div className="mt-4 space-y-3">
          {rows.map((row) => {
            const busy = save.isPending && save.variables?.id === row.id;
            return (
              <div key={row.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${TYPE_TONE[row.type]}`}>
                    {TYPE_LABEL[row.type]}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">{row.title || 'No title'}</p>
                  <span className="text-xs text-white/40">{formatWhen(row.createdAt)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-[15px] text-white/80">{row.content}</p>
                <p className="mt-2 text-xs text-white/40">
                  {row.name ? `${row.name} · ` : ''}
                  {row.email || 'No email (cannot reply)'}
                  {row.appVersion ? ` · v${row.appVersion}` : ''}
                  {row.deviceInfo ? ` · ${row.deviceInfo}` : ''}
                </p>
                {row.emailed === false ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#ffb3b3]">
                    <AlertTriangle className="h-3.5 w-3.5" /> Email not sent yet. It is retried automatically.
                  </p>
                ) : null}
                {row.reply && replyFor !== row.id ? (
                  <div className="mt-2 rounded-lg border border-[#00e08a]/25 bg-[#00e08a]/5 px-3 py-2">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#7dffbe]">
                      <CornerDownRight className="h-3.5 w-3.5" /> Your reply
                      {row.repliedAt ? <span className="text-white/40">· {formatWhen(row.repliedAt)}</span> : null}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[15px] text-white/80">{row.reply}</p>
                  </div>
                ) : null}
                {replyFor === row.id ? (
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const text = replyText.trim();
                      if (text.length < 2) return;
                      sendReply.mutate({ id: row.id, reply: text });
                    }}
                  >
                    <textarea
                      autoFocus
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write a reply. The sender sees it in the app under My messages."
                      maxLength={4000}
                      rows={4}
                      className={`${inputClass} w-full resize-y`}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Btn type="submit" busy={sendReply.isPending} disabled={replyText.trim().length < 2}>
                        <Send className="h-4 w-4" /> Send reply
                      </Btn>
                      <Btn tone="quiet" onClick={() => setReplyFor(null)}>
                        Cancel
                      </Btn>
                    </div>
                  </form>
                ) : null}
                {row.staffNote && noteFor !== row.id ? (
                  <p className="mt-2 rounded-lg border border-[#ffd000]/20 bg-[#ffd000]/5 px-3 py-2 text-xs text-[#ffe066]">
                    Team note: {row.staffNote}
                  </p>
                ) : null}

                {noteFor === row.id ? (
                  <form
                    className="mt-3 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      save.mutate({ id: row.id, status: row.status, note: note.trim() });
                    }}
                  >
                    <input
                      autoFocus
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Private note for the team"
                      maxLength={1000}
                      className={`${inputClass} min-w-[200px] flex-1`}
                    />
                    <Btn type="submit" busy={busy}>
                      Save note
                    </Btn>
                    <Btn tone="quiet" onClick={() => setNoteFor(null)}>
                      Cancel
                    </Btn>
                  </form>
                ) : (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap rounded-lg border border-white/15 p-0.5" aria-label="Status">
                      {STATUSES.map((s) => (
                        <button
                          key={s.id}
                          disabled={busy}
                          aria-pressed={row.status === s.id}
                          onClick={() => row.status !== s.id && save.mutate({ id: row.id, status: s.id })}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-50 ${
                            row.status === s.id ? 'bg-[#00f0ff] text-[#10131f]' : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                    {replyFor !== row.id ? (
                      <Btn
                        onClick={() => {
                          setReplyText(row.reply ?? '');
                          setReplyFor(row.id);
                        }}
                      >
                        <CornerDownRight className="h-4 w-4" /> {row.reply ? 'Edit reply' : 'Reply in app'}
                      </Btn>
                    ) : null}
                    {row.email ? (
                      <a
                        href={replyHref(row)}
                        onClick={() => row.status === 'new' && save.mutate({ id: row.id, status: 'in_progress' })}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[15px] font-semibold text-white/75 hover:bg-white/[0.06] hover:text-white"
                      >
                        <Mail className="h-4 w-4" /> Email
                      </a>
                    ) : null}
                    <Btn
                      tone="quiet"
                      onClick={() => {
                        setNote(row.staffNote ?? '');
                        setNoteFor(row.id);
                      }}
                    >
                      <StickyNote className="h-4 w-4" /> {row.staffNote ? 'Edit note' : 'Add note'}
                    </Btn>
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

export default FeedbackInbox;
