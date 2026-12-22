/**
 * KARAY yasal sayfalarının canonical adresi (SEO). Sorun: karay/layout.tsx canonical'ı ana sayfaya (base.path('/')) verir;
 * yasal/[slug]/page.tsx kendi canonical'ını yazmadığından 8 yasal belge ve 404 yanıtı "canonical = ana sayfa" taşıyordu.
 * Kural: her yasal belge kendi adresini verir; 404 canonical yazmaz. Ana sayfanın, ofis (kiracı) sitelerinin canonical ve
 * noindex davranışı DEĞİŞMEZ (W5-*, karay-dizinleme testleri ayrıca korur).
 * Gerçek prerender çıktısı ayrıca tests/build/karay-yasal-kanonik.test.mjs ile (derleme sonrası) denetlenir.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KARAY_LEGAL } from '../../src/modules/karay/legal.ts';
import { karaySiteUrl } from '../../src/modules/karay/site.ts';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const withEnv = async (env, fn) => {
  const prev = {};
  for (const k of Object.keys(env)) {
    prev[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  try {
    return await fn();
  } finally {
    for (const k of Object.keys(env)) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
};

describe('KARAY yasal sayfaları: kendi canonical adresi', () => {
  test('KYK-01 sayfa meta verisi canonical\'ı belgenin kendi yolundan (karaySiteUrl) üretir; ana sayfaya işaret etmez', () => {
    const src = read('src/app/karay/yasal/[slug]/page.tsx');
    assert.match(src, /import \{ karaySiteUrl \} from '@\/modules\/karay\/site'/);
    assert.match(src, /alternates: \{ canonical: base\.path\(`\/yasal\/\$\{doc\.slug\}`\) \}/);
    assert.doesNotMatch(src, /canonical: base\.path\('\/'\)/);
    // taslak metin hâlâ dizine kapalı (noindex, follow): bu iş dizinleme kararını değiştirmez
    assert.match(src, /robots: \{ index: false, follow: true \}/);
  });

  test('KYK-02 bilinmeyen belge: generateMetadata notFound() ile 404 ağacına gider (ana sayfa canonical\'ı yazılmaz)', () => {
    const src = read('src/app/karay/yasal/[slug]/page.tsx');
    assert.match(src, /if \(!doc\) notFound\(\);\n\s+const base = await karaySiteUrl\(\);/);
  });

  test('KYK-03 KARAY 404 sayfası düzenin canonical\'ını kaldırır; ortak 404 meta verisi (noindex) yayılarak korunur', () => {
    assert.match(read('src/app/karay/not-found.tsx'), /\{ \.\.\.rootNotFoundMetadata, alternates: \{ canonical: null \} \}/);
    assert.match(read('src/components/common/root-not-found.tsx'), /rootNotFoundMetadata: Metadata = \{ title: 'Sayfa bulunamadı', robots: \{ index: false \} \}/);
  });

  test('KYK-04 KARAY_HOSTS tanımlı (karays.com): her belge kökte /yasal/{slug}; ofis adresi sızmaz', async () => {
    const base = await withEnv({ KARAY_HOSTS: 'karays.com,www.karays.com', NEXT_PUBLIC_SITE_URL: 'https://varsayilan-ofis.example.test' }, () => karaySiteUrl());
    for (const d of KARAY_LEGAL) {
      const url = `${base.origin}${base.path(`/yasal/${d.slug}`)}`;
      assert.equal(url, `https://karays.com/yasal/${d.slug}`);
      assert.notEqual(url, `${base.origin}${base.path('/')}`);
    }
  });

  test('KYK-05 KARAY_HOSTS tanımsız (paylaşılan adres): /karay/yasal/{slug}; ana sayfa canonical\'ı değişmedi', async () => {
    // origin publicEnv'den (modül yüklenirken okunur); burada yalnız yol denetlenir
    const base = await withEnv({ KARAY_HOSTS: undefined }, () => karaySiteUrl());
    assert.equal(base.path('/'), '/karay');
    for (const d of KARAY_LEGAL) assert.equal(base.path(`/yasal/${d.slug}`), `/karay/yasal/${d.slug}`);
    assert.match(read('src/app/karay/layout.tsx'), /alternates: \{ canonical: base\.path\('\/'\) \}/);
  });

  test('KYK-06 yalnız KARAY yüzeyi değişti: kiracı (ofis) sayfaları KARAY canonical yardımcısını kullanmaz', () => {
    for (const f of ['src/app/t/[tenant]/page.tsx', 'src/app/t/[tenant]/layout.tsx']) assert.doesNotMatch(read(f), /karaySiteUrl/, f);
  });
});
