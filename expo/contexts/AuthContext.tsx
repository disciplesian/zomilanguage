import createContextHook from '@nkzw/create-context-hook';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { forgetPushDevice } from '@/lib/portal';
import { clearSavedDeviceToken, savedDeviceToken } from '@/lib/push';
import {
  getStoredAccessToken,
  getStoredRefreshToken,
  setStoredTokens,
  clearStoredTokens,
  clearLegacyTokens,
  saveVerifier,
  takeVerifier,
} from '@/lib/authStorage';

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://qozfmfrbjlvmurghgbkb.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'sb_publishable_YDMklEgkWSd32wdhiaa1wQ_3ZACnjar';

export type AuthProviderName = 'google' | 'apple' | 'facebook';
/** Flip to true once the Apple web sign-in key is added in Supabase. Until then
 * Apple is switched on for the iPhone app's native sheet only. */
const APPLE_WEB_READY = false;
const ALL_PROVIDERS: AuthProviderName[] = APPLE_WEB_READY
  ? ['apple', 'google', 'facebook']
  : ['google', 'facebook'];

/**
 * Sign-in works on the web version (full-page redirect back to the site).
 * In the phone preview there is no approved return address, so sign-in is
 * offered on the website and in the Zomi Translator app instead.
 */
export const CAN_SIGN_IN_HERE = Platform.OS === 'web';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  picture?: string;
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function b64UrlDecode(segment: string): string {
  const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  let binary = '';
  if (typeof atob === 'function') {
    try {
      binary = atob(padded);
    } catch {
      binary = '';
    }
  }
  if (!binary) {
    let bits = 0;
    let value = 0;
    for (const c of padded.replace(/=+$/, '')) {
      const idx = B64_CHARS.indexOf(c);
      if (idx < 0) continue;
      value = (value << 6) | idx;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        binary += String.fromCharCode((value >> bits) & 0xff);
      }
    }
  }
  // Decode UTF-8 so names with accents show correctly.
  try {
    return decodeURIComponent(
      binary
        .split('')
        .map((ch) => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0'))
        .join('')
    );
  } catch {
    return binary;
  }
}

function bytesToB64Url(bytes: Uint8Array): string {
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const b of bytes) out += chars.charAt(b % chars.length);
  return out;
}

async function codeChallengeFor(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return bytesToB64Url(new Uint8Array(hash));
}

/** Decode the JWT payload to extract user info and check expiration. */
function userFromToken(token: string, leewaySeconds = 0): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(b64UrlDecode(parts[1])) as {
      sub?: string;
      email?: string;
      exp?: number;
      user_metadata?: Record<string, unknown>;
    };
    if (!payload.sub) return null;
    if (payload.exp && (payload.exp - leewaySeconds) * 1000 < Date.now()) return null;
    const meta = payload.user_metadata ?? {};
    const str = (key: string) => {
      const v = meta[key];
      return typeof v === 'string' && v.trim() ? v : undefined;
    };
    return {
      id: payload.sub,
      email: payload.email || str('email') || '',
      name: str('full_name') ?? str('name'),
      picture: str('avatar_url') ?? str('picture'),
    };
  } catch {
    return null;
  }
}

function friendlyError(code: string | null, description: string | null): string {
  const text = `${description ?? ''} ${code ?? ''}`.toLowerCase();
  if (code === 'access_denied' || text.includes('cancel') || text.includes('denied')) {
    return 'Sign-in was cancelled.';
  }
  if (text.includes('email')) {
    return "Your account didn't share an email address. Please allow email access and try again.";
  }
  if (text.includes('not enabled') || text.includes('unsupported provider')) {
    return "This sign-in option isn't available yet.";
  }
  return "Sign-in didn't finish. Please try again.";
}

async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

