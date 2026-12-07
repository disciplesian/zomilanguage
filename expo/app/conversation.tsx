import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { ArrowUpDown, BookmarkCheck, Bookmark, Share, Volume2, VolumeX, X } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import BuddyHornbill from '@/components/media/BuddyHornbill';
import MicOrb from '@/components/media/MicOrb';
import VoiceWave from '@/components/media/VoiceWave';
import { useExportSheet } from '@/components/library/ExportSheet';
import { sourceFromString } from '@/lib/libraryExport';
import { useAuth } from '@/contexts/AuthContext';
import { useTranslationCache } from '@/contexts/TranslationCacheContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { useQuickTranslate, type QuickLanguage } from '@/hooks/useQuickTranslate';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { MediaError, mediaErrorMessage, transcribeRecording } from '@/lib/media';
import { speakText, stopSpeaking } from '@/lib/speak';

const native = Platform.OS !== 'web';
const CYAN = '#00F0FF';
const MINT = '#4DE8C2';
const YELLOW = '#FFF200';
const PINK = '#FF8FB1';

type Side = 'top' | 'bottom';

interface Turn {
  id: string;
  side: Side;
  said: string;
  saidLang: QuickLanguage;
  translation: string;
  translationLang: QuickLanguage;
  source: string;
  at: number;
}

const other = (l: QuickLanguage): QuickLanguage => (l === 'zomi' ? 'english' : 'zomi');

/**
 * Face-to-face conversation: the phone lies between two people. The top half is
 * turned to face the other person. Each taps their microphone and speaks; the
 * translation shows large on both halves and is read aloud.
 */
