/**
 * Bağımsız okumadan sonra eklenen davranışlar: ilk kurulumda palet adları, eşleşmeyen adresin 404'ü ve süresi dolmuş önizleme
 * bağlantısının iletisi. Her birinde Türkçesi ve dil kapalıyken görünen aynı kalır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { EN } from '@/i18n/en';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { karayEnAltindaMi } from '@/i18n/karay-dil';
import { paletteOptionsFor } from '@/modules/onboarding/palette-options';
import { paletAdlari } from '@/site-factory/tasarim-dili';
import { gecersizBaglantiMetni } from '@/site-config/preview';
import { DESIGN_FAMILIES } from '@/site-factory/families';
import { PALETTES } from '@/theme-engine/palettes';
import { turkceIzi } from '../support/turkce-izi.mjs';

// Gerçek proxy: 'next/server' uzantısız ESM çözümlemesinde .js'e eşlenir (yalnız bu test dosyası)
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { return n(/^next\\/(server|headers|cache)$/.test(s) ? s + '.js' : s, c); }"), import.meta.url);

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ortam = async (env, fn) => {
  const once = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const yaz = (e) => Object.entries(e).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
  yaz(env);
  try {
    return await fn();
  } finally {
    yaz(once);
  }
};

describe('I18N-O ilk kurulumun palet adları', () => {
  test('İngilizce panelde her ailenin bütün paletleri sözlükteki adla; kimlik, renk ve sıra aynı', () => {
    const adlar = paletAdlari(ceviriciSunucu(TASARIM, 'en'));
    assert.deepEqual(Object.keys(adlar), PALETTES.map((p) => p.id));
    for (const f of DESIGN_FAMILIES) {
      const [tr, en] = [paletteOptionsFor(f.palette), paletteOptionsFor(f.palette, adlar)];
      assert.ok(tr.length > 0, f.id);
      assert.deepEqual(en.map((o) => ({ ...o, name: '' })), tr.map((o) => ({ ...o, name: '' })));
      for (const o of en) {
        assert.equal(o.name, EN[TASARIM.ad][`palet.${o.id}`]);
        assert.equal(turkceIzi(o.name), null, o.name);
      }
    }
  });
  test('Türkçede sayfaya veri eklenmez; adlar kaynaktaki adlardır', () => {
    assert.equal(paletAdlari(ceviriciSunucu(TASARIM, 'tr')), undefined);
    for (const o of paletteOptionsFor(DESIGN_FAMILIES[0].palette)) assert.equal(o.name, PALETTES.find((p) => p.id === o.id).name);
  });
  test('kurulum sayfası adları sunucuda çevirir, sihirbaz onları kullanır', () => {
    assert.match(read('src/app/admin/kurulum/page.tsx'), /paletAdlari=\{paletAdlari\(\)\}/);
    assert.match(read('src/components/admin/setup-flow.tsx'), /paletteOptionsFor\(chosen\.config\.colors\.preset, paletAdlari\)/);
  });
});

describe('I18N-O eşleşmeyen adresin 404 sayfası', () => {
  test('gerçek proxy: /en altındaki bilinmeyen adres İngilizce işaretlenir ve olduğu yerde kalır; Türkçe adres ve kapalı anahtar değişmez', async () => {
    const { NextRequest } = await import('next/server.js');
    const { proxy } = await import('@/proxy');
    const git = async (yol, acik) => {
      const r = await ortam({ KARAY_DIL: acik }, () => proxy(new NextRequest(`http://localhost${yol}`, { headers: { host: 'localhost', 'x-site-locale': 'en' } })));
      return [r.headers.get('x-middleware-rewrite'), r.headers.get('x-middleware-request-x-site-locale')];
    };
    assert.deepEqual(await git('/karay/en/yok', '1'), [null, 'en']);
    assert.deepEqual(await git('/karay/en/yok', undefined), [null, 'tr']);
    for (const yol of ['/karay/yok', '/karay/entegre', '/karay/yasal/en/x', '/api/yok']) assert.deepEqual(await git(yol, '1'), [null, 'tr'], yol);
  });
  test('ayrılmış alan adında /en/yok da İngilizce sayılır', async () => {
    await ortam({ KARAY_DIL: '1' }, () => {
      assert.equal(karayEnAltindaMi('/karay/en/yok'), true);
      for (const yol of ['/karay/en', '/karay/enyok', '/karay/yok', '/en/yok']) assert.equal(karayEnAltindaMi(yol), false, yol);
    });
    await ortam({ KARAY_DIL: undefined }, () => assert.equal(karayEnAltindaMi('/karay/en/yok'), false));
    assert.match(read('src/proxy.ts'), /karayEnAltindaMi\(target\.pathname\)/);
  });
  test('iki dil de kapalıyken istek okunmaz: sayfa derlemede üretilir (istek dışında çağrılınca hata vermez)', async () => {
    const { kok404Dili } = await import('@/platform/auth/kok-404-dili');
    await ortam({ PANEL_DIL: undefined, KARAY_DIL: undefined }, async () => assert.deepEqual(await kok404Dili(), { dil: 'tr', panel: false }));
    // Biri açıkken istek okunur; burada istek yoktur
    for (const env of [{ PANEL_DIL: '1', KARAY_DIL: undefined }, { PANEL_DIL: undefined, KARAY_DIL: '1' }]) await ortam(env, () => assert.rejects(kok404Dili(), /outside a request scope/));
  });
  test('Türkçe sayfa eski sayfadır; İngilizcesinin metni panelin 404 metnidir', () => {
    const s = read('src/app/global-not-found.tsx');
    assert.match(s, /if \(dil === 'tr'\) return rootNotFoundMetadata;/);
    assert.match(s, /dil === 'tr' \? \(\s*<RootNotFound \/>/);
    const kok = read('src/components/common/root-not-found.tsx');
    for (const k of ['yok.sayfa', 'yok.baslik', 'yok.aciklama']) {
      assert.ok(kok.includes(GIRIS_SAYFASI.tr[k]), k);
      assert.equal(turkceIzi(ceviriciSunucu(GIRIS_SAYFASI, 'en')(k)), null);
    }
  });
});

test('I18N-O geçersiz önizleme bağlantısı: panel dili açıkken iki dilli, kapalıyken eski Türkçe ileti', () => {
  const TR = 'Önizleme bağlantısı geçersiz veya süresi dolmuş. KARAYS panelinden yeni bağlantı oluşturun.';
  assert.equal(gecersizBaglantiMetni(false), TR);
  assert.equal(gecersizBaglantiMetni(true), `${TR}\n\nThis preview link is not valid or has expired. Create a new link in the KARAYS panel.`);
  assert.match(read('src/app/api/site-preview/route.ts'), /new NextResponse\(gecersizBaglantiMetni\(panelDiliAcik\(\)\), \{/);
});
