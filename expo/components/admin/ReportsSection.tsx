import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Wrench, X } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { fetchModeration, resolveReport, type ReportRow } from '@/lib/portal';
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

const langName = (code: string) =>
  code === 'zomi' || code === 'ctd' ? 'Zomi' : code === 'english' || code === 'en' ? 'English' : code;

/**
 * Translations people flagged as wrong, side by side. "Fix" saves the right
 * answer as a correction the translator always uses; "Dismiss" closes it.
 */
export default function ReportsSection({
  getToken,
  canFix,
  canDismiss,
}: {
  getToken: TokenGetter;
  canFix: boolean;
  canDismiss: boolean;
}) {
  const qc = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);
  const [fix, setFix] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-moderation'],
    queryFn: async () => fetchModeration(await getToken()),
    retry: 1,
  });

  const resolve = useMutation({
    mutationFn: async (input: { row: ReportRow; status: 'fixed' | 'dismissed' }) => {
      const token = await getToken();
      if (input.status === 'dismissed') return resolveReport(token, { id: input.row.id, status: 'dismissed' });
      return resolveReport(token, {
        id: input.row.id,
        status: 'fixed',
        sourceText: input.row.sourceText,
        translation: fix.trim(),
        sourceLang: input.row.sourceLang,
        targetLang: input.row.targetLang,
      });
    },
    onSuccess: (_d, input) => {
      tapFeedback('success');
      setDone(input.status === 'fixed' ? 'Saved. Everyone gets the fixed translation within a minute.' : 'Report dismissed.');
      setOpenId(null);
      void qc.invalidateQueries({ queryKey: ['admin-moderation'] });
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not update the report.'));
    },
  });

  const rows = query.data?.reports ?? [];
  const busyId = resolve.isPending ? resolve.variables?.row.id : null;

  return (
    <GlassCard variant="pink" style={ui.card}>
      <SectionHeader
        title="Reported translations"
        right={<CountChip label={`${rows.length} open`} tone={rows.length ? 'warn' : 'default'} />}
      />
      {done ? (
        <Text style={[ui.label, { color: Colors.success, marginBottom: 8 }]} accessibilityLiveRegion="polite">
          {done}
        </Text>
      ) : null}
      <InlineError message={error} />
      {query.isLoading ? (
        <LoadingRow />
      ) : query.error ? (
        <InlineError message={errorText(query.error, 'Could not load reports.')} />
      ) : rows.length === 0 ? (
        <Text style={ui.body}>No open reports. Translations people flag as wrong show up here.</Text>
      ) : (
        rows.map((row) => {
          const fixing = openId === row.id;
          const busy = busyId === row.id;
          return (
            <View key={row.id} style={ui.row}>
              <Text style={ui.label}>{langName(row.sourceLang)}</Text>
              <Text style={[ui.bodyStrong, { marginBottom: 8 }]} selectable>
                {row.sourceText}
              </Text>
              <Text style={ui.label}>{langName(row.targetLang)} · what the app said</Text>
              <Text style={[ui.body, { color: Colors.error }]} selectable>
                {row.translatedText}
              </Text>
              {row.reason ? (
                <Text style={[ui.body, { marginTop: 8 }]}>
                  <Text style={ui.label}>Reason: </Text>
                  {row.reason}
                </Text>
              ) : null}
              <Text style={[ui.small, { marginTop: 6 }]}>
                {row.signedIn ? 'Signed-in member' : 'Guest'} · {formatDate(row.createdAt)}
              </Text>

              {fixing ? (
                <View style={{ marginTop: 12 }}>
                  <Field
                    label={`Right translation in ${langName(row.targetLang)}`}
                    value={fix}
                    onChangeText={setFix}
                    autoFocus
                    multiline
                    style={{ minHeight: 60, textAlignVertical: 'top' }}
                  />
                  <View style={[ui.rowLine, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Save as correction"
                        busy={busy}
                        disabled={!fix.trim()}
                        onPress={() => {
                          setError(null);
                          resolve.mutate({ row, status: 'fixed' });
                        }}
                      />
                    </View>
                    <ActionButton label="Cancel" tone="quiet" onPress={() => setOpenId(null)} />
                  </View>
                </View>
              ) : (
                <View style={[ui.rowLine, { gap: 8, marginTop: 12 }]}>
                  {canFix ? (
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Fix"
                        icon={<Wrench size={18} color={Colors.background} />}
                        onPress={() => {
                          setError(null);
                          setDone(null);
                          setFix(row.translatedText);
                          setOpenId(row.id);
                        }}
                      />
                    </View>
                  ) : null}
                  {canDismiss ? (
                    <View style={canFix ? undefined : { flex: 1 }}>
                      <ActionButton
                        label="Dismiss"
                        tone="quiet"
                        compact={canFix}
                        busy={busy}
                        icon={<X size={16} color={Colors.textSecondary} />}
                        onPress={() => {
                          setError(null);
                          setDone(null);
                          resolve.mutate({ row, status: 'dismissed' });
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          );
        })
      )}
    </GlassCard>
  );
}