export default function ConversationScreen() {
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { getAccessToken } = useAuth();
  const cache = useTranslationCache();
  const quick = useQuickTranslate();

  const [bottomLang, setBottomLang] = useState<QuickLanguage>('zomi');
  const topLang = other(bottomLang);
  const [active, setActive] = useState<Side | null>(null);
  const [thinking, setThinking] = useState<Side | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState<{ side: Side; text: string } | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [saved, setSaved] = useState(false);
  const exporter = useExportSheet();
  const spin = useState(() => new Animated.Value(0))[0];

  const langOf = useCallback((side: Side) => (side === 'bottom' ? bottomLang : topLang), [bottomLang, topLang]);

  const finish = useCallback(
    async (side: Side, uri: string | null) => {
      setActive(null);
      if (!uri) return;
      setThinking(side);
      setError(null);
      const from = langOf(side);
      const to = other(from);
      try {
        const said = await transcribeRecording(uri, from, await getAccessToken());
        if (!said) throw new MediaError('no_speech', 422);
        const result = await quick.translate(said, from, to, { save: false });
        if (!result.ok) {
          setError({ side, text: result.message ?? 'Translation failed. Please try again.' });
          return;
        }
        setTurns((prev) => [
          ...prev,
          { id: `${Date.now()}`, side, said, saidLang: from, translation: result.text, translationLang: to, source: result.source, at: Date.now() },
        ]);
        setSaved(false);
        if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        if (autoSpeak) speakText(result.text, to);
      } catch (err) {
        setError({ side, text: mediaErrorMessage(err) });
        if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      } finally {
        setThinking(null);
      }
    },
    [autoSpeak, getAccessToken, langOf, quick]
  );

  const recorder = useVoiceRecorder((uri) => {
    if (active) finish(active, uri).catch(() => undefined);
  });

  useEffect(() => () => stopSpeaking(), []);

  const onMic = useCallback(
    async (side: Side) => {
      if (active === side) {
        const uri = await recorder.stop();
        await finish(side, uri);
        return;
      }
      if (active || thinking) return;
      stopSpeaking();
      setError(null);
      const ok = await recorder.start();
      if (ok) setActive(side);
      else setError({ side, text: 'Microphone access is off. Turn it on in your phone settings to speak.' });
    },
    [active, finish, recorder, thinking]
  );

  const swap = useCallback(() => {
    if (active || thinking) return;
    if (native) Haptics.selectionAsync().catch(() => undefined);
    setBottomLang((l) => other(l));
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) return;
        spin.setValue(0);
        Animated.timing(spin, { toValue: 1, duration: 450, easing: Easing.out(Easing.back(1.5)), useNativeDriver: native }).start();
      })
      .catch(() => undefined);
  }, [active, spin, thinking]);

  const save = useCallback(() => {
    if (!turns.length || saved) return;
    for (const turn of turns) {
      cache.save({
        sourceText: turn.said,
        translatedText: turn.translation,
        sourceLanguage: turn.saidLang,
        targetLanguage: turn.translationLang,
        confidence: turn.source === 'verified' ? 100 : 90,
        model: turn.source === 'verified' ? 'verified-dictionary' : 'conversation',
      });
    }
    setSaved(true);
    if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [cache, saved, turns]);

  const half = (side: Side) => (
    <ConversationHalf
      side={side}
      lang={langOf(side)}
      turns={turns}
      recording={active === side}
      thinking={thinking === side}
      otherBusy={(active !== null && active !== side) || (thinking !== null && thinking !== side)}
      level={active === side ? recorder.level : 0}
      error={error?.side === side ? error.text : null}
      onMic={() => {
        onMic(side).catch(() => undefined);
      }}
    />
  );

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.half, styles.topHalf, { paddingBottom: insets.top + 8 }]}>{half('top')}</View>

      <View style={styles.divider}>
        <LinearGradient colors={['#1E1A48', '#0B0F24']} style={StyleSheet.absoluteFillObject} />
        <Pressable onPress={() => router.back()} style={styles.divBtn} accessibilityRole="button" accessibilityLabel={t('Close')} testID="conv-close">
          <X size={20} color="#FFFFFF" />
        </Pressable>
        <Pressable
          onPress={() => setAutoSpeak((v) => !v)}
          style={styles.divBtn}
          accessibilityRole="switch"
          accessibilityState={{ checked: autoSpeak }}
          accessibilityLabel={t('Read translations aloud')}
        >
          {autoSpeak ? <Volume2 size={20} color={CYAN} /> : <VolumeX size={20} color="rgba(255,255,255,0.55)" />}
        </Pressable>
        <View style={styles.divCenter}>
          <BuddyHornbill mood={active ? 'listening' : thinking ? 'thinking' : 'idle'} size={34} />
        </View>
        <Pressable onPress={swap} style={[styles.divBtn, { backgroundColor: CYAN }]} accessibilityRole="button" accessibilityLabel={t('Swap languages')} testID="conv-swap">
          <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
            <ArrowUpDown size={20} color="#0B0F24" />
          </Animated.View>
        </Pressable>
        <Pressable
          onPress={save}
          disabled={!turns.length}
          style={[styles.divBtn, !turns.length && { opacity: 0.4 }, saved && { borderColor: MINT }]}
          accessibilityRole="button"
          accessibilityLabel={saved ? t('Saved to history') : t('Save to history')}
          testID="conv-save"
        >
          {saved ? <BookmarkCheck size={20} color={MINT} /> : <Bookmark size={20} color="#FFFFFF" />}
        </Pressable>
        <Pressable
          onPress={() =>
            exporter.open({
              title: `${t('Conversation')} ${new Date(turns[0]?.at ?? Date.now()).toLocaleDateString()}`,
              kind: 'conversation',
              formats: ['pdf', 'txt', 'print'],
              rows: () =>
                turns.map((turn) => ({
                  front: turn.said,
                  back: turn.translation,
                  from: turn.saidLang,
                  to: turn.translationLang,
                  source: sourceFromString(turn.source),
                  at: turn.at,
                  speaker: turn.side === 'top' ? 'Person A' : 'Person B',
                })),
            })
          }
          disabled={!turns.length}
          style={[styles.divBtn, !turns.length && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel={t('Export')}
          testID="conv-export"
        >
          <Share size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={[styles.half, { paddingBottom: insets.bottom + 8 }]}>{half('bottom')}</View>
      {exporter.sheet}
    </View>
  );
}

interface HalfProps {
  side: Side;
  lang: QuickLanguage;
  turns: Turn[];
  recording: boolean;
  thinking: boolean;
  otherBusy: boolean;
  level: number;
  error: string | null;
  onMic: () => void;
}

