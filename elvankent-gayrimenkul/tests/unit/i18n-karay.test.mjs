/**
 * karays.com'un İngilizcesi (/en): KARAY_DIL anahtarı, adres ayrımı, SEO ve metinler.
 * Kapalıyken hiçbir iz yoktur; açıkken iki sayfa birbirini gösterir. İddia düzeyi iki dilde aynıdır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { tanitimIcerigi } from '@/components/karay/content';
import { sameKarayPage } from '@/components/karay/anchor-path';
import { cevirici, trCevirici } from '@/i18n/cekirdek';
import { EN } from '@/i18n/en';
import { KARAY_ISTEMCI_MODULLERI } from '@/i18n/istemci-moduller';
import { karayAnaYol, karayDiliAcik, karayEnMi, KARAY_EN_IC_ROTA } from '@/i18n/karay-dil';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { KARAY_FORMU } from '@/i18n/tr/karay/form';
import { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { makeKarayLeadFields } from '@/lib/karay-lead-fields';
import { KARAY_LEGAL } from '@/modules/karay/legal';
import { karayHostConfigFromEnv, resolveRequestSurface } from '@/platform/tenant/host';

// Gerçek proxy ve rota: 'next/server' ve 'next/headers' uzantısız ESM çözümlemesinde .js'e eşlenir (yalnız bu test dosyası)
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { return n(/^next\\/(server|headers|cache)$/.test(s) ? s + '.js' : s, c); }"), import.meta.url);

const KOK = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, KOK), 'utf8');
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
const icerik = (f) => tanitimIcerigi(f(KARAY_TANITIM), f(KARAY_PAKET), f(ROLLER));
const en = (m) => ceviriciSunucu(m, 'en');

describe('I18N-K anahtar', () => {
  test('KARAY_DIL yalnız "1" ile açılır; kapalıyken /karay/en İngilizce sayfa sayılmaz (404 kalır)', async () => {
    for (const v of [undefined, '', '0', 'true']) await ortam({ KARAY_DIL: v }, () => (assert.equal(karayDiliAcik(), false), assert.equal(karayEnMi('/karay/en'), false)));
    await ortam({ KARAY_DIL: '1' }, () => {
      assert.equal(karayEnMi('/karay/en'), true);
      for (const yol of ['/karay', '/karay/en/x', '/karay/yasal/kvkk', '/karay/entegre', '/en']) assert.equal(karayEnMi(yol), false, yol);
    });
  });
  test('iç rota dışarıdan açılmaz: ayrılmış alan adında /karay altına yazılır, paylaşılan ve ofis adresinde ofis sitesinin yolu sayılır', () => {
    const ayrilmis = karayHostConfigFromEnv({ KARAY_HOSTS: 'karays.com' });
    assert.equal(resolveRequestSurface(KARAY_EN_IC_ROTA, 'karays.com', ayrilmis).route.kind, 'karay-rewrite');
    assert.equal(resolveRequestSurface(KARAY_EN_IC_ROTA, 'localhost', karayHostConfigFromEnv({})).route.kind, 'tenant-site');
    assert.equal(resolveRequestSurface(KARAY_EN_IC_ROTA, 'ofis.example', ayrilmis).route.kind, 'tenant-site');
    assert.equal(resolveRequestSurface('/karay/en', 'ofis.example', ayrilmis).route.kind, 'not-found');
  });
  test('gerçek proxy: açıkken /karay/en iç rotaya İngilizce başlıkla yazılır, kapalıyken olduğu gibi kalır; istemcinin dil başlığı ezilir', async () => {
    const { NextRequest } = await import('next/server.js');
    const { proxy } = await import('@/proxy');
    const git = async (yol, env) => {
      const r = await ortam(env, () => proxy(new NextRequest(`http://localhost${yol}`, { headers: { host: 'localhost', 'x-site-locale': 'en' } })));
      return [r.headers.get('x-middleware-rewrite') && new URL(r.headers.get('x-middleware-rewrite')).pathname, r.headers.get('x-middleware-request-x-site-locale')];
    };
    assert.deepEqual(await git('/karay/en', { KARAY_DIL: '1' }), ['/karay-en', 'en']);
    assert.deepEqual(await git('/karay/en', { KARAY_DIL: undefined }), [null, 'tr']);
    for (const env of [{ KARAY_DIL: '1' }, { KARAY_DIL: undefined }]) assert.deepEqual(await git('/karay', env), [null, 'tr']);
  });
  test('proxy dili yalnız adresten yazar; dil seçici yalnız anahtar açıkken verilir', () => {
    const proxy = read('src/proxy.ts');
    assert.ok(proxy.indexOf("requestHeaders.set(SITE_LOCALE_HEADER, 'tr')") < proxy.indexOf('karayEnMi('), 'istemcinin başlığı önce ezilir');
    const l = read('src/app/karay/layout.tsx');
    assert.match(l, /if \(!karayDiliAcik\(\)\) return null;/);
    assert.match(l, /<KarayHeader \{\.\.\.\(adresler && \{ dilAdresleri: adresler \}\)\} \/>/);
    assert.match(l, /t\.locale === 'tr' \? \(\s*sayfa\s*\) : \(\s*<DilSaglayici/);
    const s = read('src/components/karay/dil-secici.tsx');
    assert.match(s, /DIL_ADLARI\[dil\]\.ad/);
    assert.doesNotMatch(s, /[\u{1F1E6}-\u{1F1FF}]|localStorage|document\.cookie/u);
    assert.match(read('src/app/karay/karay.css'), /\.ky-dil a \{[^}]*min-width: 2\.75rem; min-height: 2\.75rem;/);
  });
});

describe('I18N-K arama motoru', () => {
  const harita = async (env) =>
    ortam({ KARAY_HOSTS: 'karays.com', NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, ...env }, async () => (await (await import('@/app/karay/sitemap.xml/route')).GET()).text());
  test('site haritası: kapalıyken yalnız Türkçe adres ve hreflang yok; açıkken iki adres birbirini gösterir', async () => {
    const kapali = await harita({ KARAY_DIL: undefined });
    assert.equal(kapali, '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>https://karays.com/</loc><priority>1.0</priority></url>\n</urlset>\n');
    const acik = await harita({ KARAY_DIL: '1' });
    assert.deepEqual([...acik.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]), ['https://karays.com/', 'https://karays.com/en']);
    for (const url of acik.match(/<url>.*<\/url>/g))
      assert.deepEqual([...url.matchAll(/hreflang="([\w-]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]), [['tr', 'https://karays.com/'], ['en', 'https://karays.com/en'], ['x-default', 'https://karays.com/']]);
  });
});

describe('I18N-K sayfa içi bağlantı', () => {
  test('İngilizce sayfada menü ve logo İngilizce sayfada kalır; dil değiştiren bağlantı kaydırma sayılmaz', () => {
    assert.deepEqual([karayAnaYol('tr'), karayAnaYol('en')], ['/karay', '/karay/en']);
    assert.equal(sameKarayPage('/karay/en', '/en'), true);
    assert.equal(sameKarayPage('/karay', '/en'), false);
    assert.equal(sameKarayPage('/karay/yasal/kvkk', '/karay/en'), false);
  });
});

describe('I18N-K metinler', () => {
  test('iki dilde aynı içerik: kart, adım, soru sayısı, sıra, paket hakkı ve durum değerleri', () => {
    const [a, b] = [icerik(trCevirici), icerik(en)];
    const iskelet = (x) => ({ m: x.MODULES.map((m) => [m.key, m.plan, m.more?.keys, m.wide]), j: x.JOURNEY.map((s) => s.plan), w: x.WALK_STEPS.map((s) => s.durum), n: [x.STEPS, x.SECURITY, x.FAQ, x.ROLES].map((l) => l.length) });
    assert.deepEqual(iskelet(b), iskelet(a));
    for (const [i, m] of b.MODULES.entries()) assert.equal(/Starter|Professional|Enterprise/.test(m.text), /Başlangıç|Profesyonel|Kurumsal/.test(a.MODULES[i].text), `${m.key}: paket koşulu iki dilde de yazılı`);
    assert.equal(b.MODULES.find((m) => m.key === 'crm').text.includes('Professional and Enterprise'), true);
    assert.equal(b.rolListesi, 'owner, admin, agent, editor, viewer');
  });
  test('İngilizcede de uydurma iddia yok; canlı olmayan yetenek anlatılmaz; video ve yasal metnin Türkçe olduğu yazılır', () => {
    for (const m of [KARAY_TANITIM, KARAY_VITRIN, KARAY_FORMU, KARAY_PAKET])
      for (const [k, v] of Object.entries(EN[m.ad]))
        assert.doesNotMatch(v, /trusted by|customers love|testimonial|award|guarantee|★|\d+\s*%|\d{2,}\s*\+|online payment|credit card|morning summary|#1|best|leading/i, `${m.ad}:${k}`);
    const t = en(KARAY_TANITIM);
    assert.match(t('videoMetin'), /narration and captions are in Turkish/);
    assert.match(t('videoNotu'), /in Turkish/);
    assert.match(en(KARAY_VITRIN)('videoAdi', { marka: 'X' }), /\(in Turkish\)/);
    assert.equal(t('resmiMetin'), 'The official text is in Turkish.');
    assert.match(EN[KARAY_FORMU.ad].okudum, /I have read[\s\S]*The official text is in Turkish/);
    assert.doesNotMatch(EN[KARAY_FORMU.ad].okudum, /consent|agree|accept/i, 'açık rıza dili yok');
  });
  test('her yasal belgenin adı sözlükte; Türkçesi belgenin başlığıyla aynı', () => {
    assert.deepEqual(KARAY_LEGAL.map((d) => [d.slug, d.title]), Object.entries(KARAY_TANITIM.tr).filter(([k]) => k.startsWith('yasal.')).map(([k, v]) => [k.slice(6), v]));
  });
  test('form iletileri sayfanın dilinde', () => {
    const ileti = (m) => makeKarayLeadFields(m).fullName.safeParse('a').error.issues[0].message;
    assert.equal(ileti(trCevirici(KARAY_FORMU)), 'Adınızı ve soyadınızı yazın.');
    assert.equal(ileti(en(KARAY_FORMU)), 'Enter your full name.');
    assert.equal(ileti(cevirici(KARAY_FORMU, 'en')), 'Adınızı ve soyadınızı yazın.', 'çevirisi yoksa Türkçe');
  });
});

test("I18N-K istemci: tanıtım sayfasından ulaşılan her 'use client' metninin modülü listededir", () => {
  const src = new Map(readdirSync(new URL('src', KOK), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [`src/${f}`, read(`src/${f}`).replace(/\/\*[\s\S]*?\*\//g, '')]));
  const dosya = (s) => [`src/${s}.ts`, `src/${s}.tsx`, `src/${s}/index.ts`].find((f) => src.has(f));
  const gorulen = new Map();
  const gez = (f, ust) => {
    const istemci = ust || /^'use client';/m.test(src.get(f));
    if (/^'use server';/m.test(src.get(f)) || gorulen.get(f) || gorulen.get(f) === istemci) return;
    gorulen.set(f, istemci);
    for (const [, a, b] of src.get(f).matchAll(/(?:(?:^|\n)(?:import|export)(?! type)[^;]*?from |import\()'(?:@\/|#(?=i18n\/))([^']+)'()/g)) if (dosya(a + b)) gez(dosya(a + b), istemci);
  };
  for (const f of ['src/app/karay/layout.tsx', 'src/app/karay/page.tsx']) gez(f, false);
  assert.ok(gorulen.get('src/theme-engine/preview/live-preview.tsx') && gorulen.get('src/components/karay/karay-lead-form.tsx'));
  const verilen = new Set(KARAY_ISTEMCI_MODULLERI.map((m) => m.ad));
  const eksik = [...gorulen].filter(([f, i]) => i && !f.startsWith('src/i18n/') && /\b(useT|getT)\(/.test(src.get(f))).flatMap(([f]) => [...src.get(f).matchAll(/from '(?:@\/|#)i18n\/tr\/([\w/-]+)'/g)].filter((m) => !verilen.has(m[1])).map((m) => `${f} › ${m[1]}`));
  assert.deepEqual(eksik, []);
});
