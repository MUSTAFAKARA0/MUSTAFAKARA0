/**
 * M-01 · Ofis sosyal bağlantıları yalnız http(s) (render + sunucu + bekleyen veritabanı kuralı).
 *
 *  SUU-01  safeExternalHref: javascript:, data:, vbscript:, şemasız, // ile başlayan, denetim karakterli değer → null
 *  SUU-02  safeExternalHref: geçerli http(s) adresi aynen döner
 *  SUU-03  Ziyaretçiye basılan her sosyal bağlantı (iki alt bilgi, JSON-LD sameAs, KARAY profili) yardımcıdan geçer
 *  SUU-04  saveBrandFields: değişen sosyal bağlantı http(s) değilse veritabanına gitmez; canlıdaki eski değer aynen gelirse dokunulmaz
 *  SUU-05  Bekleyen migration: tetikleyici altı sütun, yalnız değişen değer, izin listesi 01 / 04 / pending'de aynı
 *  SUU-06  Veritabanı hatası kullanıcıya açıklanır
 *  SUU-07  Yazı metnindeki bağlantı denetimi: site içi, dış, posta ve telefon bağlantısı çalışır; bozuk bağlantı düz metin kalır
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { safeExternalHref, SOCIAL_URL_FIELDS } from '@/lib/safe-url';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const ORG = '22222222-2222-4222-8222-222222222222';

const BAD = [
  'javascript:alert(1)',
  'JaVaScRiPt:alert(document.domain)',
  ' javascript:alert(1)',
  '\tjavascript:alert(1)',
  'java\nscript:alert(1)',
  'javascript://example.com/%0aalert(1)',
  'data:text/html,<script>alert(1)</script>',
  'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
  'vbscript:msgbox(1)',
  'file:///etc/passwd',
  'ftp://example.com/x',
  'mailto:a@example.com',
  'tel:+905550000000',
  '//evil.example/x',
  '/ic-sayfa',
  'instagram.com/ofis',
  'https://',
  'https:///yol',
  'https://a b.com',
  'https://example.com/"onmouseover="alert(1)',
  "https://example.com/'x",
  'https://example.com/<script>',
  'https://example.com\\@evil.example',
  'https://example.com/\u0000',
  'https://example.com/\u0085',
  'https://example.com/\u00a0x',
  'https://example.com/\u2028x',
  '',
  '   ',
  null,
  undefined,
  42,
  {},
];
const GOOD = ['https://instagram.com/ofis', 'http://facebook.com/ofis', 'HTTPS://X.COM/ofis?a=1#b', 'https://www.youtube.com/@ofis', 'https://tr.linkedin.com/company/ofis/'];

describe('SUU-01/02 güvenli dış bağlantı', () => {
  test('zararlı ya da geçersiz şema bağlantı olmaz (null)', () => {
    for (const v of BAD) assert.equal(safeExternalHref(v), null, JSON.stringify(v));
  });
  test('geçerli http(s) adresi döner (baştaki / sondaki boşluk kırpılır)', () => {
    for (const v of GOOD) assert.equal(safeExternalHref(v), v);
    assert.equal(safeExternalHref('  https://instagram.com/ofis  '), 'https://instagram.com/ofis');
  });
  test('sütun listesi veritabanı tetikleyicisiyle aynı', () => {
    const pending = read('supabase/pending/20270614000002_social_url_scheme.sql');
    const arr = pending.match(/foreach k in array array\[([^\]]+)\]/)[1].split(',').map((s) => s.trim().replace(/'/g, ''));
    assert.deepEqual(arr, [...SOCIAL_URL_FIELDS]);
    const of = pending.match(/before insert or update of ([^\n]+)\n/)[1].split(',').map((s) => s.trim());
    assert.deepEqual(of, [...SOCIAL_URL_FIELDS]);
  });
});

describe('SUU-03 render katmanı', () => {
  test('iki alt bilgi bileşeni sosyal bağlantıyı yalnız safeExternalHref ile basar', () => {
    for (const f of ['src/components/patterns/footer/parts.tsx', 'src/components/layout/site-footer.tsx']) {
      const src = read(f);
      assert.match(src, /import \{ safeExternalHref \} from '@\/lib\/safe-url';/, f);
      assert.match(src, /\.map\(\(x\) => \(\{ \.\.\.x, href: safeExternalHref\(x\.href\) \}\)\)\s*\.filter\(/, f);
    }
  });
  test('JSON-LD sameAs ve KARAY profil bağlantıları da süzülür', () => {
    assert.match(read('src/modules/seo/jsonld.ts'), /\]\.map\(safeExternalHref\)\.filter/);
    assert.match(read('src/modules/karay/profile.ts'), /href: safeExternalHref\(href\)/);
  });
  test('sosyal sütun bu dosyalar dışında href olarak basılmaz', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const walk = (d) => readdirSync(d).flatMap((n) => (statSync(`${d}/${n}`).isDirectory() ? walk(`${d}/${n}`) : [`${d}/${n}`]));
    const hits = walk(`${root}src`)
      .filter((f) => /\.tsx$/.test(f))
      .filter((f) => /href=\{[^}]*(instagram|facebook|x|youtube|linkedin|tiktok)_url/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(hits, []);
  });
});

describe('SUU-04 sunucu doğrulaması (saveBrandFields)', () => {
  const LIVE = { organization_id: ORG, display_name: 'Canlı Ofis', instagram_url: 'instagram.com/eski-sema', primary_color: '#112233', accent_color: '#445566' };
  const fakeDb = (stored = {}) => {
    const calls = [];
    return {
      calls,
      rpc(name, args) {
        calls.push({ name, args });
        return Promise.resolve({ data: '2026-12-22T10:00:00+00:00', error: null });
      },
      from(table) {
        const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data: table === 'site_configs' ? { draft: { brand: stored } } : LIVE, error: null }) };
        return q;
      },
    };
  };
  test('her sosyal alanda zararlı şema reddedilir, veritabanına istek gitmez', async () => {
    const service = await import('@/site-editor/service');
    for (const field of SOCIAL_URL_FIELDS) {
      for (const v of ['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example', 'JAVASCRIPT:x']) {
        const db = fakeDb();
        await assert.rejects(() => service.saveBrandFields(db, ORG, { [field]: v }), (e) => e.code === 'social_url_invalid', `${field}=${v}`);
        assert.equal(db.calls.length, 0, `${field}=${v}: RPC çağrılmamalı`);
      }
    }
  });
  test('geçerli https ve boşaltma kaydedilir; canlıdaki eski değer aynen gelirse engel olmaz', async () => {
    const service = await import('@/site-editor/service');
    let db = fakeDb();
    await service.saveBrandFields(db, ORG, { facebook_url: 'https://facebook.com/ofis', x_url: '' });
    assert.deepEqual(db.calls[0].args.p_value, { facebook_url: 'https://facebook.com/ofis' }, 'boş = canlıdaki boş değer');
    db = fakeDb();
    await service.saveBrandFields(db, ORG, { instagram_url: '' });
    assert.deepEqual(db.calls[0].args.p_value, { instagram_url: '' }, 'eski değeri boşaltmak serbest');
    db = fakeDb();
    await service.saveBrandFields(db, ORG, { instagram_url: LIVE.instagram_url, display_name: 'Yeni Ad' });
    assert.deepEqual(db.calls[0].args.p_value, { display_name: 'Yeni Ad' });
  });
  test('baştaki / sondaki boşluk kırpılarak saklanır (veritabanı kuralı boşluğu kabul etmez)', async () => {
    const service = await import('@/site-editor/service');
    const db = fakeDb();
    await service.saveBrandFields(db, ORG, { linkedin_url: '  https://linkedin.com/company/ofis \n' });
    assert.deepEqual(db.calls[0].args.p_value, { linkedin_url: 'https://linkedin.com/company/ofis' });
  });
  test('taslakta önceden duran zararlı değer (doğrudan RPC ile yazılmış) başka alan kaydedilirken de reddedilir', async () => {
    const service = await import('@/site-editor/service');
    const db = fakeDb({ tiktok_url: 'javascript:alert(1)' });
    await assert.rejects(() => service.saveBrandFields(db, ORG, { display_name: 'Yeni Ad' }), (e) => e.code === 'social_url_invalid');
    assert.equal(db.calls.length, 0);
    // Kullanıcı bağlantıyı düzeltirse kayıt sürer
    const fixed = fakeDb({ tiktok_url: 'javascript:alert(1)' });
    await service.saveBrandFields(fixed, ORG, { display_name: 'Yeni Ad', tiktok_url: 'https://tiktok.com/@ofis' });
    assert.deepEqual(fixed.calls[0].args.p_value, { display_name: 'Yeni Ad', tiktok_url: 'https://tiktok.com/@ofis' });
  });
});

describe('SUU-05 bekleyen migration', () => {
  const pending = read('supabase/pending/20270614000002_social_url_scheme.sql');
  const rx = pending.match(/!~\* ('\^https\?:\/\/.*?\$')/)[1];
  test('tetikleyici yalnız yeni / değişen değeri sınar; NULL ve boş serbest; definer, istemciye kapalı', () => {
    assert.match(pending, /v_new is not null and v_new <> '' and v_new is distinct from v_old/);
    assert.match(pending, /v_old := case when tg_op = 'UPDATE' then to_jsonb\(old\) ->> k else null end;/);
    assert.match(pending, /raise exception 'social_url_invalid' using errcode = '23514'/);
    assert.match(pending, /security definer\nset search_path = ''/);
    assert.match(pending, /revoke all on function public\.organization_settings_social_url_guard\(\) from public, anon, authenticated, service_role;/);
    assert.doesNotMatch(pending.replace(/^--.*$/gm, ''), /\b(update|delete)\s+public\.organization_settings\b|not valid|validate constraint/i, 'mevcut veri değişmez');
  });
  test('izin listesi yalnız http(s); 01, 02, 03 ve 04 aynı düzenli ifadeyi kullanır', () => {
    assert.ok(rx.startsWith("'^https?://"));
    for (const f of ['01_preflight.sql', '02_save_state.sql', '03_apply.sql', '04_postflight.sql']) {
      assert.ok(read(`supabase/ops/social_url_scheme/${f}`).includes(rx), f);
    }
  });
  test('01 kurala uymayan mevcut değerleri yalnız SAYAR (içerik yazdırılmaz)', () => {
    const pre = read('supabase/ops/social_url_scheme/01_preflight.sql');
    assert.match(pre, /select count\(\*\) from public\.organization_settings s where exists/);
    assert.doesNotMatch(pre.replace(/'(?:[^']|'')*'/g, "''"), /string_agg|organization_id::text|s\.instagram_url \|\||array_agg/);
  });
});

describe('SUU-06 hata iletisi', () => {
  test('social_url_invalid kullanıcıya açıklanır', async () => {
    const { mapDbError } = await import('@/platform/actions');
    assert.match(mapDbError({ message: 'social_url_invalid', code: '23514' }), /https:\/\/ ile başlayan/);
    // Düzeltmenin yapıldığı bütün formlar yalnız https kabul eder: http:// önerilirse form yeniden reddeder
    assert.doesNotMatch(mapDbError({ message: 'social_url_invalid', code: '23514' }), /http:\/\//);
  });
});

describe('SUU-07 · yazı metnindeki bağlantı denetimi', () => {
  // Çizim modülü (.tsx) Node'da yüklenmez: derlenip çağrılır, dönen öğe ağacındaki bağlantılar okunur
  const js = ts.transpileModule(read('src/modules/content/markdown.tsx'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const element = (type, props) => ({ type, props });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, (id) => (id === 'react/jsx-runtime' ? { jsx: element, jsxs: element, Fragment: 'fragment' } : id === 'react' ? { Fragment: 'fragment' } : {}));
  const parts = (href) => {
    const all = [];
    const walk = (n) => (Array.isArray(n) ? n.forEach(walk) : n && typeof n === 'object' ? (all.push(n), walk(n.props?.children)) : typeof n === 'string' && all.push(n));
    walk(mod.exports.Markdown({ source: `Bakınız [yazı](${href}) devamı` }));
    return { links: all.filter((n) => n.type === 'a').map((n) => n.props), text: all.filter((n) => typeof n === 'string').join('') };
  };
  test('kabul edilen bağlantılar', () => {
    for (const href of ['/', '/satilik', '/blog/ilk-yazi?x=1#bolum', '#bolum', 'mailto:ofis@example.com', 'tel:+903120000000']) assert.deepEqual(parts(href).links.map((l) => [l.href, l.target]), [[href, undefined]], href);
    for (const href of ['https://example.com/a', 'http://example.com']) assert.deepEqual(parts(href).links.map((l) => [l.href, l.target, l.rel]), [[href, '_blank', 'noopener noreferrer']], href);
  });
  test('bozuk bağlantı bağlantı olmaz, yazısı kalır', () => {
    for (const href of ['//example.com', '/\\example.com', '/\\/example.com', '\\\\example.com', '\\/example.com', 'javascript:x', 'data:text/html,x', 'satilik']) {
      const { links, text } = parts(href);
      assert.deepEqual(links, [], href);
      assert.equal(text, 'Bakınız yazı devamı', href);
    }
  });
});
