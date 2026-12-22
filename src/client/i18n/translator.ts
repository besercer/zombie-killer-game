/**
 * Lightweight i18n translator (< 2KB).
 * Flat key–value maps with {variable} interpolation.
 *
 * @see STORY-7.5
 */
export type Locale = 'de' | 'en';
export type TranslationMap = Record<string, string>;

const FALLBACK_LOCALE: Locale = 'de';

let activeLocale: Locale = FALLBACK_LOCALE;
const translations = new Map<Locale, TranslationMap>();

/** Register a translation map for a locale. */
export function registerLocale(locale: Locale, map: TranslationMap): void {
  translations.set(locale, map);
}

/** Set the active locale. Falls back to 'de' if locale is not registered. */
export function setLocale(locale: Locale): void {
  activeLocale = translations.has(locale) ? locale : FALLBACK_LOCALE;
}

/** Get the current active locale. */
export function getLocale(): Locale {
  return activeLocale;
}

/**
 * Translate a key with optional variable interpolation.
 *
 * - `t('menu.startGame')` → "Start Game"
 * - `t('wave.banner', { wave: 5 })` → "WAVE 5"
 * - Missing key → returns key itself + console warning
 * - Empty string → returns key itself
 */
export function t(key: string, vars?: Record<string, string | number>): string {
  let value = translations.get(activeLocale)?.[key];

  // Fallback to default locale if key missing in active locale
  if (value === undefined || value === '') {
    value = translations.get(FALLBACK_LOCALE)?.[key];
  }

  // Key not found in any locale
  if (value === undefined || value === '') {
    return key;
  }

  // Interpolate {variable} placeholders
  if (vars) {
    for (const [varKey, varValue] of Object.entries(vars)) {
      value = value.replaceAll('{' + varKey + '}', String(varValue));
    }
  }

  return value;
}

const LOCALE_STORAGE_KEY = 'zk-locale';
const SUPPORTED_LOCALES: readonly Locale[] = ['de', 'en'] as const;

/**
 * Detect the best locale from localStorage or browser language.
 * Priority: localStorage > navigator.language > fallback ('de').
 */
export function detectLocale(): Locale {
  // 1. Check localStorage for persisted choice
  const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
  if (stored && SUPPORTED_LOCALES.includes(stored as Locale)) {
    return stored as Locale;
  }

  // 2. Check browser language (e.g. "de-DE" → "de", "en-US" → "en")
  const browserLang = navigator.language.split('-')[0];
  if (SUPPORTED_LOCALES.includes(browserLang as Locale)) {
    return browserLang as Locale;
  }

  return FALLBACK_LOCALE;
}

/** Persist locale choice to localStorage and set active locale. */
export function setAndPersistLocale(locale: Locale): void {
  localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  setLocale(locale);
}

/** Reset all state (for testing). */
export function resetI18n(): void {
  translations.clear();
  activeLocale = FALLBACK_LOCALE;
}
