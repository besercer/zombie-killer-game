/**
 * Validates i18n key parity between all locale files.
 * Exits with code 1 if any keys are missing in any locale.
 *
 * Usage: npx tsx scripts/check-i18n.ts
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const I18N_DIR = resolve(import.meta.dirname ?? __dirname, '..', 'src', 'client', 'i18n');

const locales = ['de', 'en'] as const;

const keysByLocale = new Map<string, Set<string>>();
for (const locale of locales) {
  const filePath = resolve(I18N_DIR, `${locale}.json`);
  const data = JSON.parse(readFileSync(filePath, 'utf-8')) as Record<string, string>;
  keysByLocale.set(locale, new Set(Object.keys(data)));
}

// Collect all keys across all locales
const allKeys = new Set<string>();
for (const keys of keysByLocale.values()) {
  for (const k of keys) {
    allKeys.add(k);
  }
}

// Load full data for value checks
const dataByLocale = new Map<string, Record<string, string>>();
for (const locale of locales) {
  const filePath = resolve(I18N_DIR, `${locale}.json`);
  dataByLocale.set(locale, JSON.parse(readFileSync(filePath, 'utf-8')) as Record<string, string>);
}

let errorCount = 0;

// 1. Key parity check
for (const locale of locales) {
  const localeKeys = keysByLocale.get(locale)!;
  const missing = [...allKeys].filter((k) => !localeKeys.has(k)).sort();
  if (missing.length > 0) {
    errorCount += missing.length;
    console.error(`\n[${locale}.json] Missing ${missing.length} key(s):`);
    for (const k of missing) {
      console.error(`  - ${k}`);
    }
  }
}

// 2. Empty value check
for (const locale of locales) {
  const data = dataByLocale.get(locale)!;
  for (const [key, value] of Object.entries(data)) {
    if (value === '') {
      errorCount++;
      console.error(`[${locale}.json] Empty value: ${key}`);
    }
  }
}

// 3. Interpolation variable parity check
const VAR_RE = /\{(\w+)\}/g;
const deData = dataByLocale.get('de')!;
const enData = dataByLocale.get('en')!;
for (const key of allKeys) {
  if (!(key in deData) || !(key in enData)) continue;
  const deVars = [...(deData[key].match(VAR_RE) ?? [])].sort();
  const enVars = [...(enData[key].match(VAR_RE) ?? [])].sort();
  if (deVars.join(',') !== enVars.join(',')) {
    errorCount++;
    console.error(`Interpolation mismatch "${key}": DE=[${deVars.join(',')}] EN=[${enVars.join(',')}]`);
  }
}

if (errorCount > 0) {
  console.error(`\ni18n parity check FAILED with ${errorCount} error(s).`);
  process.exit(1);
} else {
  console.log(`i18n parity OK — ${allKeys.size} keys, ${locales.length} locales, 0 empty values, 0 interpolation mismatches.`);
}
