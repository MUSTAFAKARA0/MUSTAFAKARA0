// Site paylaşım görseli: site bakıma alınınca eski görsel ortak önbellekte günlerce kalmamalı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('ortak önbellek en çok bir saat; süresi geçen kopya sunulmaz', () => {
  const kaynak = readFileSync(new URL('../../src/modules/seo/og-image.tsx', import.meta.url), 'utf8');
  const deger = kaynak.match(/OG_CACHE_PUBLIC = '([^']+)'/)[1];
  const sure = (ad) => Number(deger.match(new RegExp(`(?:^|, )${ad}=(\\d+)`))?.[1]);
  assert.ok(sure('s-maxage') <= 3600 && sure('max-age') <= 3600, deger);
  assert.ok(!deger.includes('stale-'), deger);
});
