import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Staff alerts through Rork Push (Apple only for now).
 * The device is registered with Rork Push under the public app key, and the
 * backend sends to this exact device token, only while its owner is staff.
 */

const APP_PATH = 'expo';
const TOKEN_KEY = '@zomi_push_device_token';

export function pushSupported(): boolean {
  return Platform.OS === 'ios' && process.env.EXPO_PUBLIC_RORK_PUSH_ENABLED === 'true';
}

/** The token saved after the last successful registration, if any. */
export async function savedDeviceToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function clearSavedDeviceToken(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});
}

/**
 * Asks for permission (once), registers the device with Rork Push and returns
 * its token. Returns null on Android, the web, Expo Go or when refused.
 */
export async function registerForPushNotifications(): Promise<string | null> {
  if (!pushSupported()) return null;
  const authUrl = process.env.EXPO_PUBLIC_RORK_AUTH_URL;
  const appKey = process.env.EXPO_PUBLIC_RORK_APP_KEY;
  const bundleId = Constants.expoConfig?.ios?.bundleIdentifier ?? '';
  if (!authUrl || !appKey || !bundleId) return null;

  const { status: existing } = await Notifications.getPermissionsAsync();
  let status = existing;
  if (status !== 'granted') {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return null;

  const tokenData = await Notifications.getDevicePushTokenAsync();
  if (tokenData.type !== 'ios' || typeof tokenData.data !== 'string') return null;
  const deviceToken = tokenData.data;

  const res = await fetch(`${authUrl}/push/register`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${appKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      app_path: APP_PATH,
      ios_bundle_id: bundleId,
      device_token: deviceToken,
      platform: 'ios',
      env: __DEV__ ? 'sandbox' : 'production',
    }),
  });
  if (!res.ok) {
    if (__DEV__) console.log('push_register_failed status=' + res.status);
    return null;
  }
  await AsyncStorage.setItem(TOKEN_KEY, deviceToken).catch(() => {});
  return deviceToken;
}

function openFromNotification(response: Notifications.NotificationResponse | null) {
  const data = response?.notification.request.content.data as Record<string, unknown> | undefined;
  if (data?.screen === 'admin') {
    if (__DEV__) console.log('push_opened screen=admin tab=' + String(data.tab ?? ''));
    router.push('/admin');
  }
}

/** Opens the admin console when a staff alert is tapped, also from a cold start. */
export function useNotificationRouting(): void {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    configureNotificationHandler();
    let cancelled = false;
    Notifications.getLastNotificationResponseAsync()
      .then((r) => {
        if (!cancelled) openFromNotification(r);
      })
      .catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);
}

/** Show alerts while the app is open too. Call once at startup. */
export function configureNotificationHandler(): void {
  if (Platform.OS === 'web') return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}
