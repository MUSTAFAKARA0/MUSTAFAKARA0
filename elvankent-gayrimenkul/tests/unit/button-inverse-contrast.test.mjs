/**
 * Button "inverse" varyantı (koyu bant üstünde açık düğme) her temada okunur olmalı.
 * Hata (29.11.2026, KARAY-33): `bg-white text-foreground` koyu paletlerde (night, midnight-brass) açık metin/beyaz zemin
 * → 1,13:1. Doğru çift bandın kendi renklerinin tersidir: zemin inverse-foreground, metin surface-inverse; bu çiftin her
 * palette >= 7:1 olduğu palettes.test.mjs'de ölçülür.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Button inverse: zemin inverse-foreground, metin surface-inverse; tema metin rengi beyaz zeminle eşlenmez', () => {
  const src = readFileSync(new URL('../../src/components/ui/button-variants.ts', import.meta.url), 'utf8');
  const line = src.split('\n').find((l) => /^\s*inverse:/.test(l));
  assert.ok(line, 'inverse varyantı bulunamadı');
  assert.match(line, /\bbg-inverse-foreground\b/);
  assert.match(line, /\btext-surface-inverse\b/);
  assert.doesNotMatch(line, /\btext-foreground\b/);
  assert.doesNotMatch(line, /\bbg-white\b/);
});
