import React, { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, ShieldAlert } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { blockClient, fetchGuardStatus, unblockClient } from '@/lib/portal';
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

/** Block abusive devices or networks, and see the guest safety brake. Needs 'moderate'. */
export default function BlockingSection({ getToken }: { getToken: TokenGetter }) {
  const qc = useQueryClient();
  const [value, setValue] = useState('');
  const [kind, setKind] = useState<'device' | 'network'>('device');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-guard'],
    queryFn: async () => fetchGuardStatus(await getToken()),
    retry: 1,
  });

  const block = useMutation({
    mutationFn: async () => blockClient(await getToken(), value.trim(), kind, note.trim()),
    onSuccess: () => {
      tapFeedback('success');
      setValue('');
      setNote('');
      void qc.invalidateQueries({ queryKey: ['admin-guard'] });
    },
    onError: (e) => setError(errorText(e, 'Could not block.')),
  });

  const unblock = useMutation({
    mutationFn: async (v: string) => unblockClient(await getToken(), v),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-guard'] }),
    onError: (e) => setError(errorText(e, 'Could not unblock.')),
  });

  const confirmUnblock = (v: string) => {
    if (Platform.OS === 'web') {
      unblock.mutate(v);
      return;
    }
    Alert.alert('Unblock?', `${v} will be able to translate again.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unblock', style: 'destructive', onPress: () => unblock.mutate(v) },
    ]);
  };

  const g = query.data;

  return (
    <>
      <GlassCard variant={g?.brakeEngaged ? 'pink' : 'green'} style={ui.card}>
        <SectionHeader title="Guest safety brake" right={<ShieldAlert size={18} color={g?.brakeEngaged ? Colors.error : Colors.success} />} />
        {query.isLoading ? (
          <LoadingRow />
        ) : g ? (
          <Text style={ui.body}>
            {g.brakeEngaged
              ? 'On: guests get dictionary answers only until traffic calms down.'
              : 'Off: guests translate normally.'}{' '}
            {g.guestCallsLast10Min} of {g.brakeThreshold} guest AI calls in the last 10 minutes.
          </Text>
        ) : (
          <InlineError message={errorText(query.error, 'Could not load the guard status.')} />
        )}
      </GlassCard>

      <GlassCard variant="pink" style={ui.card}>
        <SectionHeader title="Block a device or network" />
        <View style={[ui.rowLine, { gap: 8, marginBottom: 12 }]}>
          {(['device', 'network'] as const).map((k) => (
            <Pressable
              key={k}
              onPress={() => setKind(k)}
              accessibilityRole="radio"
              accessibilityState={{ checked: kind === k }}
              style={[
                ui.button,
                { flex: 1 },
                kind === k ? { backgroundColor: 'rgba(255,77,158,0.2)', borderWidth: 1, borderColor: Colors.secondary } : ui.buttonQuiet,
              ]}
            >
              <Text style={ui.buttonText}>{k === 'device' ? 'Device ID' : 'Network address'}</Text>
            </Pressable>
          ))}
        </View>
        <Field
          label={kind === 'device' ? 'Device ID (from reports or logs)' : 'Network address'}
          value={value}
          onChangeText={setValue}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={kind === 'device' ? 'anon_…' : '203.0.113.7'}
        />
        <Field label="Reason (optional)" value={note} onChangeText={setNote} placeholder="Spam, abuse…" maxLength={200} />
        <ActionButton
          label="Block"
          tone="danger"
          icon={<Ban size={18} color={Colors.error} />}
          onPress={() => {
            setError(null);
            block.mutate();
          }}
          busy={block.isPending}
          disabled={!value.trim()}
        />
        <InlineError message={error} />
      </GlassCard>

      <GlassCard variant="default" style={ui.card}>
        <SectionHeader title="Blocked" right={<CountChip label={String(g?.blocks.length ?? 0)} />} />
        {query.isLoading ? (
          <LoadingRow />
        ) : !g || g.blocks.length === 0 ? (
          <Text style={ui.body}>No one is blocked.</Text>
        ) : (
          g.blocks.map((b) => (
            <View key={b.value} style={[ui.row, ui.rowLine]}>
              <View style={{ flex: 1 }}>
                <Text style={ui.bodyStrong} numberOfLines={1}>{b.value}</Text>
                <Text style={ui.small} numberOfLines={2}>
                  {b.kind === 'network' ? 'Network' : 'Device'} · {formatDate(b.createdAt)}
                  {b.note ? ` · ${b.note}` : ''}
                </Text>
              </View>
              <ActionButton
                label="Unblock"
                tone="quiet"
                compact
                busy={unblock.isPending && unblock.variables === b.value}
                onPress={() => confirmUnblock(b.value)}
              />
            </View>
          ))
        )}
      </GlassCard>
    </>
  );
}
