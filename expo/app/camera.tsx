import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import {
  ArrowRight,
  BadgeCheck,
  Bookmark,
  Camera as CameraIcon,
  Check,
  Copy,
  Flashlight,
  FlashlightOff,
  Images,
  RotateCcw,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react-native';

import { Text } from '@/components/ScaledText';
import BuddyHornbill from '@/components/media/BuddyHornbill';
import ScanOverlay from '@/components/media/ScanOverlay';
import { useSaveSheet } from '@/components/library/SaveToCollectionSheet';
import { ReportIconButton, useFeedbackSheet, type FeedbackTarget } from '@/components/TranslationFeedback';
import type { NewItem } from '@/contexts/CollectionsContext';
import { useTranslationCache } from '@/contexts/TranslationCacheContext';
import { useAuth } from '@/contexts/AuthContext';
import { useUiLanguage } from '@/contexts/UiLanguageContext';
import { useQuickTranslate, type QuickLanguage, type QuickResult } from '@/hooks/useQuickTranslate';
import { mediaErrorMessage, readPhotoLines } from '@/lib/media';
import { preparePhoto } from '@/lib/photoPrep';
import { speakText, stopSpeaking } from '@/lib/speak';

const BG = ['#0B0F24', '#141A3C', '#1E1A48'] as const;
const CYAN = '#00F0FF';
const MINT = '#4DE8C2';
const YELLOW = '#FFF200';
const native = Platform.OS !== 'web';

type Phase = 'aim' | 'reading' | 'result';

interface Line {
  original: string;
  translation: string | null;
  source: QuickResult['source'] | 'pending';
}

function haptic(kind: 'tap' | 'shutter' | 'success' | 'warn') {
  if (!native) return;
  if (kind === 'tap') Haptics.selectionAsync().catch(() => undefined);
  else if (kind === 'shutter') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => undefined);
  else if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
}

