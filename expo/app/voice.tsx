import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { ArrowLeftRight, BadgeCheck, Bookmark, Check, Copy, Sparkles, Volume2, VolumeX, WifiOff } from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import BuddyHornbill from '@/components/media/BuddyHornbill';
import MicOrb from '@/components/media/MicOrb';
import VoiceWave from '@/components/media/VoiceWave';
import { useSaveSheet } from '@/components/library/SaveToCollectionSheet';
import { ReportIconButton, useFeedbackSheet, type FeedbackTarget } from '@/components/TranslationFeedback';
import type { NewItem } from '@/contexts/CollectionsContext';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { useQuickTranslate, type QuickLanguage, type QuickResult } from '@/hooks/useQuickTranslate';
import { MAX_RECORDING_MS, useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { MediaError, mediaErrorMessage, transcribeRecording } from '@/lib/media';
import { speakText, stopSpeaking } from '@/lib/speak';

const BG = ['#0B0F24', '#141A3C', '#1E1A48'] as const;
const CYAN = '#00F0FF';
const MINT = '#4DE8C2';
const YELLOW = '#FFF200';
const native = Platform.OS !== 'web';

type Phase = 'idle' | 'listening' | 'thinking';

interface Turn {
  id: string;
  said: string;
  translation: string;
  source: QuickResult['source'];
  from: QuickLanguage;
  to: QuickLanguage;
}

const formatTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Speak to translate: tap the orb, speak, and the translation pops in and is read aloud. */
export default function VoiceScreen() {
  const save = useSaveSheet();
  const feedback = useFeedbackSheet();
  const { t } = useUiLanguage();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { getAccessToken } = useAuth();
  const quick = useQuickTranslate();

  const [from, setFrom] = useState<QuickLanguage>('zomi');
  const to: QuickLanguage = from === 'zomi' ? 'english' : 'zomi';
  const [phase, setPhase] = useState<Phase>('idle');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [notice, setNotice] = useState<{ text: string; limit?: boolean } | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [justDone, setJustDone] = useState(false);
  const swapSpin = useState(() => new Animated.Value(0))[0];

  const handleRecording = useCallback(
    async (uri: string | null) => {
      if (!uri) {
        setPhase('idle');
        return;
      }
      setPhase('thinking');
      setNotice(null);
      try {
        const token = await getAccessToken();
        const said = await transcribeRecording(uri, from, token);
        if (!said) throw new Error('no_speech');
        const result = await quick.translate(said, from, to);
        if (!result.ok) {
          setNotice({ text: result.message ?? 'Translation failed. Please try again.', limit: result.limit });
          setTurns((prev) => [{ id: `${Date.now()}`, said, translation: '', source: 'error', from, to }, ...prev]);
          setPhase('idle');
          return;
        }
        setTurns((prev) => [{ id: `${Date.now()}`, said, translation: result.text, source: result.source, from, to }, ...prev]);
        setPhase('idle');
        setJustDone(true);
        setTimeout(() => setJustDone(false), 1600);
        if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        if (autoSpeak) speakText(result.text, to);
      } catch (err) {
        setNotice({ text: mediaErrorMessage(err instanceof Error && err.message === 'no_speech' ? new MediaError('no_speech', 422) : err) });
        setPhase('idle');
        if (native) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
      }
    },
    [autoSpeak, from, getAccessToken, quick, to]
  );

  const recorder = useVoiceRecorder((uri) => {
    handleRecording(uri).catch(() => undefined);
  });

  useEffect(() => () => stopSpeaking(), []);

  const onOrb = useCallback(async () => {
    if (phase === 'listening') {
      const uri = await recorder.stop();
      await handleRecording(uri);
      return;
    }
    stopSpeaking();
    setNotice(null);
    const ok = await recorder.start();
    if (ok) setPhase('listening');
    else {
      setNotice({ text: 'Microphone access is off. Turn it on in your phone settings to speak.' });
    }
  }, [handleRecording, phase, recorder]);

  const swap = useCallback(() => {
    if (phase !== 'idle') return;
    if (native) Haptics.selectionAsync().catch(() => undefined);
    setFrom((f) => (f === 'zomi' ? 'english' : 'zomi'));
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) return;
        swapSpin.setValue(0);
        Animated.timing(swapSpin, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.6)), useNativeDriver: native }).start();
      })
      .catch(() => undefined);
  }, [phase, swapSpin]);

  const status =
    phase === 'listening'
      ? t('Listening…')
      : phase === 'thinking'
        ? t('Translating…')
        : turns.length === 0
          ? t('Tap the microphone and speak')
          : t('Tap to speak again');

  const langName = (l: QuickLanguage) => (l === 'zomi' ? 'Zomi' : 'English');
  const mood = phase === 'listening' ? 'listening' : phase === 'thinking' ? 'thinking' : justDone ? 'happy' : 'idle';

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          title: t('Speak'),
          headerTransparent: true,
          headerTintColor: '#FFFFFF',
          headerRight: () => (
            <Pressable
              onPress={() => {
                setAutoSpeak((v) => !v);
                if (autoSpeak) stopSpeaking();
              }}
              hitSlop={10}
              accessibilityRole="switch"
              accessibilityState={{ checked: autoSpeak }}
              accessibilityLabel={t('Read translations aloud')}
              style={styles.headerBtn}
              testID="voice-autospeak"
            >
              {autoSpeak ? <Volume2 size={22} color={CYAN} /> : <VolumeX size={22} color="rgba(255,255,255,0.6)" />}
            </Pressable>
          ),
        }}
      />
      <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      <View pointerEvents="none" style={[styles.blob, { top: 80, left: -80, backgroundColor: 'rgba(0,240,255,0.10)' }]} />
      <View pointerEvents="none" style={[styles.blob, { top: 320, right: -100, backgroundColor: 'rgba(77,232,194,0.08)' }]} />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 56, paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Direction */}
        <View style={styles.dirRow}>
          <View style={[styles.langPill, styles.langFrom]}>
            <Text style={styles.langLabel}>{t('I speak')}</Text>
            <View style={styles.langNameRow}>
              <Text style={styles.langName}>{langName(from)}</Text>
              {from === 'zomi' && (
                <View style={styles.beta}>
                  <Text style={styles.betaText}>Beta</Text>
                </View>
              )}
            </View>
          </View>
          <Pressable onPress={swap} style={styles.swap} accessibilityRole="button" accessibilityLabel={t('Swap languages')} testID="voice-swap">
            <Animated.View
              style={{ transform: [{ rotate: swapSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}
            >
              <ArrowLeftRight size={20} color="#0B0F24" />
            </Animated.View>
          </Pressable>
          <View style={styles.langPill}>
            <Text style={styles.langLabel}>{t('Translate to')}</Text>
            <Text style={styles.langName}>{langName(to)}</Text>
          </View>
        </View>

        {/* Stage */}
        <View style={styles.stage}>
          <BuddyHornbill mood={mood} size={70} />
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {status}
          </Text>
          <View style={styles.waveBox}>
            <VoiceWave level={recorder.level} active={phase === 'listening'} color={phase === 'listening' ? '#FFB547' : CYAN} />
          </View>
          <MicOrb
            recording={phase === 'listening'}
            level={recorder.level}
            busy={phase === 'thinking'}
            onPress={() => {
              onOrb().catch(() => undefined);
            }}
            accessibilityLabel={phase === 'listening' ? t('Stop and translate') : t('Start speaking')}
            testID="voice-orb"
          />
          <Text style={styles.timer}>
            {phase === 'listening' ? `${formatTime(recorder.elapsedMs)} / ${formatTime(MAX_RECORDING_MS)}` : ' '}
          </Text>
        </View>

        {notice && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{t(notice.text)}</Text>
            {notice.limit && (
              <Pressable onPress={() => router.push('/(tabs)/settings' as never)} style={styles.noticeBtn} accessibilityRole="button">
                <Text style={styles.noticeBtnText}>{t('Sign in')}</Text>
              </Pressable>
            )}
          </View>
        )}

        {turns.map((turn, i) => (
          <TurnCard key={turn.id} turn={turn} fresh={i === 0} onSave={save.open} onReport={(target) => feedback.open(target, 'report')} />
        ))}

        {turns.length === 0 && !notice && (
          <View style={styles.tips}>
            <Sparkles size={16} color={YELLOW} />
            <Text style={styles.tipText}>
              {t('Speak one or two sentences at a time. Words from the verified dictionary are used first.')}
            </Text>
          </View>
        )}
      </ScrollView>
      {save.sheet}
      {feedback.sheet}
    </View>
  );
}

