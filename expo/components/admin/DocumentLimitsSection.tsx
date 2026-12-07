import React, { useEffect, useState } from 'react';
import {
  View,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { fetchDocumentOverview, saveDocumentSettings, setUserDocumentLimit } from '@/lib/portal';
import {
  ActionButton,
  Field,
  InlineError,
  LoadingRow,
  SectionHeader,
  Stat,
  errorText,
  tapFeedback,
  ui,
  type TokenGetter,
} from './adminUi';

/** Document usage, the standard weekly limit and personal limits. Needs 'manage'. */
export default function DocumentLimitsSection({ getToken }: { getToken: TokenGetter }) {
  const qc = useQueryClient();
  const [weekly, setWeekly] = useState('');
  const [maxWords, setMaxWords] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const query = useQuery({
    queryKey: ['admin-documents'],
    queryFn: async () => fetchDocumentOverview(await getToken()),
    retry: 1,
  });

  const settings = query.data?.settings;
  useEffect(() => {
    if (!settings) return;
    setWeekly(String(settings.weeklyLimit));
    setMaxWords(String(settings.maxWords));
  }, [settings]);

  const save = useMutation({
    mutationFn: async () => saveDocumentSettings(await getToken(), Number(weekly), Number(maxWords)),
    onSuccess: () => {
      tapFeedback('success');
      setMessage({ ok: true, text: 'Saved. The new limit applies right away on every app.' });
      void qc.invalidateQueries({ queryKey: ['admin-documents'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setMessage({ ok: false, text: errorText(e, 'Could not save.') });
    },
  });

  const clearPersonal = useMutation({
    mutationFn: async (userId: string) => setUserDocumentLimit(await getToken(), userId, null),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin-documents'] }),
    onError: (e) => setMessage({ ok: false, text: errorText(e, 'Could not remove the limit.') }),
  });

  const d = query.data;
  const validWeekly = /^\d+$/.test(weekly) && Number(weekly) <= 1000;
  const validWords = /^\d+$/.test(maxWords) && Number(maxWords) >= 100 && Number(maxWords) <= 100000;
  const changed = !!settings && (Number(weekly) !== settings.weeklyLimit || Number(maxWords) !== settings.maxWords);

  return (
    <>
      <GlassCard variant="cyan" style={ui.card}>
        <SectionHeader title="This week" />
        {query.isLoading ? (
          <LoadingRow />
        ) : d ? (
          <View style={ui.grid}>
            <Stat value={d.week.documents} label="Documents" />
            <Stat value={d.week.people} label="People" />
            <Stat value={d.week.words.toLocaleString()} label="Words" />
            <Stat value={d.totals.failed} label="Failed, all time" />
          </View>
        ) : (
          <InlineError message={errorText(query.error, 'Could not load documents.')} />
        )}
      </GlassCard>

      <GlassCard variant="purple" style={ui.card}>
        <SectionHeader title="Standard limit" />
        <Text style={[ui.body, { marginBottom: 12 }]}>For every signed-in person. Guests can't translate documents.</Text>
        <Field label="Documents per week" value={weekly} onChangeText={setWeekly} keyboardType="number-pad" maxLength={4} />
        <Field label="Words per document" value={maxWords} onChangeText={setMaxWords} keyboardType="number-pad" maxLength={6} />
        <ActionButton
          label="Save limits"
          onPress={() => {
            setMessage(null);
            save.mutate();
          }}
          busy={save.isPending}
          disabled={!validWeekly || !validWords || !changed}
        />
        {!validWords && maxWords ? <InlineError message="Words per document must be 100 to 100,000." /> : null}
        {message ? (
          <Text style={[ui.label, { marginTop: 10, color: message.ok ? Colors.success : Colors.error }]} accessibilityLiveRegion="polite">
            {message.text}
          </Text>
        ) : null}
      </GlassCard>

      <GlassCard variant="default" style={ui.card}>
        <SectionHeader title="Personal limits" />
        <Text style={[ui.body, { marginBottom: 12 }]}>Set one from a person's row in People and roles.</Text>
        {!d || d.userLimits.length === 0 ? (
          <Text style={ui.body}>No personal limits.</Text>
        ) : (
          d.userLimits.map((u) => (
            <View key={u.userId} style={[ui.row, ui.rowLine]}>
              <View style={{ flex: 1 }}>
                <Text style={ui.bodyStrong} numberOfLines={1}>{u.email ?? 'Member'}</Text>
                <Text style={ui.small}>{u.weeklyLimit} a week</Text>
              </View>
              <ActionButton
                label="Remove"
                tone="quiet"
                compact
                busy={clearPersonal.isPending && clearPersonal.variables === u.userId}
                onPress={() => clearPersonal.mutate(u.userId)}
              />
            </View>
          ))
        )}
      </GlassCard>
    </>
  );
}
