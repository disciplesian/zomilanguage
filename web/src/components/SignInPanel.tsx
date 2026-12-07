import { UserRound, LogIn, AlertCircle, Loader2 } from 'lucide-react';

import { GlassCard } from '@/components/SiteLayout';
import { useAuth } from '@/lib/auth';

/** Optional sign-in card: unlimited translation and synced history. */
export function SignInPanel({
  title = 'Sign in',
  message = 'Sign in for unlimited translation and history that syncs between your devices.',
}: {
  title?: string;
  message?: string;
}) {
  const { signIn, isSigningIn, error, clearError, providers } = useAuth();
  const noneEnabled = providers !== null && !providers.google && !providers.apple && !providers.facebook;

  return (
    <GlassCard className="mx-auto max-w-md text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-z-primary/30 bg-z-primary/10">
        <UserRound className="h-6 w-6 text-z-primary" />
      </span>
      <h2 className="mt-5 text-xl font-semibold">{title}</h2>
      <p className="mt-2.5 text-[15px] leading-relaxed text-z-ink/80">{message}</p>

      {error && (
        <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-z-danger/30 bg-z-danger/10 p-3 text-left">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-z-danger" />
          <div className="flex-1">
            <p className="text-[15px] text-z-danger">{error}</p>
            <button
              type="button"
              onClick={clearError}
              className="mt-1 text-xs font-medium text-z-ink/60 underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {providers === null && (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-z-ink/60" aria-label="Loading sign-in options" />
          </div>
        )}
        {noneEnabled && (
          <p className="rounded-xl border border-z-border bg-z-ink/[0.03] p-4 text-[15px] text-z-ink/70">
            Sign-in is being set up and will be available soon. You can keep translating as a guest.
          </p>
        )}
        {providers?.google && (
        <button
          type="button"
          disabled={isSigningIn}
          onClick={() => void signIn('google')}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-5 py-3.5 text-[15px] font-semibold text-[#1f1f1f] transition-transform hover:scale-[1.02] disabled:opacity-60"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.46 14.97.5 12 .5A11 11 0 0 0 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
            />
          </svg>
          Continue with Google
        </button>
        )}

        {providers?.apple && (
        <button
          type="button"
          disabled={isSigningIn}
          onClick={() => void signIn('apple')}
          className="flex w-full items-center justify-center gap-3 rounded-xl bg-black px-5 py-3.5 text-[15px] font-semibold text-z-ink ring-1 ring-z-border transition-transform hover:scale-[1.02] disabled:opacity-60"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M17.05 12.54c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.87-.76-1.48.02-2.84.86-3.6 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.87.69 1.19-.02 1.94-1.08 2.66-2.14.84-1.23 1.19-2.42 1.21-2.48-.03-.01-2.32-.89-2.34-3.52M14.9 5.2c.6-.74 1.01-1.75.9-2.77-.87.04-1.93.58-2.56 1.31-.56.65-1.06 1.7-.93 2.7.98.08 1.98-.5 2.59-1.24" />
          </svg>
          Continue with Apple
        </button>
        )}

        {providers?.facebook && (
          <button
            type="button"
            disabled={isSigningIn}
            onClick={() => void signIn('facebook')}
            className="flex w-full items-center justify-center gap-3 rounded-xl bg-[#1877F2] px-5 py-3.5 text-[15px] font-semibold text-white transition-transform hover:scale-[1.02] disabled:opacity-60"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07" />
            </svg>
            Continue with Facebook
          </button>
        )}
      </div>

      {isSigningIn && (
        <p className="mt-4 flex items-center justify-center gap-2 text-[15px] text-z-ink/60">
          <LogIn className="h-4 w-4 animate-pulse" />
          Opening sign-in…
        </p>
      )}

      <p className="mt-5 text-xs leading-relaxed text-z-ink/60">
        By signing in you agree to our Terms of Service and Privacy Policy.
      </p>
    </GlassCard>
  );
}