export const [AuthProvider, useAuth] = createContextHook(() => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AuthProviderName[]>([]);
  const [providersLoaded, setProvidersLoaded] = useState<boolean>(false);

  const saveSession = useCallback(async (accessToken: string, refreshToken: string) => {
    await setStoredTokens(accessToken, refreshToken);
    setUser(userFromToken(accessToken));
  }, []);

  const refreshSession = useCallback(async () => {
    const stored = await getStoredRefreshToken();
    if (!stored) {
      setUser(null);
      return;
    }
    try {
      const response = await authFetch('/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: stored }),
      });
      if (response.status >= 400 && response.status < 500) {
        await clearStoredTokens();
        setUser(null);
        return;
      }
      if (!response.ok) return;
      const body = (await response.json()) as { access_token: string; refresh_token?: string };
      await saveSession(body.access_token, body.refresh_token || stored);
    } catch {
      // Offline: keep the session and try again later.
    }
  }, [saveSession]);

  /** Finishes a sign-in redirect on web (`?code=` or `?error=` in the address). */
  const finishRedirect = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    const code = url.searchParams.get('code');
    const errCode = url.searchParams.get('error') ?? hash.get('error');
    const errDesc = url.searchParams.get('error_description') ?? hash.get('error_description');
    if (!code && !errCode && !errDesc) return false;

    const clean = () => {
      ['code', 'error', 'error_code', 'error_description', 'state'].forEach((k) =>
        url.searchParams.delete(k)
      );
      window.history.replaceState(null, '', url.pathname + url.search);
    };

    if (errCode || errDesc) {
      takeVerifier();
      clean();
      setError(friendlyError(errCode, errDesc));
      return true;
    }
    const verifier = takeVerifier();
    clean();
    if (!verifier || !code) {
      setError('Sign-in expired. Please try again.');
      return true;
    }
    setIsSigningIn(true);
    try {
      const response = await authFetch('/token?grant_type=pkce', {
        method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      });
      if (!response.ok) {
        setError("Sign-in didn't finish. Please try again.");
        return true;
      }
      const body = (await response.json()) as { access_token: string; refresh_token?: string };
      await saveSession(body.access_token, body.refresh_token ?? '');
    } catch {
      setError('No connection. Check your internet and try again.');
    } finally {
      setIsSigningIn(false);
    }
    return true;
  }, [saveSession]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await clearLegacyTokens();
        const handled = await finishRedirect();
        if (!handled) {
          const accessToken = await getStoredAccessToken();
          if (accessToken) {
            const decoded = userFromToken(accessToken);
            if (decoded) setUser(decoded);
            else await refreshSession();
          } else if (await getStoredRefreshToken()) {
            await refreshSession();
          }
        }
      } catch (err) {
        console.log('Auth check failed:', err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    void (async () => {
      try {
        const response = await authFetch('/settings', { method: 'GET' });
        if (response.ok) {
          const body = (await response.json()) as { external?: Record<string, boolean> };
          if (!cancelled) setProviders(ALL_PROVIDERS.filter((p) => body.external?.[p] === true));
        }
      } catch {
        // Leave the list empty; the card shows the "being set up" note.
      } finally {
        if (!cancelled) setProvidersLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [finishRedirect, refreshSession]);

  const signIn = useCallback(async (provider: AuthProviderName) => {
    if (!CAN_SIGN_IN_HERE || typeof window === 'undefined') {
      setError('Sign in on zomitranslator.com or in the Zomi Translator app.');
      return;
    }
    setIsSigningIn(true);
    setError(null);
    try {
      const verifier = randomString(64);
      saveVerifier(verifier);
      const challenge = await codeChallengeFor(verifier);
      const back = new URL(window.location.href);
      back.search = '';
      back.hash = '';
      const params = new URLSearchParams({
        provider,
        redirect_to: back.toString(),
        code_challenge: challenge,
        code_challenge_method: 's256',
      });
      if (provider === 'facebook') params.set('scopes', 'email public_profile');
      window.location.assign(`${SUPABASE_URL}/auth/v1/authorize?${params.toString()}`);
    } catch (err) {
      console.log('Sign in failed:', err);
      setError("Couldn't open the sign-in page. Please try again.");
      setIsSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    const token = await getStoredAccessToken();
    // Stop staff alerts reaching this phone once nobody is signed in.
    const deviceToken = await savedDeviceToken();
    if (deviceToken) {
      void forgetPushDevice(deviceToken).catch(() => undefined);
      void clearSavedDeviceToken();
    }
    await clearStoredTokens();
    setUser(null);
    if (token) {
      void authFetch('/logout?scope=local', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  /** Current access token for authenticated API calls (cloud sync). */
  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const token = await getStoredAccessToken();
    if (token && userFromToken(token, 60)) return token;
    await refreshSession();
    const next = await getStoredAccessToken();
    return next && userFromToken(next) ? next : null;
  }, [refreshSession]);

  return {
    user,
    isLoading,
    isSigningIn,
    error,
    providers,
    providersLoaded,
    canSignInHere: CAN_SIGN_IN_HERE,
    signIn,
    signOut,
    clearError,
    getAccessToken,
  };
});
