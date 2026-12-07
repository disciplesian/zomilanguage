import React, { useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Text } from '@/components/ScaledText';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Pencil, Plus, Trash2 } from 'lucide-react-native';
import GlassCard from '@/components/GlassCard';
import Colors from '@/constants/colors';
import {
  deleteAnnouncement,
  fetchAdminAnnouncements,
  saveAnnouncement,
  type Announcement,
  type AnnouncementPlatform,
} from '@/lib/portal';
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
import AnnouncementPreview from './AnnouncementPreview';

const PLATFORMS: { id: AnnouncementPlatform; label: string }[] = [
  { id: 'all', label: 'Everyone' },
  { id: 'ios', label: 'iPhone' },
  { id: 'android', label: 'Android' },
  { id: 'web', label: 'Website' },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" from an ISO time, in the phone's own time zone. */
function toDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local start (or end) of a day as an ISO time, or null when empty. */
function fromDay(day: string, endOfDay: boolean): string | null {
  if (!day.trim()) return null;
  const [y, m, d] = day.trim().split('-').map(Number);
  const date = endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function status(a: Announcement): { label: string; tone: 'default' | 'warn' } {
  const now = Date.now();
  if (a.endsAt && new Date(a.endsAt).getTime() < now) return { label: 'Ended', tone: 'default' };
  if (new Date(a.startsAt).getTime() > now) return { label: `Starts ${formatDate(a.startsAt)}`, tone: 'default' };
  return { label: 'Live', tone: 'warn' };
}

interface Draft {
  id?: string;
  title: string;
  body: string;
  platform: AnnouncementPlatform;
  start: string;
  end: string;
}

const EMPTY: Draft = { title: '', body: '', platform: 'all', start: '', end: '' };

/** Banners shown at the top of the apps and the website. Admins create and edit them. */
export default function AnnouncementsSection({ getToken, canEdit }: { getToken: TokenGetter; canEdit: boolean }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['admin-announcements'],
    queryFn: async () => fetchAdminAnnouncements(await getToken()),
    retry: 1,
  });

  const refresh = () => void qc.invalidateQueries({ queryKey: ['admin-announcements'] });

  const save = useMutation({
    mutationFn: async (d: Draft) =>
      saveAnnouncement(await getToken(), {
        id: d.id,
        title: d.title.trim(),
        body: d.body.trim(),
        platform: d.platform,
        startsAt: fromDay(d.start, false),
        endsAt: fromDay(d.end, true),
      }),
    onSuccess: () => {
      tapFeedback('success');
      setDraft(null);
      refresh();
    },
    onError: (e) => {
      tapFeedback('error');
      setError(errorText(e, 'Could not save the announcement.'));
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => deleteAnnouncement(await getToken(), id),
    onSuccess: () => {
      tapFeedback('success');
      refresh();
    },
    onError: (e) => setError(errorText(e, 'Could not delete the announcement.')),
  });

  const confirmDelete = (a: Announcement) => {
    const run = () => remove.mutate(a.id);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Delete "${a.title}"?`)) run();
      return;
    }
    Alert.alert('Delete announcement?', `"${a.title}" disappears from every app.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: run },
    ]);
  };

  const datesValid =
    !!draft &&
    (!draft.start || DATE_RE.test(draft.start.trim())) &&
    (!draft.end || DATE_RE.test(draft.end.trim()));
  const canSave = !!draft && draft.title.trim().length > 0 && draft.body.trim().length > 0 && datesValid;

  const rows = query.data ?? [];
  const liveCount = rows.filter((a) => status(a).label === 'Live').length;

  return (
    <GlassCard variant="purple" style={ui.card}>
      <SectionHeader
        title="Announcements"
        right={<CountChip label={`${liveCount} live`} tone={liveCount ? 'warn' : 'default'} />}
      />
      <Text style={[ui.body, { marginBottom: 12 }]}>
        A short banner at the top of the home screen. People can close it, and it ends on its end date.
      </Text>
      <InlineError message={error} />

      {canEdit && draft ? (
        <View style={[ui.row, { marginBottom: 12 }]}>
          <Text style={[ui.sectionTitle, { marginBottom: 12 }]}>{draft.id ? 'Edit announcement' : 'New announcement'}</Text>
          <Field
            label="Title"
            value={draft.title}
            onChangeText={(title) => setDraft({ ...draft, title })}
            maxLength={120}
            placeholder="Thu thak"
          />
          <Field
            label="Message"
            value={draft.body}
            onChangeText={(body) => setDraft({ ...draft, body })}
            maxLength={1000}
            multiline
            style={{ minHeight: 88, textAlignVertical: 'top' }}
          />
          <Text style={[ui.fieldLabel, { marginBottom: 6 }]}>Show on</Text>
          <View style={[ui.rowLine, { flexWrap: 'wrap', gap: 8, marginBottom: 12 }]}>
            {PLATFORMS.map((p) => {
              const on = draft.platform === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    tapFeedback();
                    setDraft({ ...draft, platform: p.id });
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[
                    ui.chip,
                    { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14 },
                    on && { backgroundColor: Colors.primary },
                  ]}
                >
                  <Text style={[ui.chipText, { fontSize: 13 }, on && { color: Colors.background }]}>{p.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <AnnouncementPreview title={draft.title} body={draft.body} platform={draft.platform} />
          <View style={[ui.rowLine, { gap: 8, alignItems: 'flex-start' }]}>
            <View style={{ flex: 1 }}>
              <Field
                label="Starts (optional)"
                value={draft.start}
                onChangeText={(start) => setDraft({ ...draft, start })}
                placeholder="2026-12-24"
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                maxLength={10}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Ends (optional)"
                value={draft.end}
                onChangeText={(end) => setDraft({ ...draft, end })}
                placeholder="2026-12-31"
                autoCapitalize="none"
                keyboardType="numbers-and-punctuation"
                maxLength={10}
              />
            </View>
          </View>
          {!datesValid ? <Text style={[ui.small, { color: Colors.error, marginBottom: 8 }]}>Write dates as YYYY-MM-DD.</Text> : null}
          <View style={[ui.rowLine, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <ActionButton
                label={draft.id ? 'Save changes' : 'Publish'}
                busy={save.isPending}
                disabled={!canSave}
                onPress={() => {
                  setError(null);
                  save.mutate(draft);
                }}
              />
            </View>
            <ActionButton label="Cancel" tone="quiet" onPress={() => setDraft(null)} />
          </View>
        </View>
      ) : canEdit ? (
        <View style={{ marginBottom: 12 }}>
          <ActionButton
            label="New announcement"
            icon={<Plus size={18} color={Colors.background} />}
            onPress={() => {
              setError(null);
              setDraft({ ...EMPTY });
            }}
            testID="announcement-new"
          />
        </View>
      ) : null}

      {query.isLoading ? (
        <LoadingRow />
      ) : query.error ? (
        <InlineError message={errorText(query.error, 'Could not load announcements.')} />
      ) : rows.length === 0 ? (
        <View style={[ui.rowLine, { paddingVertical: 8 }]}>
          <Megaphone size={18} color={Colors.textMuted} />
          <Text style={[ui.body, { flex: 1 }]}>No announcements yet.</Text>
        </View>
      ) : (
        rows.map((a) => {
          const s = status(a);
          return (
            <View key={a.id} style={ui.row}>
              <View style={[ui.rowLine, { marginBottom: 4 }]}>
                <CountChip label={s.label} tone={s.tone} />
                <Text style={[ui.small, { flex: 1 }]} numberOfLines={1}>
                  {PLATFORMS.find((p) => p.id === a.platform)?.label ?? 'Everyone'}
                  {a.endsAt ? ` · until ${formatDate(a.endsAt)}` : ''}
                </Text>
              </View>
              <Text style={ui.bodyStrong}>{a.title}</Text>
              <Text style={ui.body}>{a.body}</Text>
              {canEdit ? (
                <View style={[ui.rowLine, { gap: 8, marginTop: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <ActionButton
                      label="Edit"
                      tone="quiet"
                      icon={<Pencil size={16} color={Colors.text} />}
                      onPress={() => {
                        setError(null);
                        setDraft({
                          id: a.id,
                          title: a.title,
                          body: a.body,
                          platform: a.platform,
                          start: toDay(a.startsAt),
                          end: toDay(a.endsAt),
                        });
                      }}
                    />
                  </View>
                  <ActionButton
                    label="Delete"
                    tone="danger"
                    compact
                    busy={remove.isPending && remove.variables === a.id}
                    icon={<Trash2 size={16} color={Colors.error} />}
                    onPress={() => confirmDelete(a)}
                  />
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </GlassCard>
  );
}
