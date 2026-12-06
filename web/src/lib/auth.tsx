import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import {
  clearLegacyTokens,
  clearStoredTokens,
  clearStoredVerifier,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredVerifier,
  setStoredTokens,
  setStoredVerifier,
} from './authStorage';

export type AuthProviderName = 'google' | 'apple' | 'facebook';

/** Flip to true once the Apple web sign-in key is added in Supabase. */
const APPLE_WEB_READY = false;

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
  picture?: string;
}

export type EnabledProviders = Record<AuthProviderName, boolean>;

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isSigningIn: boolean;
  error: string | null;
  /** Which sign-in buttons to show; null while loading. */
  providers: EnabledProviders | null;
  signIn: (provider: AuthProviderName) => Promise<void>;
  signOut: () => void;
  clearError: () => void;
  getAccessToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function bytesToB64Url(bytes: Uint8Array): string {
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomVerifier(): string {
  const values = new Uint8Array(48);
  crypto.getRandomValues(values);
  return bytesToB64Url(values);
}

async function codeChallengeFor(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return bytesToB64Url(new Uint8Array(hash));
}

interface TokenClaims {
  sub?: string;
  email?: string;
  exp?: number;
  user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string };
}

function claimsFromToken(token: string): TokenClaims | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as TokenClaims;
  } catch {
    return null;
  }
}

/** User from a still-valid access token (with a 60 s safety margin). */
function userFromToken(token: string): AuthUser | null {
  const claims = claimsFromToken(token);
  if (!claims?.sub) return null;
  if (!claims.exp || claims.exp * 1000 < Date.now() + 60_000) return null;
  const meta = claims.user_metadata ?? {};
  return {
    id: claims.sub,
    email: claims.email ?? '',
    name: meta.full_name ?? meta.name,
    picture: meta.avatar_url ?? meta.picture,
  };
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
  msg?: string;
}

async function tokenRequest(grantType: 'pkce' | 'refresh_token', body: object): Promise<TokenResponse & { ok: boolean }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grantType}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  return { ...data, ok: res.ok };
}

function friendlyError(raw: string | null | undefined): string {
  const text = (raw ?? '').toLowerCase();
  if (text.includes('cancel') || text.includes('access_denied') || text.includes('denied')) {
    return 'Sign-in was cancelled.';
  }
  if (text.includes('not enabled') || text.includes('unsupported provider')) {
    return 'This sign-in option is not available yet. Please try another one.';
  }
  return 'Sign-in could not be completed. Please try again.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<EnabledProviders | null>(null);
  const refreshInFlight = useRef<Promise<void> | null>(null);

  const refreshSession = useCallback((): Promise<void> => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const run = (async () => {
      const storedRefreshToken = getStoredRefreshToken();
      if (!storedRefreshToken) {
        setUser(null);
        return;
      }
      try {
        const data = await tokenRequest('refresh_token', { refresh_token: storedRefreshToken });
        if (!data.ok || !data.access_token) {
          // Only a definite refusal signs the person out; a network blip keeps the session.
          clearStoredTokens();
          setUser(null);
          return;
        }
        setStoredTokens(data.access_token, data.refresh_token ?? storedRefreshToken);
        setUser(userFromToken(data.access_token));
      } catch {
        // Offline: keep tokens so the next attempt can refresh.
      }
    })();
    refreshInFlight.current = run.finally(() => {
      refreshInFlight.current = null;
    });
    return refreshInFlight.current;
  }, []);

  useEffect(() => {
    const bootstrap = async (): Promise<void> => {
      clearLegacyTokens();
      try {
        const url = new URL(window.location.href);
        const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
        const code = url.searchParams.get('code');
        const providerError =
          url.searchParams.get('error_description') ??
          url.searchParams.get('error') ??
          hash.get('error_description') ??
          hash.get('error');
        const verifier = getStoredVerifier();

        if (verifier && (code || providerError)) {
          clearStoredVerifier();
          ['code', 'error', 'error_code', 'error_description', 'state'].forEach((k) =>
            url.searchParams.delete(k)
          );
          if (providerError) url.hash = '';
          window.history.replaceState(window.history.state, '', url.toString());

          if (providerError) {
            setError(friendlyError(providerError));
          } else if (code) {
            const data = await tokenRequest('pkce', { auth_code: code, code_verifier: verifier });
            if (data.ok && data.access_token) {
              setStoredTokens(data.access_token, data.refresh_token ?? '');
              setUser(userFromToken(data.access_token));
              return;
            }
            setError(friendlyError(data.error_description ?? data.msg ?? data.error));
          }
        }

        const accessToken = getStoredAccessToken();
        const decoded = accessToken ? userFromToken(accessToken) : null;
        if (decoded) {
          setUser(decoded);
        } else if (getStoredRefreshToken()) {
          await refreshSession();
        }
      } catch {
        setError('Sign-in could not be completed. Please check your connection and try again.');
      } finally {
        setIsLoading(false);
      }
    };
    void bootstrap();
  }, [refreshSession]);

  // Which providers have keys: buttons for the others stay hidden.
  useEffect(() => {
    let cancelled = false;
    fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { external?: Partial<Record<AuthProviderName, boolean>> } | null) => {
        if (cancelled) return;
        const ext = data?.external ?? {};
        setProviders({
          google: ext.google === true,
          // Apple on the web needs the web sign-in key (Services ID); until it is
          // added, Apple is switched on for the iPhone's native sheet only.
          apple: APPLE_WEB_READY && ext.apple === true,
          facebook: ext.facebook === true,
        });
      })
      .catch(() => {
        if (!cancelled) setProviders({ google: false, apple: false, facebook: false });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (provider: AuthProviderName): Promise<void> => {
    setIsSigningIn(true);
    setError(null);
    try {
      const verifier = randomVerifier();
      setStoredVerifier(verifier);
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
      // Full-page redirect: works with pop-up blockers and on phones.
      window.location.assign(`${SUPABASE_URL}/auth/v1/authorize?${params.toString()}`);
    } catch {
      clearStoredVerifier();
      setIsSigningIn(false);
      setError('Sign-in could not start. Please try again.');
    }
  }, []);

  const signOut = useCallback((): void => {
    const token = getStoredAccessToken();
    clearStoredTokens();
    setUser(null);
    if (token) {
      void fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
  }, []);

  const clearError = useCallback((): void => setError(null), []);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    const token = getStoredAccessToken();
    if (token && userFromToken(token)) return token;
    if (!getStoredRefreshToken()) return null;
    await refreshSession();
    const next = getStoredAccessToken();
    return next && userFromToken(next) ? next : null;
  }, [refreshSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isSigningIn,
      error,
      providers,
      signIn,
      signOut,
      clearError,
      getAccessToken,
    }),
    [user, isLoading, isSigningIn, error, providers, signIn, signOut, clearError, getAccessToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
