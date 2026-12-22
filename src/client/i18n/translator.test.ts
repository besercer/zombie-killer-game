// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  detectLocale,
  getLocale,
  registerLocale,
  resetI18n,
  setAndPersistLocale,
  setLocale,
  t,
} from './translator';

describe('i18n translator', () => {
  beforeEach(() => {
    resetI18n();
    registerLocale('de', {
      'menu.title': 'ZOMBIE-KILLER',
      'menu.startGame': 'Spiel starten',
      'wave.banner': 'WELLE {wave}',
      'hud.currency': '$ {amount}',
      'only.in.de': 'Nur auf Deutsch',
    });
    registerLocale('en', {
      'menu.title': 'ZOMBIE-KILLER',
      'menu.startGame': 'Start Game',
      'wave.banner': 'WAVE {wave}',
      'hud.currency': '$ {amount}',
    });
  });

  describe('t() basic translation', () => {
    it('returns translated string for active locale', () => {
      setLocale('de');
      expect(t('menu.startGame')).toBe('Spiel starten');
    });

    it('returns English translation when locale is en', () => {
      setLocale('en');
      expect(t('menu.startGame')).toBe('Start Game');
    });

    it('same string for both locales when translations match', () => {
      setLocale('de');
      expect(t('menu.title')).toBe('ZOMBIE-KILLER');
      setLocale('en');
      expect(t('menu.title')).toBe('ZOMBIE-KILLER');
    });
  });

  describe('variable interpolation', () => {
    it('replaces {variable} with value', () => {
      setLocale('en');
      expect(t('wave.banner', { wave: 5 })).toBe('WAVE 5');
    });

    it('replaces variables in German', () => {
      setLocale('de');
      expect(t('wave.banner', { wave: 3 })).toBe('WELLE 3');
    });

    it('handles multiple variables', () => {
      registerLocale('en', {
        'menu.title': 'ZOMBIE-KILLER',
        'menu.startGame': 'Start Game',
        'wave.banner': 'WAVE {wave}',
        'hud.currency': '$ {amount}',
        'test.multi': '{a} and {b}',
      });
      setLocale('en');
      expect(t('test.multi', { a: 'X', b: 'Y' })).toBe('X and Y');
    });

    it('handles numeric variables', () => {
      setLocale('en');
      expect(t('hud.currency', { amount: 500 })).toBe('$ 500');
    });
  });

  describe('missing key fallback', () => {
    it('returns key itself when not found', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      setLocale('en');
      expect(t('unknown.key')).toBe('unknown.key');
      warnSpy.mockRestore();
    });

    it('returns key string for missing key', () => {
      setLocale('en');
      expect(t('unknown.key')).toBe('unknown.key');
    });

    it('falls back to de when key missing in active locale', () => {
      setLocale('en');
      // 'only.in.de' exists in de but not en
      expect(t('only.in.de')).toBe('Nur auf Deutsch');
    });
  });

  describe('locale management', () => {
    it('defaults to de', () => {
      expect(getLocale()).toBe('de');
    });

    it('setLocale changes active locale', () => {
      setLocale('en');
      expect(getLocale()).toBe('en');
    });

    it('falls back to de for unregistered locale', () => {
      setLocale('fr' as 'de');
      expect(getLocale()).toBe('de');
    });
  });

  describe('empty translation string', () => {
    it('returns key when translation is empty string', () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      registerLocale('en', {
        'menu.title': 'ZOMBIE-KILLER',
        'menu.startGame': 'Start Game',
        'wave.banner': 'WAVE {wave}',
        'hud.currency': '$ {amount}',
        'empty.key': '',
      });
      registerLocale('de', {
        'menu.title': 'ZOMBIE-KILLER',
        'menu.startGame': 'Spiel starten',
        'wave.banner': 'WELLE {wave}',
        'hud.currency': '$ {amount}',
        'only.in.de': 'Nur auf Deutsch',
        'empty.key': '',
      });
      setLocale('en');
      expect(t('empty.key')).toBe('empty.key');
      warnSpy.mockRestore();
    });
  });

  describe('resetI18n', () => {
    it('clears all translations and resets locale', () => {
      setLocale('en');
      resetI18n();
      expect(getLocale()).toBe('de');

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(t('menu.title')).toBe('menu.title'); // No translations registered
      warnSpy.mockRestore();
    });
  });

  describe('detectLocale', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('returns stored locale from localStorage', () => {
      localStorage.setItem('zk-locale', 'de');
      expect(detectLocale()).toBe('de');
    });

    it('returns en from localStorage when stored', () => {
      localStorage.setItem('zk-locale', 'en');
      expect(detectLocale()).toBe('en');
    });

    it('ignores unsupported locale in localStorage', () => {
      localStorage.setItem('zk-locale', 'fr');
      // Falls back to browser language or default
      expect(['de', 'en']).toContain(detectLocale());
    });

    it('detects browser language when no localStorage', () => {
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
      expect(detectLocale()).toBe('de');
      vi.restoreAllMocks();
    });

    it('detects English browser language', () => {
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
      expect(detectLocale()).toBe('en');
      vi.restoreAllMocks();
    });

    it('falls back to de for unsupported browser language', () => {
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('fr-FR');
      expect(detectLocale()).toBe('de');
      vi.restoreAllMocks();
    });

    it('localStorage takes priority over browser language', () => {
      localStorage.setItem('zk-locale', 'en');
      vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
      expect(detectLocale()).toBe('en');
      vi.restoreAllMocks();
    });
  });

  describe('boss i18n keys', () => {
    it('has all boss keys in both locales', async () => {
      const de = (await import('./de.json')).default as Record<string, string>;
      const en = (await import('./en.json')).default as Record<string, string>;

      const bossKeys = [
        'boss.wave',
        'boss.brute.name',
        'boss.brute.awakens',
        'boss.necromancer.name',
        'boss.necromancer.awakens',
        'boss.defeated',
      ];

      for (const key of bossKeys) {
        expect(de[key], `de.json missing key: ${key}`).toBeDefined();
        expect(en[key], `en.json missing key: ${key}`).toBeDefined();
        expect(de[key], `de.json empty value for: ${key}`).not.toBe('');
        expect(en[key], `en.json empty value for: ${key}`).not.toBe('');
      }
    });

    it('boss.defeated supports {name} interpolation', () => {
      registerLocale('en', {
        'menu.title': 'ZOMBIE-KILLER',
        'menu.startGame': 'Start Game',
        'wave.banner': 'WAVE {wave}',
        'hud.currency': '$ {amount}',
        'boss.defeated': '{name} DEFEATED!',
      });
      setLocale('en');
      expect(t('boss.defeated', { name: 'THE BRUTE' })).toBe('THE BRUTE DEFEATED!');
    });
  });

  describe('setAndPersistLocale', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    it('sets locale and persists to localStorage', () => {
      setAndPersistLocale('en');
      expect(getLocale()).toBe('en');
      expect(localStorage.getItem('zk-locale')).toBe('en');
    });

    it('persists de locale', () => {
      setAndPersistLocale('de');
      expect(getLocale()).toBe('de');
      expect(localStorage.getItem('zk-locale')).toBe('de');
    });
  });
});