function ConversationHalf({ side, lang, turns, recording, thinking, otherBusy, level, error, onMic }: HalfProps) {
  const { t } = useUiLanguage();
  const accent = side === 'bottom' ? CYAN : PINK;
  const orbColors = side === 'bottom' ? ([CYAN, MINT] as const) : ([PINK, '#FFB547'] as const);
  const last = turns[turns.length - 1];
  const big = last ? (last.saidLang === lang ? last.said : last.translation) : '';
  const small = last ? (last.saidLang === lang ? last.translation : last.said) : '';
  const mine = last?.side === side;
  const langName = lang === 'zomi' ? 'Zomi' : 'English';

  const status = recording
    ? t('Listening…')
    : thinking
      ? t('Translating…')
      : lang === 'zomi'
        ? 'Hong pau in'
        : 'Tap and speak';

  return (
    <View style={styles.halfInner}>
      <LinearGradient
        colors={side === 'bottom' ? ['#0B0F24', '#141A3C'] : ['#1A1235', '#0B0F24']}
        style={StyleSheet.absoluteFillObject}
      />
      <View style={styles.halfHead}>
        <View style={[styles.langChip, { borderColor: `${accent}66` }]}>
          <View style={[styles.langDot, { backgroundColor: accent }]} />
          <Text style={styles.langChipText}>{langName}</Text>
          {lang === 'zomi' && <Text style={styles.beta}>Beta</Text>}
        </View>
        {turns.length > 0 && (
          <Text style={styles.count}>
            {turns.length} {turns.length === 1 ? t('message') : t('messages')}
          </Text>
        )}
      </View>

      <ScrollView style={styles.msgScroll} contentContainerStyle={styles.msgContent} showsVerticalScrollIndicator={false}>
        {error ? (
          <Text style={styles.error}>{t(error)}</Text>
        ) : last ? (
          <Bubble key={last.id} big={big} small={small} mine={mine} accent={accent} lang={lang} />
        ) : (
          <Text style={styles.placeholder}>
            {lang === 'zomi' ? 'Na microphone hong nek inla, pau in.' : 'Tap your microphone and speak.'}
          </Text>
        )}
      </ScrollView>

      <View style={styles.micRow}>
        <View style={styles.waveSide}>
          <VoiceWave level={level} active={recording} color={accent} bars={9} height={36} />
        </View>
        <MicOrb
          recording={recording}
          level={level}
          busy={thinking}
          disabled={otherBusy}
          size={84}
          colors={orbColors}
          onPress={onMic}
          accessibilityLabel={recording ? t('Stop and translate') : `${t('Start speaking')}: ${langName}`}
          testID={`conv-mic-${side}`}
        />
        <View style={styles.waveSide}>
          <Text style={styles.status} numberOfLines={2}>
            {status}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Bubble({ big, small, mine, accent, lang }: { big: string; small: string; mine: boolean; accent: string; lang: QuickLanguage }) {
  const pop = useState(() => new Animated.Value(0))[0];
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) {
          pop.setValue(1);
          return;
        }
        Animated.spring(pop, { toValue: 1, speed: 12, bounciness: 12, useNativeDriver: native }).start();
      })
      .catch(() => pop.setValue(1));
  }, [pop]);

  return (
    <Animated.View
      style={[
        styles.bubble,
        { borderColor: mine ? 'rgba(255,255,255,0.12)' : `${accent}55`, backgroundColor: mine ? 'rgba(255,255,255,0.05)' : `${accent}14` },
        {
          opacity: pop,
          transform: [
            { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
            { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
          ],
        },
      ]}
    >
      <Text style={[styles.big, mine && styles.bigMine]} selectable>
        {big}
      </Text>
      <View style={styles.bubbleFoot}>
        <Text style={styles.small} numberOfLines={3}>
          {small}
        </Text>
        <Pressable
          onPress={() => speakText(big, lang, { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) })}
          hitSlop={8}
          style={styles.speak}
          accessibilityRole="button"
          accessibilityLabel="Listen"
        >
          <Volume2 size={20} color={speaking ? YELLOW : accent} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0F24' },
  half: { flex: 1 },
  topHalf: { transform: [{ rotate: '180deg' }] },
  halfInner: { flex: 1, paddingHorizontal: 18, paddingTop: 14, overflow: 'hidden' },
  halfHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  langDot: { width: 8, height: 8, borderRadius: 4 },
  langChipText: { fontSize: 15, color: '#FFFFFF', fontWeight: '600' },
  beta: { fontSize: 12, color: YELLOW, fontWeight: '600' },
  count: { fontSize: 12, color: 'rgba(255,255,255,0.5)', fontWeight: '500' },
  msgScroll: { flex: 1, marginTop: 10 },
  msgContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 6 },
  placeholder: { fontSize: 17, color: 'rgba(255,255,255,0.5)', textAlign: 'center', lineHeight: 24 },
  error: { fontSize: 15, color: '#FFB547', textAlign: 'center', lineHeight: 21 },
  bubble: { padding: 16, borderRadius: 22, borderWidth: 1 },
  big: { fontSize: 22, color: '#FFFFFF', fontWeight: '500', lineHeight: 30 },
  bigMine: { fontSize: 18, color: 'rgba(255,255,255,0.85)', lineHeight: 25 },
  bubbleFoot: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 10 },
  small: { flex: 1, fontSize: 13, color: 'rgba(255,255,255,0.55)', lineHeight: 18 },
  speak: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  micRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 150, marginTop: -6 },
  waveSide: { flex: 1, alignItems: 'center' },
  status: { fontSize: 13, color: 'rgba(255,255,255,0.7)', fontWeight: '500', textAlign: 'center' },
  divider: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(0,240,255,0.25)',
    overflow: 'hidden',
  },
  divBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  divCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: -6 },
});
