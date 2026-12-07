import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, X } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { decideSuggestion, fetchModeration, type SuggestionRow } from '@/lib/portal';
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

type Mode = { id: string; kind: 'edit' | 'reject' } | null;

/**
 * Word suggestions from the community. Editors approve (optionally fixing the
 * spelling or meaning first) and the word becomes verified for everyone;
 * editors and moderators can reject with a note.
 */
export default function ReviewSection({ getToken, canApprove }: { getToken: TokenGetter; canApprove: boolean }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<Mode>(null);
  const [zomi, setZomi] = useState('');
  const [english, setEnglish] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await getToken()),
    retry: 1,
  });

  const decide = useMutation({
    mutationFn: async (input: { row: SuggestionRow; decision: 'approved' | 'rejected'; edited: boolean }) =>
      decideSuggestion(await getToken(), {
        id: input.row.id,
        decision: input.decision,
        zomi: input.edited ? zomi.trim() : undefined,
        english: input.edited ? english.trim() : undefined,
        note: input.decision === 'rejected' ? note.trim() : undefined,
      }),
    onSuccess: (_d, input) => {
      tapFeedback('success');
      const word = input.edited && zomi.trim() ? zomi.trim() : input.row.zomi;
      setDone(input.decision === 'approved' ? `"${word}" is now verified.` : `"${input.row.zomi}" was rejected.`);
      setMode(null);
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not save the decision.'));
    },
  });

  const rows = query.data?.suggestions ?? [];
  const busyId = decide.isPending ? decide.variables?.row.id : null;

  const open = (row: SuggestionRow, kind: 'edit' | 'reject') => {
    setError(null);
    setDone(null);
    setZomi(row.zomi);
    setEnglish(row.english);
    setNote('');
    setMode({ id: row.id, kind });
  };

  return (
    <GlassCard variant="green" style={ui.card}>
      <SectionHeader
        title="Review queue"
        right={<CountChip label={`${rows.length} waiting`} tone={rows.length ? 'warn' : 'default'} />}
      />
      <Text style={[ui.body, { marginBottom: 12 }]}>
        {canApprove
          ? 'Words people suggested. Approving one makes it verified for everyone within a minute.'
          : 'Words people suggested. You can reject spam or wrong words; an editor approves the good ones.'}
      </Text>
      {done ? (
        <Text style={[ui.label, { color: Colors.success, marginBottom: 8 }]} accessibilityLiveRegion="polite">
          {done}
        </Text>
      ) : null}
      <InlineError message={error} />
      {query.isLoading ? (
        <LoadingRow />
      ) : query.error ? (
        <InlineError message={errorText(query.error, 'Could not load suggestions.')} />
      ) : rows.length === 0 ? (
        <Text style={ui.body}>Nothing to review. New suggestions show up here.</Text>
      ) : (
        rows.map((row) => {
          const editing = mode?.id === row.id && mode.kind === 'edit';
          const rejecting = mode?.id === row.id && mode.kind === 'reject';
          const busy = busyId === row.id;
          return (
            <View key={row.id} style={ui.row}>
              <Text style={[ui.bodyStrong, { fontSize: 17 }]}>{row.zomi}</Text>
              <Text style={[ui.body, { color: Colors.primary }]}>{row.english}</Text>
              {row.partOfSpeech ? <Text style={ui.small}>{row.partOfSpeech}</Text> : null}
              {row.example ? (
                <Text style={[ui.body, { fontStyle: 'italic', marginTop: 4 }]} numberOfLines={3}>
                  {row.example}
                </Text>
              ) : null}
              <Text style={[ui.small, { marginTop: 6 }]}>
                {row.by} · {formatDate(row.createdAt)}
              </Text>

              {editing ? (
                <View style={{ marginTop: 12 }}>
                  <Field label="Zomi" value={zomi} onChangeText={setZomi} autoCapitalize="none" />
                  <Field label="English" value={english} onChangeText={setEnglish} autoCapitalize="none" />
                  <View style={[ui.rowLine, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Approve edited"
                        busy={busy}
                        disabled={!zomi.trim() || !english.trim()}
                        onPress={() => decide.mutate({ row, decision: 'approved', edited: true })}
                      />
                    </View>
                    <ActionButton label="Cancel" tone="quiet" onPress={() => setMode(null)} />
                  </View>
                </View>
              ) : rejecting ? (
                <View style={{ marginTop: 12 }}>
                  <Field
                    label="Note (optional)"
                    value={note}
                    onChangeText={setNote}
                    placeholder="Why it was rejected"
                    maxLength={300}
                  />
                  <View style={[ui.rowLine, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Reject"
                        tone="danger"
                        busy={busy}
                        onPress={() => decide.mutate({ row, decision: 'rejected', edited: false })}
                      />
                    </View>
                    <ActionButton label="Cancel" tone="quiet" onPress={() => setMode(null)} />
                  </View>
                </View>
              ) : (
                <View style={[ui.rowLine, { gap: 8, marginTop: 12 }]}>
                  {canApprove ? (
                    <>
                      <View style={{ flex: 1 }}>
                        <ActionButton
                          label="Approve"
                          icon={<Check size={18} color={Colors.background} />}
                          busy={busy}
                          onPress={() => {
                            setError(null);
                            setDone(null);
                            decide.mutate({ row, decision: 'approved', edited: false });
                          }}
                          testID={`review-approve-${row.id}`}
                        />
                      </View>
                      <ActionButton
                        label="Edit"
                        tone="quiet"
                        compact
                        icon={<Pencil size={16} color={Colors.text} />}
                        onPress={() => open(row, 'edit')}
                      />
                    </>
                  ) : null}
                  <View style={canApprove ? undefined : { flex: 1 }}>
                    <ActionButton
                      label="Reject"
                      tone="danger"
                      compact
                      icon={<X size={16} color={Colors.error} />}
                      onPress={() => open(row, 'reject')}
                      testID={`review-reject-${row.id}`}
                    />
                  </View>
                </View>
              )}
            </View>
          );
        })
      )}
    </GlassCard>
  );
}
