/**
 * karays.com başvurusu kapalı ("Yakında").
 *  KYD-01  Tek anahtar kapalı; ortam değişkenine ve tarihe bağlı değil
 *  KYD-02  submitKarayLead doğrudan, geçerli veriyle çağrılsa da kayıt, IP özeti ve e-posta adımı çalışmaz
 *  KYD-03  Kapalı içerik satış / iletişim çağrısı içermez (adımlar, SSS)
 *  KYD-04  #bilgi / #demo bağlantısı yalnız anahtar açıkken çizilir
 *  KYD-05  Yasal sayfa metni taslak notu, köşeli parantez, iç not içermez; bilinmeyen alan gösterilmez; her belge için metin var
 *  KYD-06  legal.ts istemci bileşenine girmez; sayfa onun gövdesini kullanmaz
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import * as zod from 'zod';
import * as plans from '@/components/karay/plans';
import * as fields from '@/lib/karay-lead-fields';
import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
import { KARAY_LEGAL } from '@/modules/karay/legal';
import * as permissions from '@/platform/auth/permissions';
import * as catalog from '@/platform/features/catalog';
import * as themes from '@/theme-engine/themes';
import { findKarayPublicLegal, KARAY_LEGAL_LINKS } from '@/modules/karay/legal-public';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
const INTERNAL = /taslak|[[\]●]|avukat|hukuk|onaylan|tarafından girilecek/i;

test('KYD-01 anahtar kapalı ve koşulsuz', () => {
  assert.equal(KARAY_LEADS_OPEN, false);
  const code = strip(read('src/modules/karay/availability.ts'));
  assert.match(code, /KARAY_LEADS_OPEN: boolean = false;/);
  assert.doesNotMatch(code, /process\.env|Date/);
});

/** Kaynağı derler, içe aktarmaları verilen sahtelerle çalıştırır: anahtarın açık ve kapalı hâli aynı koddan denenir */
function load(file, mocks) {
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (id) => mocks[id] ?? assert.fail(`beklenmeyen içe aktarma: ${id}`));
  return mod.exports;
}

function action(open) {
  const calls = [];
  const note = (name, value) => (...args) => (calls.push(name), typeof value === 'function' ? value(...args) : value);
  const { submitKarayLead } = load('src/app/actions/karay.ts', {
    zod,
    '@/lib/karay-lead-fields': fields,
    '@/modules/karay/availability': { KARAY_LEADS_OPEN: open },
    'next/cache': { revalidatePath: note('önbellek') },
    'next/server': { after: note('sonra', (fn) => fn()) },
    '@/lib/supabase/server': { createServiceClient: note('veritabanı', { rpc: note('kayıt', Promise.resolve({ data: 'kimlik', error: null })) }) },
    '@/lib/request': { getRequestFingerprint: note('IP özeti', Promise.resolve({ ipHash: 'x', userAgent: 'x' })) },
    '@/modules/karay/notify': { notifyPlatformLead: note('e-posta') },
  });
  const send = (extra = {}) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ kind: 'demo', fullName: 'Ayşe Örnek', email: 'ayse@ornek.test', phone: '', company: '', city: '', message: '', website: '', elapsed: '9000', kvkk: 'on', ...extra })) fd.set(k, v);
    return submitKarayLead({ status: 'idle' }, fd);
  };
  return { calls, send };
}

test('KYD-02 kapalıyken doğrudan çağrılan eylem kayıt yazmaz, IP özeti çıkarmaz, e-posta göndermez', async () => {
  const off = action(KARAY_LEADS_OPEN);
  // Geçerli, eksik, gizli alanı dolu ve hızlı gönderim aynı yanıtı alır; gönderilen değerler geri dönmez
  for (const extra of [{}, { fullName: '', kvkk: '' }, { website: 'x' }, { elapsed: '0' }]) assert.deepEqual(await off.send(extra), { status: 'error', message: 'Bilgi ve demo başvuruları şu anda kapalı.' });
  assert.deepEqual(off.calls, []);
  // Karşı deneme: aynı gönderim anahtar açıkken bütün adımları çalıştırır (sahteler gerçekten çağrıyı yakalıyor)
  const on = action(true);
  assert.equal((await on.send()).status, 'success');
  assert.deepEqual(on.calls, ['veritabanı', 'IP özeti', 'kayıt', 'önbellek', 'sonra', 'e-posta']);
});

