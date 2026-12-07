import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';

/** Recordings stop on their own just before the server's one-minute cap. */
export const MAX_RECORDING_MS = 55_000;

const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  // Mono at a speech bitrate keeps a minute well under the upload cap.
  numberOfChannels: 1,
  bitRate: 64000,
  sampleRate: 22050,
  isMeteringEnabled: true,
};

export type RecorderPermission = 'unknown' | 'granted' | 'denied';

/**
 * Microphone recording for voice translate and conversation: permission,
 * start, stop (returns the file), a 0–1 loudness level for the animations and
 * the elapsed time. Auto-stops at MAX_RECORDING_MS via `onAutoStop`.
 */
export function useVoiceRecorder(onAutoStop?: (uri: string | null) => void) {
  const recorder = useAudioRecorder(OPTIONS);
  const state = useAudioRecorderState(recorder, 90);
  const [permission, setPermission] = useState<RecorderPermission>('unknown');
  const [recording, setRecording] = useState(false);
  const autoStopRef = useRef(onAutoStop);
  autoStopRef.current = onAutoStop;
  const stoppingRef = useRef(false);

  const metering = typeof state.metering === 'number' ? state.metering : -160;
  // dBFS -50 (quiet) .. -5 (loud) mapped to 0..1.
  const level = recording ? Math.max(0, Math.min(1, (metering + 50) / 45)) : 0;
  const elapsedMs = recording ? state.durationMillis ?? 0 : 0;

  const ensurePermission = useCallback(async (): Promise<boolean> => {
    try {
      const res = await requestRecordingPermissionsAsync();
      setPermission(res.granted ? 'granted' : 'denied');
      return res.granted;
    } catch {
      setPermission('denied');
      return false;
    }
  }, []);

  const start = useCallback(async (): Promise<boolean> => {
    if (recording) return true;
    const ok = await ensurePermission();
    if (!ok) return false;
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      stoppingRef.current = false;
      setRecording(true);
      return true;
    } catch (err) {
      console.log('[voice] could not start recording', err);
      setRecording(false);
      return false;
    }
  }, [ensurePermission, recorder, recording]);

  const stop = useCallback(async (): Promise<string | null> => {
    if (stoppingRef.current) return null;
    stoppingRef.current = true;
    try {
      await recorder.stop();
    } catch (err) {
      console.log('[voice] stop failed', err);
    }
    setRecording(false);
    if (Platform.OS !== 'web') {
      // Let the speaker play translations at full volume again.
      setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    }
    return recorder.uri ?? null;
  }, [recorder]);

  useEffect(() => {
    if (!recording || elapsedMs < MAX_RECORDING_MS) return;
    stop().then((uri) => autoStopRef.current?.(uri)).catch(() => undefined);
  }, [recording, elapsedMs, stop]);

  return { permission, recording, level, elapsedMs, start, stop, ensurePermission };
}