/** Camera translate: aim at a sign, letter or notice, snap, and each line appears with its translation. */
export default function CameraScreen() {
  const { t } = useUiLanguage();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { getAccessToken } = useAuth();
  const cache = useTranslationCache();
  const quick = useQuickTranslate();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [from, setFrom] = useState<QuickLanguage>('english');
  const save = useSaveSheet();
  const feedback = useFeedbackSheet();
  const to: QuickLanguage = from === 'zomi' ? 'english' : 'zomi';
  const [phase, setPhase] = useState<Phase>('aim');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const runRef = useRef(0);

  const flash = useState(() => new Animated.Value(0))[0];
  const shutterPress = useState(() => new Animated.Value(1))[0];

  useEffect(() => () => stopSpeaking(), []);

  const frameW = Math.min(winW - 48, 520);
  const frameH = Math.min(winH * 0.48, frameW * 1.25);

  const reset = useCallback(() => {
    runRef.current += 1;
    quick.cancel();
    setPhase('aim');
    setPhotoUri(null);
    setLines([]);
    setNotice(null);
  }, [quick]);

  const processPhoto = useCallback(
    async (uri: string, w?: number, h?: number) => {
      const run = ++runRef.current;
      setPhotoUri(uri);
      setPhase('reading');
      setNotice(null);
      setLines([]);
      try {
        const prepared = await preparePhoto(uri, w, h);
        const token = await getAccessToken();
        const found = await readPhotoLines(prepared.mimeType, prepared.data, token);
        if (run !== runRef.current) return;
        if (!found.length) throw new Error('no_text');
        setLines(found.map((original) => ({ original, translation: null, source: 'pending' })));
        setPhase('result');
        haptic('success');

        const done: string[] = [];
        for (let i = 0; i < found.length; i++) {
          const result = await quick.translate(found[i], from, to, { save: false });
          if (run !== runRef.current) return;
          if (!result.ok && result.limit) {
            setNotice(result.message ?? null);
            setLines((prev) => prev.map((l, j) => (j >= i ? { ...l, translation: '', source: 'error' } : l)));
            break;
          }
          done.push(result.ok ? result.text : '');
          setLines((prev) =>
            prev.map((l, j) => (j === i ? { ...l, translation: result.ok ? result.text : '', source: result.source } : l))
          );
        }
        const translated = done.filter(Boolean);
        if (translated.length) {
          cache.save({
            sourceText: found.slice(0, done.length).join('\n'),
            translatedText: done.join('\n'),
            sourceLanguage: from,
            targetLanguage: to,
            confidence: 90,
            model: 'camera',
          });
        }
      } catch (err) {
        if (run !== runRef.current) return;
        const message = err instanceof Error && err.message === 'no_text'
          ? 'No text found in this photo. Try again closer, with good light.'
          : mediaErrorMessage(err);
        setNotice(message);
        setPhase('result');
        haptic('warn');
      }
    },
    [cache, from, getAccessToken, quick, to]
  );

  const snap = useCallback(async () => {
    if (!cameraRef.current || phase !== 'aim') return;
    haptic('shutter');
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) return;
        flash.setValue(1);
        Animated.timing(flash, { toValue: 0, duration: 380, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
      })
      .catch(() => undefined);
    try {
      const pic = await cameraRef.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      if (pic?.uri) await processPhoto(pic.uri, pic.width, pic.height);
    } catch (err) {
      console.log('[camera] capture failed', err);
      setNotice('Could not take the photo. Please try again.');
    }
  }, [flash, phase, processPhoto]);

  const pick = useCallback(async () => {
    haptic('tap');
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      const asset = res.canceled ? null : res.assets?.[0];
      if (asset?.uri) await processPhoto(asset.uri, asset.width, asset.height);
    } catch (err) {
      console.log('[camera] pick failed', err);
    }
  }, [processPhoto]);

  const copyAll = useCallback(async () => {
    const text = lines.map((l) => l.translation).filter(Boolean).join('\n');
    if (!text) return;
    await Clipboard.setStringAsync(text);
    setCopied(true);
    haptic('tap');
    setTimeout(() => setCopied(false), 1400);
  }, [lines]);

  const directionPill = (
    <Pressable
      onPress={() => {
        if (phase !== 'aim') return;
        haptic('tap');
        setFrom((f) => (f === 'zomi' ? 'english' : 'zomi'));
      }}
      style={styles.dirPill}
      accessibilityRole="button"
      accessibilityLabel={t('Swap languages')}
      testID="camera-direction"
    >
      <Text style={styles.dirText}>{from === 'zomi' ? 'Zomi' : 'English'}</Text>
      <ArrowRight size={16} color={CYAN} />
      <Text style={styles.dirText}>{to === 'zomi' ? 'Zomi' : 'English'}</Text>
    </Pressable>
  );

  const header = <Stack.Screen options={{ title: t('Camera'), headerTransparent: true, headerTintColor: '#FFFFFF' }} />;

  // Permission states
  if (!permission) {
    return (
      <View style={styles.root}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      </View>
    );
  }

  if (!permission.granted && phase === 'aim') {
    return (
      <View style={styles.root}>
        {header}
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
        <View style={[styles.permWrap, { paddingTop: insets.top + 60 }]}>
          <BuddyHornbill mood="idle" size={84} />
          <Text style={styles.permTitle}>{t('Translate signs, letters and notices')}</Text>
          <Text style={styles.permBody}>
            {t('Point your camera at printed text and each line appears with its translation.')}
          </Text>
          {permission.canAskAgain ? (
            <Pressable
              onPress={() => {
                haptic('tap');
                requestPermission().catch(() => undefined);
              }}
              style={styles.primaryBtn}
              accessibilityRole="button"
              testID="camera-allow"
            >
              <CameraIcon size={20} color="#0B0F24" />
              <Text style={styles.primaryText}>{t('Allow camera')}</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => Linking.openSettings().catch(() => undefined)}
              style={styles.primaryBtn}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{t('Open settings')}</Text>
            </Pressable>
          )}
          <Pressable onPress={() => pick().catch(() => undefined)} style={styles.ghostBtn} accessibilityRole="button" testID="camera-pick-perm">
            <Images size={20} color="#FFFFFF" />
            <Text style={styles.ghostText}>{t('Choose a photo')}</Text>
          </Pressable>
          {permission.canAskAgain ? null : (
            <Text style={styles.permHint}>{t('Camera access is off for Zomi Translator.')}</Text>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {header}
      {phase === 'aim' ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFillObject}
          facing="back"
          enableTorch={torch}
          onCameraReady={() => setReady(true)}
        />
      ) : photoUri ? (
        <Image source={{ uri: photoUri }} style={StyleSheet.absoluteFillObject} resizeMode="cover" blurRadius={phase === 'result' ? 8 : 0} />
      ) : (
        <LinearGradient colors={BG} style={StyleSheet.absoluteFillObject} />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(11,15,36,0.85)', 'rgba(11,15,36,0.0)', 'rgba(11,15,36,0.0)', 'rgba(11,15,36,0.92)']}
        locations={[0, 0.22, 0.62, 1]}
        style={StyleSheet.absoluteFillObject}
      />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { backgroundColor: '#FFFFFF', opacity: flash }]} />

      {phase !== 'result' && (
        <View style={[styles.aimWrap, { paddingTop: insets.top + 56 }]} pointerEvents="box-none">
          {directionPill}
          <View style={{ marginTop: 22 }}>
            <ScanOverlay mode={phase === 'reading' ? 'reading' : 'aim'} width={frameW} height={frameH} />
          </View>
          <View style={styles.hintBubble}>
            {phase === 'reading' ? (
              <>
                <Sparkles size={16} color={YELLOW} />
                <Text style={styles.hintText}>{t('Reading the text…')}</Text>
              </>
            ) : (
              <Text style={styles.hintText}>{t('Fit the text inside the frame')}</Text>
            )}
          </View>
        </View>
      )}

      {phase === 'aim' && (
        <View style={[styles.controls, { paddingBottom: insets.bottom + 24 }]}>
          <Pressable onPress={() => pick().catch(() => undefined)} style={styles.sideBtn} accessibilityRole="button" accessibilityLabel={t('Choose a photo')} testID="camera-pick">
            <Images size={24} color="#FFFFFF" />
          </Pressable>
          <Animated.View style={{ transform: [{ scale: shutterPress }] }}>
            <Pressable
              onPress={() => snap().catch(() => undefined)}
              onPressIn={() => Animated.spring(shutterPress, { toValue: 0.88, speed: 50, bounciness: 0, useNativeDriver: native }).start()}
              onPressOut={() => Animated.spring(shutterPress, { toValue: 1, speed: 20, bounciness: 14, useNativeDriver: native }).start()}
              disabled={!ready}
              style={[styles.shutter, !ready && { opacity: 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={t('Take photo')}
              testID="camera-shutter"
            >
              <LinearGradient colors={[CYAN, MINT]} style={styles.shutterInner}>
                <CameraIcon size={28} color="#0B0F24" />
              </LinearGradient>
            </Pressable>
          </Animated.View>
          <Pressable
            onPress={() => {
              haptic('tap');
              setTorch((v) => !v);
            }}
            style={[styles.sideBtn, torch && { backgroundColor: 'rgba(255,242,0,0.25)', borderColor: YELLOW }]}
            accessibilityRole="switch"
            accessibilityState={{ checked: torch }}
            accessibilityLabel={t('Light')}
          >
            {torch ? <Flashlight size={24} color={YELLOW} /> : <FlashlightOff size={24} color="#FFFFFF" />}
          </Pressable>
        </View>
      )}

      {phase === 'result' && (
        <View style={[styles.sheet, { paddingTop: insets.top + 56 }]}>
          <View style={styles.sheetHead}>
            {directionPill}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {lines.some((l) => l.translation) && (
                <Pressable onPress={() => copyAll().catch(() => undefined)} style={styles.chip} accessibilityRole="button" accessibilityLabel={t('Copy all')}>
                  {copied ? <Check size={16} color={MINT} /> : <Copy size={16} color="#FFFFFF" />}
                  <Text style={styles.chipText}>{copied ? t('Copied') : t('Copy all')}</Text>
                </Pressable>
              )}
              <Pressable onPress={reset} style={[styles.chip, styles.chipPrimary]} accessibilityRole="button" accessibilityLabel={t('New photo')} testID="camera-retake">
                <RotateCcw size={16} color="#0B0F24" />
                <Text style={[styles.chipText, { color: '#0B0F24' }]}>{t('New photo')}</Text>
              </Pressable>
            </View>
          </View>
          <ScrollView contentContainerStyle={[styles.lines, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>
            {notice && (
              <View style={styles.notice}>
                <BuddyHornbill mood="thinking" size={48} />
                <Text style={styles.noticeText}>{t(notice)}</Text>
              </View>
            )}
            {lines.map((line, i) => (
              <LineCard key={`${i}-${line.original}`} line={line} index={i} from={from} to={to} onSave={save.open} onReport={(target) => feedback.open(target, 'report')} />
            ))}
          </ScrollView>
        </View>
      )}
      {save.sheet}
      {feedback.sheet}
    </View>
  );
}

function LineCard({
  line,
  index,
  from,
  to,
  onSave,
  onReport,
}: {
  line: Line;
  index: number;
  from: QuickLanguage;
  to: QuickLanguage;
  onSave: (item: NewItem) => void;
  onReport: (target: FeedbackTarget) => void;
}) {
  const { t } = useUiLanguage();
  const enter = useState(() => new Animated.Value(0))[0];
  const shimmer = useState(() => new Animated.Value(0))[0];
  const reveal = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => {
        if (reduce) {
          enter.setValue(1);
          return;
        }
        Animated.sequence([
          Animated.delay(Math.min(index, 10) * 70),
          Animated.spring(enter, { toValue: 1, speed: 14, bounciness: 9, useNativeDriver: native }),
        ]).start();
      })
      .catch(() => enter.setValue(1));
  }, [enter, index]);

  const pending = line.source === 'pending';
  useEffect(() => {
    if (!pending) {
      Animated.spring(reveal, { toValue: 1, speed: 16, bounciness: 8, useNativeDriver: native }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 650, useNativeDriver: native }),
        Animated.timing(shimmer, { toValue: 0, duration: 650, useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pending, reveal, shimmer]);

  const badge =
    line.source === 'verified'
      ? { label: t('Verified'), color: MINT, Icon: BadgeCheck }
      : line.source === 'offline'
        ? { label: t('Offline'), color: '#FFB547', Icon: WifiOff }
        : line.source === 'ai'
          ? { label: 'AI', color: CYAN, Icon: Sparkles }
          : null;

  return (
    <Animated.View
      style={[
        styles.lineCard,
        {
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) },
            { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
          ],
        },
      ]}
    >
      <Text style={styles.original} selectable>
        {line.original}
      </Text>
      {pending ? (
        <Animated.View style={[styles.skeleton, { opacity: shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }) }]} />
      ) : line.translation ? (
        <Animated.View style={{ opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
          <Text style={styles.translated} selectable>
            {line.translation}
          </Text>
          <View style={styles.lineFoot}>
            {badge && (
              <View style={[styles.badge, { borderColor: `${badge.color}66`, backgroundColor: `${badge.color}1A` }]}>
                <badge.Icon size={12} color={badge.color} />
                <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            )}
            <Pressable
              onPress={() => speakText(line.translation ?? '', to)}
              hitSlop={8}
              style={styles.speakBtn}
              accessibilityRole="button"
              accessibilityLabel={t('Listen')}
            >
              <Volume2 size={18} color={CYAN} />
              {to === 'zomi' && <Text style={styles.betaTiny}>Beta</Text>}
            </Pressable>
            {(line.source === 'verified' || line.source === 'ai' || line.source === 'offline') && (
              <Pressable
                onPress={() => {
                  if (line.source === 'verified' || line.source === 'ai' || line.source === 'offline')
                    onSave({ front: line.original, back: line.translation ?? '', from, to, source: line.source });
                }}
                hitSlop={8}
                style={styles.speakBtn}
                accessibilityRole="button"
                accessibilityLabel={t('Save to list')}
              >
                <Bookmark size={18} color="#FFFFFF" />
              </Pressable>
            )}
            {(line.source === 'ai' || line.source === 'offline') && (
              <ReportIconButton
                onPress={() => onReport({ sourceText: line.original, translatedText: line.translation ?? '', sourceLang: from, targetLang: to })}
              />
            )}
          </View>
        </Animated.View>
      ) : (
        <Text style={styles.failed}>{t('Could not translate this line.')}</Text>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B0F24' },
  aimWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center' },
  dirPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(11,15,36,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(0,240,255,0.4)',
  },
  dirText: { fontSize: 15, color: '#FFFFFF', fontWeight: '600' },
  hintBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 18,
    backgroundColor: 'rgba(11,15,36,0.72)',
  },
  hintText: { fontSize: 15, color: '#FFFFFF', fontWeight: '500' },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  sideBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  shutter: {
    width: 86,
    height: 86,
    borderRadius: 43,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  sheet: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,15,36,0.55)' },
  sheetHead: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  chipPrimary: { backgroundColor: CYAN, borderColor: CYAN },
  chipText: { fontSize: 15, color: '#FFFFFF', fontWeight: '600' },
  lines: { paddingHorizontal: 20, paddingTop: 16, gap: 12, maxWidth: 680, width: '100%', alignSelf: 'center' },
  lineCard: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(20,26,60,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  original: { fontSize: 13, color: 'rgba(255,255,255,0.6)', lineHeight: 18 },
  translated: { fontSize: 20, color: '#FFFFFF', fontWeight: '500', marginTop: 6, lineHeight: 27 },
  skeleton: { height: 20, borderRadius: 8, backgroundColor: 'rgba(0,240,255,0.5)', marginTop: 10, width: '72%' },
  lineFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '500' },
  speakBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, minWidth: 44, justifyContent: 'flex-end' },
  betaTiny: { fontSize: 12, color: YELLOW, fontWeight: '600' },
  failed: { fontSize: 15, color: '#FFB547', marginTop: 6 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    backgroundColor: 'rgba(255,181,71,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,181,71,0.4)',
  },
  noticeText: { flex: 1, fontSize: 15, color: '#FFFFFF', lineHeight: 21 },
  permWrap: { flex: 1, alignItems: 'center', paddingHorizontal: 28, gap: 14 },
  permTitle: { fontSize: 22, color: '#FFFFFF', fontWeight: '600', textAlign: 'center', marginTop: 8 },
  permBody: { fontSize: 15, color: 'rgba(255,255,255,0.75)', textAlign: 'center', lineHeight: 21, maxWidth: 360 },
  permHint: { fontSize: 13, color: 'rgba(255,255,255,0.55)', textAlign: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 26,
    borderRadius: 25,
    backgroundColor: CYAN,
    marginTop: 10,
  },
  primaryText: { fontSize: 16, fontWeight: '600', color: '#0B0F24' },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 22,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  ghostText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
});
