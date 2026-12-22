import { registerLocale, setAndPersistLocale, setLocale, type Locale, type TranslationMap } from './translator';

/**
 * Lazy locale loading.
 *
 * Both locale files together are ~59 kB of source and used to ship eagerly on
 * every page — the second one purely so it would be there if the player ever
 * switched language. They are now separate chunks, fetched on demand (#599).
 *
 * This is only safe because `npm run lint:i18n` gates key parity between the
 * locales: with a single locale loaded, `t()` has no `de` map to fall back to,
 * so a key missing from `en` would surface as the raw key instead of German
 * text. The parity gate is what makes that impossible — do not remove it.
 */

/** Static specifiers so Rollup can emit one chunk per locale. */
const LOADERS: Record<Locale, () => Promise<{ default: TranslationMap }>> = {
  de: () => import('./de.json') as Promise<{ default: TranslationMap }>,
  en: () => import('./en.json') as Promise<{ default: TranslationMap }>,
};

const loaded = new Set<Locale>();

/** Fetch and register a locale once. Repeat calls are cheap. */
export async function ensureLocaleLoaded(locale: Locale): Promise<void> {
  if (loaded.has(locale)) return;
  const mod = await LOADERS[locale]();
  registerLocale(locale, mod.default);
  loaded.add(locale);
}

/** Load a locale if needed, then make it active (no persistence). */
export async function activateLocale(locale: Locale): Promise<void> {
  await ensureLocaleLoaded(locale);
  setLocale(locale);
}

/** Load a locale if needed, then make it active and remember the choice. */
export async function switchLocale(locale: Locale): Promise<void> {
  await ensureLocaleLoaded(locale);
  setAndPersistLocale(locale);
}

/** Drop the load cache (tests only — the translator keeps its own state). */
export function resetLocaleCache(): void {
  loaded.clear();
}
