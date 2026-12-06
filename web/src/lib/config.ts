/**
 * Public runtime configuration for the Zomi Translator web app.
 *
 * These values are all client-side public identifiers (the same ones shipped
 * inside the mobile bundles). Vite env vars take precedence so the deployment
 * can override them without a code change.
 */

function pick(value: string | undefined, fallback: string): string {
  return value && value.length > 0 ? value.replace(/\/$/, '') : fallback;
}

/** Sign-in server (Supabase Auth) and its public key. */
export const SUPABASE_URL: string = pick(
  import.meta.env.VITE_SUPABASE_URL as string | undefined,
  'https://qozfmfrbjlvmurghgbkb.supabase.co'
);

export const SUPABASE_ANON_KEY: string = pick(
  import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  'sb_publishable_YDMklEgkWSd32wdhiaa1wQ_3ZACnjar'
);

export const PROJECT_ID: string = pick(import.meta.env.VITE_PROJECT_ID as string | undefined, 'c71czcicbp014dj0l1fu3');

/** Official backend (used when the same build runs on another host). */
const DIRECT_BACKEND = 'https://zomilanguage-backend.rork.app';

/**
 * True when this exact build runs off Rork hosting (e.g. the zomitranslator.com
 * cPanel mirror). There is no /~api proxy there, so the backend is called
 * directly (its CORS list allows those domains).
 */
const SELF_HOSTED: boolean = (() => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host === 'zomitranslator.com' || host.endsWith('.zomitranslator.com');
})();

export const API_BASE_URL: string = pick(
  import.meta.env.VITE_RORK_API_BASE_URL as string | undefined,
  SELF_HOSTED ? DIRECT_BACKEND : '/~api'
);

export const SUPPORT_EMAIL = 'support@zomitranslator.com';

export const APP_NAME = 'Zomi Translator';
