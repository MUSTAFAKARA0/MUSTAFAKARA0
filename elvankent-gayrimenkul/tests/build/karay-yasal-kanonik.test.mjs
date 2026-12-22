/**
 * KARAY yasal sayfalarının canonical adresi: GERÇEK derleme çıktısının (önceden çizilmiş HTML) denetimi.
 * `npm run build` SONRASINDA koşar (`npm run test:build`). Çıktı yoksa sessizce geçmez: test düşer.
 * Beklenen: her yasal belge kendi adresini canonical verir (KARAY_HOSTS tanımsızken {NEXT_PUBLIC_SITE_URL}/karay/yasal/{slug},
 * tanımlıyken https://{ilk KARAY_HOSTS}/yasal/{slug}); robots noindex, follow (taslak); ana sayfanın canonical'ı değişmez.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KARAY_LEGAL } from '../../src/modules/karay/legal.ts';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const APP = path.join(KOK, '.next', 'server', 'app', 'karay');
const ilkKarayHost = (process.env.KARAY_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)[0];
const origin = ilkKarayHost ? `https://${ilkKarayHost}` : new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').origin;
const yol = (p) => (ilkKarayHost ? p : `/karay${p === '/' ? '' : p}`);
const kanonik = (html) => [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);

test('KYK-B01 her yasal belgenin önceden çizilmiş HTML\'i kendi canonical adresini taşır (ana sayfa değil)', () => {
  assert.ok(existsSync(path.join(KOK, '.next', 'BUILD_ID')), 'Derleme çıktısı yok: bu test derlemeden SONRA koşar → önce `npm run build`.');
  for (const d of KARAY_LEGAL) {
    const f = path.join(APP, 'yasal', `${d.slug}.html`);
    assert.ok(existsSync(f), `önceden çizilmiş sayfa yok: ${f}`);
    const html = readFileSync(f, 'utf8');
    assert.deepEqual(kanonik(html), [`${origin}${yol(`/yasal/${d.slug}`)}`], d.slug);
    assert.match(html, /<meta name="robots" content="noindex, follow"\/>/, d.slug);
  }
});

test('KYK-B02 KARAY ana sayfasının canonical\'ı değişmedi', () => {
  const f = path.join(KOK, '.next', 'server', 'app', 'karay.html');
  assert.ok(existsSync(f), `önceden çizilmiş sayfa yok: ${f}`);
  assert.deepEqual(kanonik(readFileSync(f, 'utf8')), [`${origin}${yol('/')}`]);
});