test('KYD-03 kapalı içerikte satış ve iletişim çağrısı yok', () => {
  const CTA = /form(u|unu)\s+doldur|bilgi al|demo iste|teklif|iletişime geç|bize yaz|fiyat|ücretsiz/i;
  const text = (open) => {
    const { STEPS, FAQ } = load('src/components/karay/content.ts', {
      'lucide-react': {},
      '@/components/karay/plans': plans,
      '@/modules/karay/availability': { KARAY_LEADS_OPEN: open },
      '@/platform/auth/permissions': permissions,
      '@/platform/features/catalog': catalog,
      '@/theme-engine/themes': themes,
    });
    return [...STEPS.map((s) => `${s.title} ${s.text}`), ...FAQ.map((f) => `${f.q} ${f.a}`)].join('\n');
  };
  assert.doesNotMatch(text(KARAY_LEADS_OPEN), CTA);
  assert.match(text(KARAY_LEADS_OPEN), /Paketler henüz satışta değil\./);
  assert.match(text(true), CTA);
});

test('KYD-04 başvuru bağlantıları yalnız anahtar açıkken çizilir', () => {
  const files = ['src/app/karay/page.tsx', 'src/components/karay/karay-header.tsx', 'src/components/karay/karay-footer.tsx', 'src/app/platform/(konsol)/talepler/page.tsx'];
  let n = 0;
  for (const f of files) {
    const src = strip(read(f));
    for (const m of src.matchAll(/href="(?:\/karay)?#(?:bilgi|demo|iletisim)"|<KarayLeadForm \/>/g)) {
      n++;
      assert.match(src.slice(Math.max(0, m.index - 130), m.index), /KARAY_LEADS_OPEN (\?|&&) \(/, `${f}: ${m[0]}`);
    }
  }
  assert.equal(n, 8, 'taranan bağlantı ve form sayısı');
});

describe('KYD-05 yasal sayfaların gösterilen metni', () => {
  for (const { slug, title } of KARAY_LEGAL) {
    test(slug, () => {
      const d = findKarayPublicLegal(slug);
      assert.equal(d.title, title);
      const text = JSON.stringify([d.status, ...d.sections.flatMap((s) => [s.heading, s.body])]).slice(1, -1);
      assert.match(d.status, /hazırlanıyor/);
      assert.doesNotMatch(text, INTERNAL);
      assert.doesNotMatch(text, /MERSİS|KEP|vergi|unvan|telefon numara/i);
      assert.doesNotMatch(text, /yürürlük|KVKK'ya uygun|uyumlu/i);
    });
  }
  test('bilinmeyen belge null; alt bilgi yalnız içeriği olan sayfalara bağlanır', () => {
    assert.equal(findKarayPublicLegal('yok'), null);
    assert.deepEqual(KARAY_LEGAL_LINKS.map((l) => l.slug), ['kvkk', 'gizlilik', 'cerez-politikasi', 'basvuru', 'kunye']);
  });
  test('formsuzluk cümlesi anahtarla birlikte değişir', () => {
    assert.match(read('src/modules/karay/legal-public.ts'), /const form = KARAY_LEADS_OPEN\s*\? \[\]/);
    assert.ok(findKarayPublicLegal('kvkk').sections.some((s) => /form yok/.test(s.body)));
  });
  test('çerez adları koddakiyle aynı', () => {
    const t = findKarayPublicLegal('cerez-politikasi').sections.map((s) => s.body).join(' ');
    const session = read('src/platform/auth/session.ts');
    for (const [name, src] of [['eg:consent', read('src/components/common/cookie-consent.tsx')], ['eg_scope', session], ['eg_active_org', session]]) {
      assert.ok(t.includes(name), name);
      assert.ok(src.includes(`'${name}'`), name);
    }
  });
});

test('KYD-06 çalışma metni istemciye girmez', () => {
  const walk = (d) => readdirSync(new URL(d, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`]));
  const users = walk('src/').filter((f) => /\.tsx?$/.test(f) && /@\/modules\/karay\/legal(-public)?'/.test(read(f)));
  assert.deepEqual(users.sort(), ['src/app/karay/yasal/[slug]/page.tsx', 'src/components/karay/karay-footer.tsx', 'src/modules/karay/legal-public.ts']);
  for (const f of users) assert.doesNotMatch(read(f), /^'use client'/m, f);
  assert.doesNotMatch(read('src/app/karay/yasal/[slug]/page.tsx'), /findKarayLegal\(/);
});