function TurnCard({
  turn,
  fresh,
  onSave,
  onReport,
}: {
  turn: Turn;
  fresh: boolean;
  onSave: (item: NewItem) => void;
  onReport: (target: FeedbackTarget) => void;
}) {
  const { t } = useUiLanguage();
  const enter = useState(() => new Animated.Value(fresh ? 0 : 1))[0];
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!fresh) return;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) {
          enter.setValue(1);
          return;
        }
        Animated.spring(enter, { toValue: 1, speed: 12, bounciness: 10, useNativeDriver: native }).start();
      })
      .catch(() => enter.setValue(1));
  }, [enter, fresh]);

  const copy = async () => {
    await Clipboard.setStringAsync(turn.translation);
    setCopied(true);
    if (native) Haptics.selectionAsync().catch(() => undefined);
    setTimeout(() => setCopied(false), 1400);
  };

  const badge =
    turn.source === 'verified'
      ? { label: t('Verified'), color: MINT, Icon: BadgeCheck }
      : turn.source === 'offline'
        ? { label: t('Offline'), color: '#FFB547', Icon: WifiOff }
        : turn.source === 'ai'
          ? { label: 'AI', color: CYAN, Icon: Sparkles }
          : null;

  return (
    <Animated.View
      style={[
        styles.card,
        {
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
          ],
        },
      ]}
    >
      <Text style={styles.cardLabel}>
        {t('You said')} · {turn.from === 'zomi' ? 'Zomi' : 'English'}
      </Text>
      <Text style={styles.said} selectable>
        {turn.said}
      </Text>
      {turn.translation ? (
        <>
          <View style={styles.divider} />
          <View style={styles.cardHead}>
            <Text style={styles.cardLabel}>{turn.to === 'zomi' ? 'Zomi' : 'English'}</Text>
            {badge && (
              <View style={[styles.badge, { borderColor: `${badge.color}66`, backgroundColor: `${badge.color}1A` }]}>
                <badge.Icon size={12} color={badge.color} />
                <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            )}
          </View>
          <Text style={styles.translation} selectable>
            {turn.translation}
          </Text>
          <View style={styles.actions}>
            <Pressable
              onPress={() =>
                speakText(turn.translation, turn.to, { onStart: () => setSpeaking(true), onDone: () => setSpeaking(false) })
              }
              style={[styles.action, speaking && { borderColor: CYAN }]}
              accessibilityRole="button"
              accessibilityLabel={t('Listen')}
            >
              <Volume2 size={18} color={CYAN} />
              <Text style={styles.actionText}>{t('Listen')}</Text>
              {turn.to === 'zomi' && <Text style={styles.actionBeta}>Beta</Text>}
            </Pressable>
            <Pressable onPress={() => copy().catch(() => undefined)} style={styles.action} accessibilityRole="button" accessibilityLabel={t('Copy')}>
              {copied ? <Check size={18} color={MINT} /> : <Copy size={18} color="#FFFFFF" />}
              <Text style={styles.actionText}>{copied ? t('Copied') : t('Copy')}</Text>
            </Pressable>
            {turn.source !== 'error' && (
              <Pressable
                onPress={() => onSave({ front: turn.said, back: turn.translation, from: turn.from, to: turn.to, source: turn.source === 'error' ? 'ai' : turn.source })}
                style={styles.action}
                accessibilityRole="button"
                accessibilityLabel={t('Save to list')}
              >
                <Bookmark size={18} color="#FFFFFF" />
                <Text style={styles.actionText}>{t('Save')}</Text>
              </Pressable>
            )}
            {turn.source !== 'error' && turn.source !== 'verified' && (
              <ReportIconButton
                onPress={() =>
                  onReport({ sourceText: turn.said, translatedText: turn.translation, sourceLang: turn.from, targetLang: turn.to })
                }
              />
            )}
          </View>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0F24' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  scroll: { paddingHorizontal: 20, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dirRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  langPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  langFrom: { borderColor: 'rgba(0,240,255,0.45)', backgroundColor: 'rgba(0,240,255,0.08)' },
  langLabel: { fontSize: 12, color: 'rgba(255,255,255,0.6)', fontWeight: '500' },
  langNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  langName: { fontSize: 17, color: '#FFFFFF', fontWeight: '600', marginTop: 2 },
  beta: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: 'rgba(255,242,0,0.16)' },
  betaText: { fontSize: 12, color: YELLOW, fontWeight: '600' },
  swap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: CYAN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: { alignItems: 'center', paddingTop: 8 },
  status: { fontSize: 17, color: '#FFFFFF', fontWeight: '600', marginTop: 4, textAlign: 'center' },
  waveBox: { height: 56, marginTop: 10, justifyContent: 'center' },
  timer: { fontSize: 13, color: 'rgba(255,255,255,0.6)', fontWeight: '500', marginTop: -8, fontVariant: ['tabular-nums'] },
  notice: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,181,71,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.4)',
    gap: 10,
  },
  noticeText: { fontSize: 15, color: '#FFFFFF', lineHeight: 21 },
  noticeBtn: {
    alignSelf: 'flex-start',
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: CYAN,
    justifyContent: 'center',
  },
  noticeBtnText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  card: {
    padding: 16,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { fontSize: 12, color: 'rgba(255,255,255,0.55)', fontWeight: '500', textTransform: 'uppercase', letterSpacing: 0.6 },
  said: { fontSize: 15, color: 'rgba(255,255,255,0.85)', marginTop: 6, lineHeight: 21 },
  divider: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginVertical: 12 },
  translation: { fontSize: 20, color: '#FFFFFF', fontWeight: '500', marginTop: 6, lineHeight: 28 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  actionText: { fontSize: 15, color: '#FFFFFF', fontWeight: '500' },
  actionBeta: { fontSize: 12, color: YELLOW, fontWeight: '600' },
  tips: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'flex-start',
  },
  tipText: { flex: 1, fontSize: 15, color: 'rgba(255,255,255,0.75)', lineHeight: 21 },
});
