/**
 * KARAY yasal sayfalarının canonical adresi: GERÇEK derleme çıktısının (önceden çizilmiş HTML) denetimi.
 * `npm run build` SONRASINDA koşar (`npm run test:build`). Çıktı yoksa sessizce geçmez: test düşer.
 * Beklenen adres ortam değişkenlerinden DEĞİL derleme çıktısından türetilir (derleme .env* dosyalarını okur, bu test okumaz):
 * ana sayfanın canonical'ı {origin}/karay ise paylaşılan adres → belge {origin}/karay/yasal/{slug};
 * kökteyse (KARAY_HOSTS) → {origin}/yasal/{slug}. Taslak belgeler noindex, follow kalır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KARAY_LEGAL } from '../../src/modules/karay/legal.ts';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const APP = path.join(KOK, '.next', 'server', 'app');
const kanonik = (html) => [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
const oku = (f) => {
  assert.ok(existsSync(path.join(KOK, '.next', 'BUILD_ID')), 'Derleme çıktısı yok: bu test derlemeden SONRA koşar → önce `npm run build`.');
  assert.ok(existsSync(f), `önceden çizilmiş sayfa yok: ${f}`);
  return readFileSync(f, 'utf8');
};

test('KYK-B01 her yasal belgenin önceden çizilmiş HTML\'i kendi canonical adresini taşır (ana sayfa değil)', () => {
  const [ana] = kanonik(oku(path.join(APP, 'karay.html')));
  assert.ok(ana, 'KARAY ana sayfasında canonical yok');
  const { origin, pathname } = new URL(ana);
  const onEk = pathname.replace(/\/$/, '') === '/karay' ? '/karay' : '';
  for (const d of KARAY_LEGAL) {
    const html = oku(path.join(APP, 'karay', 'yasal', `${d.slug}.html`));
    assert.deepEqual(kanonik(html), [`${origin}${onEk}/yasal/${d.slug}`], d.slug);
    assert.notEqual(kanonik(html)[0], ana, `${d.slug}: canonical ana sayfa`);
    assert.match(html, /<meta name="robots" content="noindex, follow"\/>/, d.slug);
  }
});

test('KYK-B02 KARAY ana sayfasının canonical\'ı değişmedi: kökte ya da /karay (tek etiket)', () => {
  const k = kanonik(oku(path.join(APP, 'karay.html')));
  assert.equal(k.length, 1);
  assert.match(new URL(k[0]).pathname, /^\/(karay)?$/);
});
