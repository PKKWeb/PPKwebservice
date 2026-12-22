import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_LOCALE,
  normalizeLocale,
  SUPPORTED_LOCALES,
  TRANSLATIONS,
  translateKey,
  type TranslationKey,
} from './i18n.ts';

test('normalizeLocale strictly maps supported locales and falls back to uk', () => {
  assert.equal(normalizeLocale('uk'), 'uk');
  assert.equal(normalizeLocale('uk-UA'), 'uk');
  assert.equal(normalizeLocale('ua'), 'uk');
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('en-US'), 'en');
  assert.equal(normalizeLocale('de'), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(''), DEFAULT_LOCALE);
  assert.equal(normalizeLocale(null), DEFAULT_LOCALE);
});

test('all translation keys have non-empty uk and en strings with parity', () => {
  const keys = Object.keys(TRANSLATIONS) as TranslationKey[];
  assert.ok(keys.length >= 30);
  for (const key of keys) {
    for (const loc of SUPPORTED_LOCALES) {
      const value = translateKey(key, loc);
      assert.equal(typeof value, 'string');
      assert.ok(value.trim().length > 0, `Empty translation for ${key} (${loc})`);
    }
  }
  assert.equal(translateKey('nav.home', 'uk'), 'Головна');
  assert.equal(translateKey('nav.home', 'en'), 'Dashboard');
  assert.equal(translateKey('nav.pos', 'en'), 'POS Register');
});

test('PWA icon assets exist and have valid PNG/SVG headers', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  for (const file of [
    'apple-touch-icon.png',
    'pwa-192x192.png',
    'pwa-512x512.png',
    'pwa-maskable-512x512.png',
  ]) {
    const buf = fs.readFileSync(path.join(publicDir, file));
    assert.ok(buf.length > 500, `${file} is unexpectedly small`);
    assert.deepEqual(buf.subarray(0, 8), pngSig, `${file} has invalid PNG signature`);
  }

  const svg = fs.readFileSync(path.join(publicDir, 'icon.svg'), 'utf8');
  assert.ok(svg.includes('<svg') && svg.includes('</svg>'));
});
