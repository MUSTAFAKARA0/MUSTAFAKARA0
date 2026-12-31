/**
 * Sayfa ağırlığı sınırı: GERÇEK derleme çıktısının denetimi (`npm run build` SONRASINDA, `npm run test:build`; CI'da iki
 * derlemede de koşar). Çıktı yoksa sessizce geçmez: test düşer. Yeni paket gerekmez.
 *
 * Ölçülen: sayfanın ilk açılışta indirdiği JavaScript ve CSS dosyalarının gzip ile sıkıştırılmış toplamı (KB = 1000 bayt).
 *   JS   .next/diagnostics/route-bundle-stats.json (Next'in kendi listesi: ortak parçalar dahil)
 *   CSS  sayfanın client-reference-manifest dosyasındaki stil listesi
 * Ölçülmeyen: görsel, yazı tipi, HTML, sonradan ihtiyaç anında yüklenen parçalar (ör. ScrollTrigger, harita).
 *
 * Sınır = ölçülen değer + yaklaşık %3. Test düşerse önce eklenen kodun neden ilk açılışta yüklendiğine bakın (gerekirse
 * `import()` ile ayırın); artış bilerek yapıldıysa sınırı aynı PR'da yeni ölçüme göre yükseltin. Sınır düşürülebilir.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const DIST = path.join(KOK, '.next');

/** Sınırlar sıkıştırılmış KB */
const SAYFALAR = [
  { ad: 'karays.com', yol: '/karay', dosya: 'karay/page', js: 207, css: 39 },
  { ad: 'Ofis ana sayfası', yol: '/t/[tenant]', dosya: 't/[tenant]/page', js: 216, css: 27.5 },
  { ad: 'İlan listesi', yol: '/t/[tenant]/[slug]', dosya: 't/[tenant]/[slug]/page', js: 235, css: 27.5 },
  { ad: 'İlan sayfası', yol: '/t/[tenant]/ilan/[slug]', dosya: 't/[tenant]/ilan/[slug]/page', js: 222, css: 27.5 },
  { ad: 'Panel özeti', yol: '/admin', dosya: 'admin/(panel)/page', js: 267, css: 35.5 },
  { ad: 'Panel ilan listesi', yol: '/admin/ilanlar', dosya: 'admin/(panel)/ilanlar/page', js: 250, css: 35.5 },
];

const onbellek = new Map();
/** Dosyaların sıkıştırılmış toplamı (KB). Yollar DIST'e göredir. */
function agirlik(dosyalar) {
  let toplam = 0;
  for (const d of new Set(dosyalar)) {
    if (!onbellek.has(d)) onbellek.set(d, gzipSync(readFileSync(path.join(DIST, d)), { level: 9 }).length);
    toplam += onbellek.get(d);
  }
  return toplam / 1000;
}

function olc({ yol, dosya }, istatistik) {
  const satir = istatistik.find((r) => r.route === yol);
  assert.ok(satir?.firstLoadChunkPaths?.length, `${yol}: derleme listesinde JS yok (sayfa taşındı mı?)`);
  const baglam = { globalThis: {} };
  vm.runInNewContext(readFileSync(path.join(DIST, 'server/app', `${dosya}_client-reference-manifest.js`), 'utf8'), baglam);
  const stiller = Object.values(baglam.globalThis.__RSC_MANIFEST)[0].entryCSSFiles;
  const anahtar = Object.keys(stiller).find((k) => k.endsWith(`/src/app/${dosya}`));
  assert.ok(anahtar && stiller[anahtar].length, `${yol}: derleme listesinde CSS yok`);
  return { js: agirlik(satir.firstLoadChunkPaths.map((p) => p.replace(/^\.next\//, ''))), css: agirlik(stiller[anahtar].map((c) => c.path)) };
}

/** Sınırı aşan her değer için okunur satır (boş dizi = aşım yok) */
const asimlar = (sayfa, olcum) =>
  ['js', 'css'].filter((tur) => olcum[tur] > sayfa[tur]).map((tur) => `${sayfa.ad} (${sayfa.yol}) ${tur.toUpperCase()}: ${olcum[tur].toFixed(1)} KB, sınır ${sayfa[tur]} KB, aşım ${(olcum[tur] - sayfa[tur]).toFixed(1)} KB`);

test('SA-01 ilk açılışta inen JavaScript ve CSS sınırı aşmaz', (t) => {
  assert.ok(existsSync(path.join(DIST, 'BUILD_ID')), 'Derleme çıktısı yok: bu test derlemeden SONRA koşar → önce `npm run build`.');
  const istatistik = JSON.parse(readFileSync(path.join(DIST, 'diagnostics/route-bundle-stats.json'), 'utf8'));
  const fazla = [];
  for (const sayfa of SAYFALAR) {
    const olcum = olc(sayfa, istatistik);
    t.diagnostic(`${sayfa.ad}: JS ${olcum.js.toFixed(1)} / ${sayfa.js} KB, CSS ${olcum.css.toFixed(1)} / ${sayfa.css} KB`);
    assert.ok(olcum.js > 50 && olcum.css > 5, `${sayfa.ad}: ölçüm boş görünüyor (liste biçimi değişmiş olabilir)`);
    fazla.push(...asimlar(sayfa, olcum));
  }
  assert.deepEqual(fazla, [], `Sayfa ağırlığı sınırı aşıldı:\n  ${fazla.join('\n  ')}`);
});

test('SA-02 sınırı aşan sayfa adı ve aşım miktarıyla yazılır; sınırdaki değer geçer', () => {
  const sayfa = { ad: 'Deneme', yol: '/deneme', js: 100, css: 20 };
  assert.deepEqual(asimlar(sayfa, { js: 100, css: 20 }), []);
  assert.deepEqual(asimlar(sayfa, { js: 112.34, css: 19 }), ['Deneme (/deneme) JS: 112.3 KB, sınır 100 KB, aşım 12.3 KB']);
});
