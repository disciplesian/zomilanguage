import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CornerDownRight, Mail } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { fetchModeration, replyFeedback, updateFeedback, type FeedbackRow, type FeedbackStatus } from '@/lib/portal';
import {
  ActionButton,
  CountChip,
  Field,
  InlineError,
  LoadingRow,
  SectionHeader,
  errorText,
  formatDate,
  tapFeedback,
  ui,
  type TokenGetter,
} from './adminUi';

const STATUS: { id: FeedbackStatus; label: string }[] = [
  { id: 'new', label: 'New' },
  { id: 'in_progress', label: 'Working on it' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
];

const TYPE_LABEL: Record<FeedbackRow['type'], string> = {
  bug: 'Problem',
  feature: 'Idea',
  translation: 'Translation',
  general: 'General',
};

type Filter = 'open' | 'all';

/** Messages from every app. Set a status, keep a private note, reply by email. */
export default function FeedbackSection({ getToken }: { getToken: TokenGetter }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<Filter>('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const sendReply = useMutation({
    mutationFn: async (input: { id: string; reply: string }) =>
      replyFeedback(await getToken(), input.id, input.reply),
    onSuccess: () => {
      tapFeedback('success');
      setReplyText('');
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not send the reply.'));
    },
  });

  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await getToken()),
    retry: 1,
  });

  const save = useMutation({
    mutationFn: async (input: { id: string; status: FeedbackStatus; note?: string }) =>
      updateFeedback(await getToken(), input.id, input.status, input.note),
    onSuccess: () => {
      tapFeedback('success');
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not update the message.'));
    },
  });

  const all = query.data?.feedback ?? [];
  const rows = filter === 'open' ? all.filter((f) => f.status === 'new' || f.status === 'in_progress') : all;
  const openCount = all.filter((f) => f.status === 'new' || f.status === 'in_progress').length;

  const reply = (row: FeedbackRow) => {
    const subject = encodeURIComponent(`Re: ${row.title || 'Your Zomi Translator feedback'}`);
    const quoted = row.content
      .split('\n')
      .map((l) => `> ${l}`)
      .join('\n');
    const body = encodeURIComponent(`\n\n${quoted}`);
    void Linking.openURL(`mailto:${row.email}?subject=${subject}&body=${body}`).catch(() =>
      setError('No email app is set up on this phone.')
    );
    if (row.status === 'new') save.mutate({ id: row.id, status: 'in_progress' });
  };

  return (
    <GlassCard variant="cyan" style={ui.card}>
      <SectionHeader
        title="Feedback inbox"
        right={<CountChip label={`${openCount} open`} tone={openCount ? 'warn' : 'default'} />}
      />
      <View style={[ui.rowLine, { gap: 8, marginBottom: 12 }]}>
        {(['open', 'all'] as const).map((f) => (
          <Pressable
            key={f}
            onPress={() => {
              tapFeedback();
              setFilter(f);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === f }}
            style={[
              ui.chip,
              { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14 },
              filter === f && { backgroundColor: Colors.primary },
            ]}
          >
            <Text style={[ui.chipText, filter === f && { color: Colors.background }]}>
              {f === 'open' ? 'Open' : 'All'}
            </Text>
          </Pressable>
        ))}
      </View>
      <InlineError message={error} />
      {query.isLoading ? (
        <LoadingRow />
      ) : query.error ? (
        <InlineError message={errorText(query.error, 'Could not load feedback.')} />
      ) : rows.length === 0 ? (
        <Text style={ui.body}>{filter === 'open' ? 'Inbox zero. Nothing open right now.' : 'No messages yet.'}</Text>
      ) : (
        rows.map((row) => {
          const expanded = openId === row.id;
          const busy = save.isPending && save.variables?.id === row.id;
          return (
            <View key={row.id} style={ui.row}>
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setError(null);
                  setNote(row.staffNote ?? '');
                  setReplyText(row.reply ?? '');
                  setOpenId(expanded ? null : row.id);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded }}
              >
                <View style={[ui.rowLine, { marginBottom: 4 }]}>
                  <CountChip label={TYPE_LABEL[row.type] ?? 'General'} />
                  <Text style={[ui.small, { flex: 1 }]} numberOfLines={1}>
                    {STATUS.find((s) => s.id === row.status)?.label} · {formatDate(row.createdAt)}
                  </Text>
                </View>
                {row.title ? <Text style={ui.bodyStrong}>{row.title}</Text> : null}
                <Text style={ui.body} numberOfLines={expanded ? undefined : 3}>
                  {row.content}
                </Text>
                <Text style={[ui.small, { marginTop: 6 }]} numberOfLines={1}>
                  {row.name || row.email || 'Guest, no email'}
                  {row.appVersion ? ` · v${row.appVersion}` : ''}
                </Text>
              </Pressable>

              {expanded ? (
                <View style={{ marginTop: 12 }}>
                  {row.deviceInfo ? <Text style={[ui.small, { marginBottom: 8 }]}>{row.deviceInfo}</Text> : null}
                  {row.emailed === false ? (
                    <Text style={[ui.small, { marginBottom: 8, color: Colors.error }]}>
                      Email not sent yet. It is retried automatically.
                    </Text>
                  ) : null}
                  <Field
                    label={row.reply ? 'Your reply (the sender sees it under My messages)' : 'Reply (the sender sees it under My messages)'}
                    value={replyText}
                    onChangeText={setReplyText}
                    multiline
                    maxLength={4000}
                    style={{ minHeight: 96, textAlignVertical: 'top' }}
                  />
                  <View style={{ marginBottom: 14 }}>
                    <ActionButton
                      label={row.reply ? 'Update reply' : 'Send reply'}
                      icon={<CornerDownRight size={18} color={Colors.background} />}
                      busy={sendReply.isPending && sendReply.variables?.id === row.id}
                      disabled={replyText.trim().length < 2 || replyText.trim() === (row.reply ?? '').trim()}
                      onPress={() => sendReply.mutate({ id: row.id, reply: replyText.trim() })}
                    />
                  </View>
                  <View style={[ui.rowLine, { flexWrap: 'wrap', gap: 8, marginBottom: 12 }]}>
                    {STATUS.map((s) => (
                      <ActionButton
                        key={s.id}
                        label={s.label}
                        compact
                        tone={row.status === s.id ? 'primary' : 'quiet'}
                        disabled={busy}
                        onPress={() => save.mutate({ id: row.id, status: s.id })}
                      />
                    ))}
                  </View>
                  <Field
                    label="Private note for the team"
                    value={note}
                    onChangeText={setNote}
                    multiline
                    maxLength={1000}
                    style={{ minHeight: 72, textAlignVertical: 'top' }}
                  />
                  <View style={[ui.rowLine, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Save note"
                        tone="quiet"
                        busy={busy}
                        disabled={note.trim() === (row.staffNote ?? '').trim()}
                        onPress={() => save.mutate({ id: row.id, status: row.status, note: note.trim() })}
                      />
                    </View>
                    {row.email ? (
                      <View style={{ flex: 1 }}>
                        <ActionButton
                          label="Email"
                          tone="quiet"
                          icon={<Mail size={18} color={Colors.text} />}
                          onPress={() => reply(row)}
                        />
                      </View>
                    ) : null}
                  </View>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </GlassCard>
  );
}
