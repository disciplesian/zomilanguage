import { useSyncExternalStore } from 'react';

/** Themes, the same set as the iPhone and Android apps. Colours are in src/theme.css. */
export type ThemeId = 'ivory' | 'midnight' | 'indigo' | 'highland' | 'christmas' | 'christmas-night' | 'system';
export type Decorations = 'full' | 'lights' | 'off';

export const THEMES: { id: ThemeId; label: string; subtitle: string; swatches: string[] }[] = [
  { id: 'ivory', label: 'Ivory and hibiscus', subtitle: 'Light, warm ivory with ink and red', swatches: ['#F6F1E8', '#1D2848', '#C7303E', '#D99A2B'] },
  { id: 'midnight', label: 'Midnight hornbill', subtitle: 'Dark night with gold and red', swatches: ['#12151F', '#1C2030', '#E0A73A', '#E2525E'] },
  { id: 'indigo', label: 'Royal indigo', subtitle: 'Rich indigo with gold', swatches: ['#1B1F4A', '#2C3268', '#E8B04A', '#EF5B66'] },
  { id: 'highland', label: 'Highland green', subtitle: 'Forest green with cream', swatches: ['#15281F', '#243E31', '#F1EAD8', '#D9534F'] },
  { id: 'christmas', label: 'Christmas snowy day', subtitle: 'Bright snow white with berry red and pine', swatches: ['#F7F4EE', '#FFFFFF', '#C8323F', '#1F6B47'] },
  { id: 'christmas-night', label: 'Christmas night', subtitle: 'Pine green night with berry red and gold', swatches: ['#0F241A', '#193B2A', '#E04A55', '#E6B34A'] },
  { id: 'system', label: 'Match system', subtitle: 'Ivory by day, Midnight by night', swatches: ['#F6F1E8', '#12151F', '#C7303E', '#E0A73A'] },
];

export const DECORATION_OPTIONS: { id: Decorations; label: string }[] = [
  { id: 'full', label: 'Lights, tree and snow' },
  { id: 'lights', label: 'Lights only' },
  { id: 'off', label: 'Off' },
];

const THEME_KEY = 'zomi.theme';
const DECOR_KEY = 'zomi.decorations';
const GREETING_KEY = 'zomi.greeting';
const SPLASH_KEY = 'zomi.splash';
const LIGHTS_OFF_KEY = 'zomi.lights-off';
const THEME_IDS = THEMES.map((t) => t.id);
const CHRISTMAS_IDS: ThemeId[] = ['christmas', 'christmas-night'];

export function isChristmasTheme(id: ThemeId): boolean {
  return CHRISTMAS_IDS.includes(id);
}

/** December 1 to January 6. */
export function isChristmasSeason(now: Date = new Date()): boolean {
  const m = now.getMonth();
  return m === 11 || (m === 0 && now.getDate() <= 6);
}

export interface Appearance {
  theme: ThemeId;
  /** True when nobody picked a theme in season: follows light or dark mode. */
  seasonal: boolean;
  decorations: Decorations;
  inSeason: boolean;
  /** Shows the Christmas greeting card on Translate during the season. */
  greeting: boolean;
  /** Shows the festive opening screen during the season. */
  splash: boolean;
  /** The tree was tapped to turn the room lights off. */
  lightsOff: boolean;
  /** Moonlit Christmas night: lights off while the tree is shown to switch them back. */
  moonlit: boolean;
}

const SERVER: Appearance = { theme: 'ivory', seasonal: false, decorations: 'off', inSeason: false, greeting: false, splash: false, lightsOff: false, moonlit: false };
let cached: Appearance | null = null;
const listeners = new Set<() => void>();

function read(): Appearance {
  const inSeason = isChristmasSeason();
  let storedTheme: string | null = null;
  let storedDecor: string | null = null;
  let storedGreeting: string | null = null;
  let storedSplash: string | null = null;
  let storedLightsOff: string | null = null;
  try {
    storedTheme = localStorage.getItem(THEME_KEY);
    storedDecor = localStorage.getItem(DECOR_KEY);
    storedGreeting = localStorage.getItem(GREETING_KEY);
    storedSplash = localStorage.getItem(SPLASH_KEY);
    storedLightsOff = localStorage.getItem(LIGHTS_OFF_KEY);
  } catch {
    // Private mode: use the defaults.
  }
  const valid = (THEME_IDS as string[]).includes(storedTheme ?? '') ? (storedTheme as ThemeId) : null;
  const seasonal = !valid && inSeason;
  // A Christmas pick goes back to Ivory once the season is over.
  const theme: ThemeId = valid ? (isChristmasTheme(valid) && !inSeason ? 'ivory' : valid) : inSeason ? 'christmas' : 'ivory';
  const decorations: Decorations = !inSeason
    ? 'off'
    : storedDecor === 'lights' || storedDecor === 'off' || storedDecor === 'full'
      ? storedDecor
      : 'full';
  return {
    theme,
    seasonal,
    decorations,
    inSeason,
    greeting: storedGreeting !== '0',
    splash: storedSplash !== '0',
    lightsOff: storedLightsOff === '1',
    moonlit: storedLightsOff === '1' && decorations === 'full',
  };
}

function snapshot(): Appearance {
  if (!cached) cached = read();
  return cached;
}

function emit(): void {
  cached = read();
  const root = document.documentElement;
  root.dataset.theme = cached.moonlit ? 'christmas-night' : cached.seasonal ? 'christmas-auto' : cached.theme;
  if (cached.moonlit) root.dataset.moonlit = '';
  else delete root.dataset.moonlit;
  listeners.forEach((l) => l());
}

export function setTheme(theme: ThemeId): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
  emit();
}

export function setDecorations(decorations: Decorations): void {
  try {
    localStorage.setItem(DECOR_KEY, decorations);
  } catch {
    // ignore
  }
  emit();
}

/** Turns the greeting card on Translate on or off. */
export function setGreetingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(GREETING_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
  emit();
}

/** Turns the festive opening screen on or off. */
export function setSplashEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SPLASH_KEY, enabled ? '1' : '0');
  } catch {
    // ignore
  }
  emit();
}

/** Tapping the Christmas tree turns the room lights off, and on again. */
export function setLightsOff(off: boolean): void {
  try {
    localStorage.setItem(LIGHTS_OFF_KEY, off ? '1' : '0');
  } catch {
    // ignore
  }
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_KEY || e.key === DECOR_KEY || e.key === GREETING_KEY || e.key === SPLASH_KEY || e.key === LIGHTS_OFF_KEY) emit();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, snapshot, () => SERVER);
}

/**
 * Runs in <head> before the page paints so the chosen theme shows with no flash.
 * Mirrors read() above; keep the two in step.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=new Date(),m=d.getMonth(),s=m===11||(m===0&&d.getDate()<=6);var t=localStorage.getItem('${THEME_KEY}');var ok=${JSON.stringify(THEME_IDS)};var v=ok.indexOf(t)>=0;if(v&&!s&&(t==='christmas'||t==='christmas-night'))t='ivory';var r=document.documentElement;var dc=localStorage.getItem('${DECOR_KEY}');var mo=s&&localStorage.getItem('${LIGHTS_OFF_KEY}')==='1'&&(dc===null||dc==='full');r.dataset.theme=mo?'christmas-night':(v?t:(s?'christmas-auto':'ivory'));if(mo)r.dataset.moonlit='';}catch(e){}})();`;
