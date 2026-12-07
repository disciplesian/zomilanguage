import React, { useState } from 'react';
import {
  View,
} from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookPlus, X } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import { dismissMissingWord, fetchVerifiedSummary, saveCorrection, type MissingWordRow } from '@/lib/portal';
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

const LANG_LABEL = { english: 'English', zomi: 'Zomi' } as const;
const other = (s: 'english' | 'zomi') => (s === 'zomi' ? 'english' : 'zomi');

/**
 * Words the AI had to translate because the dictionary lacked them, most
 * frequent first. "Add to dictionary" saves a verified answer that every app
 * uses within a minute, offline after the next sync.
 */
export default function MissingWordsSection({ getToken }: { getToken: TokenGetter }) {
  const qc = useQueryClient();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [translation, setTranslation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [savedWord, setSavedWord] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-verified', 30],
    queryFn: async () => fetchVerifiedSummary(await getToken(), 30),
    retry: 1,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-verified'] });
  };

  const add = useMutation({
    mutationFn: async (row: MissingWordRow) =>
      saveCorrection(await getToken(), {
        text: row.word,
        source: row.source,
        target: other(row.source),
        translation: translation.trim(),
        note: 'Added from missing words (phone)',
      }),
    onSuccess: (_d, row) => {
      tapFeedback('success');
      setSavedWord(row.word);
      setOpenKey(null);
      setTranslation('');
      refresh();
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not add the word.'));
    },
  });

  const dismiss = useMutation({
    mutationFn: async (row: MissingWordRow) => dismissMissingWord(await getToken(), row.word, row.source),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e, 'Could not dismiss the word.')),
  });

  const rows = query.data?.missing ?? [];

  return (
    <GlassCard variant="yellow" style={ui.card}>
      <SectionHeader title="Missing words" right={<CountChip label={`${rows.length} waiting`} tone={rows.length ? 'warn' : 'default'} />} />
      <Text style={[ui.body, { marginBottom: 12 }]}>
        Words people looked up that the dictionary doesn't have yet, from the last 30 days. Adding one makes it verified for
        everyone.
      </Text>
      {savedWord ? (
        <Text style={[ui.label, { color: Colors.success, marginBottom: 8 }]} accessibilityLiveRegion="polite">
          "{savedWord}" is now verified.
        </Text>
      ) : null}
      <InlineError message={error} />
      {query.isLoading ? (
        <LoadingRow />
      ) : query.error ? (
        <InlineError message={errorText(query.error, 'Could not load missing words.')} />
      ) : rows.length === 0 ? (
        <Text style={ui.body}>Nothing waiting. Every word looked up recently is in the dictionary.</Text>
      ) : (
        rows.slice(0, 60).map((row) => {
          const key = `${row.source}:${row.word}`;
          const open = openKey === key;
          return (
            <View key={key} style={ui.row}>
              <View style={ui.rowLine}>
                <View style={{ flex: 1 }}>
                  <Text style={[ui.bodyStrong, { fontSize: 17 }]}>{row.word}</Text>
                  <Text style={ui.small}>
                    {LANG_LABEL[row.source]} · looked up {row.hits}× · last {formatDate(row.lastSeen)}
                  </Text>
                </View>
              </View>
              {open ? (
                <View style={{ marginTop: 12 }}>
                  <Field
                    label={`Meaning in ${LANG_LABEL[other(row.source)]}`}
                    value={translation}
                    onChangeText={setTranslation}
                    autoFocus
                    autoCapitalize="none"
                    returnKeyType="done"
                    placeholder={row.source === 'english' ? 'Zomi word' : 'English word'}
                    testID={`missing-input-${row.word}`}
                  />
                  <View style={[ui.rowLine, { gap: 8 }]}>
                    <View style={{ flex: 1 }}>
                      <ActionButton
                        label="Save as verified"
                        onPress={() => {
                          setError(null);
                          add.mutate(row);
                        }}
                        busy={add.isPending}
                        disabled={!translation.trim()}
                        testID={`missing-save-${row.word}`}
                      />
                    </View>
                    <ActionButton label="Cancel" tone="quiet" onPress={() => setOpenKey(null)} />
                  </View>
                </View>
              ) : (
                <View style={[ui.rowLine, { gap: 8, marginTop: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <ActionButton
                      label="Add to dictionary"
                      icon={<BookPlus size={18} color={Colors.background} />}
                      onPress={() => {
                        setError(null);
                        setSavedWord(null);
                        setTranslation('');
                        setOpenKey(key);
                      }}
                      testID={`missing-add-${row.word}`}
                    />
                  </View>
                  <ActionButton
                    label="Dismiss"
                    tone="quiet"
                    compact
                    icon={<X size={16} color={Colors.textSecondary} />}
                    busy={dismiss.isPending && dismiss.variables?.word === row.word}
                    onPress={() => dismiss.mutate(row)}
                  />
                </View>
              )}
            </View>
          );
        })
      )}
    </GlassCard>
  );
}
