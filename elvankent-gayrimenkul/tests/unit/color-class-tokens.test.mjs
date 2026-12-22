/**
 * Renk sınıfları tanımlı bir tasarım tokenına bağlı olmalı. Tailwind, karşılığı olmayan sınıfı (ör. text-primary-foreground) sessizce
 * üretmez: Takvim'de seçili görünüm koyu yeşil zeminde koyu yazıyla kalmıştı (kontrast ~1,9:1; doğru token: text-primary-fg).
 * Ailesi globals.css @theme'de tanımlı olan (primary, surface, danger …) her renk sınıfının tam adı da tanımlı olmalıdır.
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const src = new URL('../../src/', import.meta.url);

test('RSK-01 bileşenlerdeki renk sınıflarının tokenı globals.css içinde tanımlı', () => {
  const tokens = new Set([...readFileSync(new URL('app/globals.css', src), 'utf8').matchAll(/--color-([a-z][a-z0-9-]*):/g)].map((m) => m[1]));
  assert.ok(tokens.has('primary-fg'));
  const families = new Set([...tokens].map((t) => t.split('-')[0]));
  const bad = [];
  let seen = 0;
  for (const f of readdirSync(src, { recursive: true }).filter((x) => x.endsWith('.tsx'))) {
    for (const [, name] of readFileSync(new URL(f, src), 'utf8').matchAll(/(?<=['"`\s:])(?:text|bg|border|ring|fill|stroke)-([a-z]+(?:-[a-z]+)*)(?:\/\d+)?(?=['"`\s])/g)) {
      if (!families.has(name.split('-')[0])) continue;
      seen += 1;
      if (!tokens.has(name)) bad.push(`${f}: ${name}`);
    }
  }
  assert.ok(seen > 500, `sınıf okunamadı (${seen})`);
  assert.deepEqual([...new Set(bad)], []);
});
