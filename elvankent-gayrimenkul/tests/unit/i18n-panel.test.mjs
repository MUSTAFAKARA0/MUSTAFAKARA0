/**
 * Dil paketi P1: panel dili. Kullanıcıya özeldir, ofis sitesinden bağımsızdır; PANEL_DIL kapalıyken hiçbir izi yoktur.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { EN } from '@/i18n/en';
import { girisYapti, giristeSecildi, kisiSecti, panelCerezDili, panelCereziCoz, panelCereziYaz, panelDiliAcik } from '@/i18n/panel-cerez';
import * as listeler from '@/i18n/panel-moduller';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { ABONELIK_SERIDI } from '@/i18n/tr/panel/abonelik';
import { EYLEM } from '@/i18n/tr/panel/eylem';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { PANEL_MENU } from '@/i18n/tr/panel/menu';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { YETKILER } from '@/i18n/tr/panel/yetkiler';
import { filterNav } from '@/components/admin/nav-config';
import { subscriptionStrip } from '@/modules/billing/subscription-strip';
import { ActionError, ForbiddenError, mapDbError, runAction, toActionFailure, UnauthenticatedError } from '@/platform/actions';
import { PERMISSIONS, ROLES } from '@/platform/auth/permissions';
import { FEATURE_KEYS } from '@/platform/features/catalog';

const KOK = new URL('../../', import.meta.url);
const read = (f) => readFileSync(new URL(f, KOK), 'utf8');
const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const [A, B] = ['a'.repeat(12), 'b'.repeat(12)];

describe('I18N-P çerez: kişiye özel seçim', () => {
  test('boş, bozuk ve bilinmeyen değer Türkçedir', () => {
    for (const v of [undefined, '', 'en', 'g-de', 'g-EN', '../../x', `${A}-xx`, 'x'.repeat(5000)]) for (const k of [null, A]) assert.equal(panelCerezDili(panelCereziCoz(v), k), 'tr', String(v).slice(0, 20));
  });
  test('ortak bilgisayarda bir danışmanın seçimi ötekine ve giriş sayfasına geçmez', () => {
    const c = panelCereziCoz(panelCereziYaz(kisiSecti(panelCereziCoz(''), A, 'en')));
    assert.deepEqual([panelCerezDili(c, A), panelCerezDili(c, B), panelCerezDili(c, null)], ['en', 'tr', 'tr']);
  });
  test('giriş sayfasındaki seçim bir kez, giriş yapan kişiye bağlanır', () => {
    const giriste = panelCereziCoz(panelCereziYaz(giristeSecildi(panelCereziCoz(''), 'en')));
    assert.deepEqual([panelCerezDili(giriste, null), giriste.yeni], ['en', true]);
    const a = panelCereziCoz(panelCereziYaz(girisYapti(giriste, A, null)));
    assert.deepEqual([panelCerezDili(a, A), a.yeni], ['en', false]);
    assert.equal(panelCerezDili(girisYapti(a, B, null), B), 'tr', 'sonraki kişi kendi dilinde başlar');
    assert.equal(panelCerezDili(girisYapti(a, B, 'en'), B), 'en', 'hesapta kayıtlı dil');
    assert.equal(panelCerezDili(girisYapti(giriste, A, 'tr'), A), 'en', 'girişte yeni seçilen dil kayıtlıdan önce gelir');
  });
  test('değer çerez için güvenli ve sınırlıdır; kişi kimliği düz yazılmaz', () => {
    let c = giristeSecildi(panelCereziCoz(''), 'en');
    for (let i = 0; i < 30; i++) c = kisiSecti(c, i.toString(16).padStart(12, '0'), i % 2 ? 'en' : 'tr');
    const v = panelCereziYaz(c);
    assert.match(v, /^[a-z0-9.-]{1,200}$/);
    assert.equal(panelCereziCoz(v).kisiler.length, 8);
    assert.match(read('src/platform/auth/panel-dili.ts'), /const ozet = \(kullanici: string\) => createHash\('sha256'\)/);
  });
});

describe('I18N-P anahtar: PANEL_DIL kapalıysa panel Türkçedir', () => {
  const eski = process.env.PANEL_DIL;
  afterEach(() => (eski === undefined ? delete process.env.PANEL_DIL : (process.env.PANEL_DIL = eski)));
  test('yalnız tam olarak "1" açar', () => {
    delete process.env.PANEL_DIL;
    assert.equal(panelDiliAcik(), false);
    for (const v of ['', '0', 'true', ' 1']) assert.equal(((process.env.PANEL_DIL = v), panelDiliAcik()), false, v);
    process.env.PANEL_DIL = '1';
    assert.equal(panelDiliAcik(), true);
  });
  test('hiçbir yapılandırmada açık değildir; örnek dosyada yalnız yorumdur', () => {
    for (const f of ['vercel.json', 'next.config.ts', 'package.json']) assert.doesNotMatch(read(f), /PANEL_DIL/, f);
    assert.doesNotMatch(read('.env.example'), /^\s*PANEL_DIL\s*=/m);
    assert.match(read('.env.example'), /^# PANEL_DIL=1$/m);
    const kullanan = readdirSync(new URL('src', KOK), { recursive: true }).filter((f) => /\.tsx?$/.test(f) && /process\.env\.PANEL_DIL/.test(read(`src/${f}`))).sort();
    assert.deepEqual(kullanan, ['i18n/panel-cerez.ts'], 'tek anahtar, tek yer');
  });
  test('kapalıyken: dil okunmaz, seçici çizilmez, uç 404', () => {
    assert.match(read('src/platform/auth/panel-dili.ts'), /panelDili = cache\(async \(\): Promise<Locale> => \{\n\s+if \(!panelDiliAcik\(\)\) return 'tr';/);
    assert.match(read('src/app/admin/(panel)/layout.tsx'), /dilSecimi=\{panelDiliAcik\(\)\}/);
    assert.match(read('src/components/admin/admin-shell.tsx'), /\{dilSecimi && <LanguageItems /);
    assert.match(read('src/components/panel/auth-card.tsx'), /\{dilDonusu && panelDiliAcik\(\) && <PanelDilSecimi /);
    assert.match(read('src/app/admin/dil/route.ts'), /export async function POST\(request: Request\) \{\n\s+if \(!panelDiliAcik\(\)\) return new NextResponse\(null, \{ status: 404 \}\);\n\s+if \(!isSameOrigin\(request\)\)/);
  });
  test('Türkçede sağlayıcı ve sözlük verisi eklenmez', () => {
    assert.match(read('src/app/admin/layout.tsx'), /const sozluk = dil === 'tr' \? undefined : istemciSozlugu\(PANEL_KABUK_MODULLERI\);/);
    assert.match(read('src/components/panel/panel-sozluk.tsx'), /locale === 'tr' \? children : /);
  });
});

describe('I18N-P bağımsızlık: panel dili ile site dili birbirini değiştirmez', () => {
  test('panel çerezi yalnız /admin ve /api/admin, konsolun ayrı çerezi yalnız /platform altında gönderilir; site ve proxy onları okumaz', () => {
    const s = read('src/platform/auth/panel-dili.ts');
    assert.deepEqual([...s.matchAll(/ad: '(\w+)', yol: '([\w/]+)'/g)].map((m) => [m[1], m[2]]), [['eg_panel_dil', '/admin'], ['eg_panel_dil_api', '/api/admin'], ['eg_konsol_dil', '/platform'], ['eg_konsol_dil_api', '/api/platform']]);
    for (const f of ['src/proxy.ts', 'src/site-config/load.ts', 'src/app/t/[tenant]/layout.tsx', 'src/app/karay/layout.tsx']) assert.doesNotMatch(read(f), /panel-dili|panel_dil|konsol_dil/, f);
    assert.doesNotMatch(s, /eg:dil|x-site-locale|languages/);
  });
  test('panel 404 sayfası İngilizce panelde de site adresine dil öneki eklemez', () => {
    assert.match(read('src/app/admin/not-found.tsx'), /link=\{NextLink\}/);
  });
});

describe('I18N-P seçici erişilebilirliği', () => {
  test('diller kendi adıyla, bayraksız; en az 44 px; seçili dil bildirilir; JavaScript gerektirmeyen form', () => {
    const g = read('src/components/panel/dil-secimi.tsx');
    assert.match(g, /<form method="post" action="\/admin\/dil" data-panel-dil>[\s\S]*<div role="group" aria-label=/);
    assert.match(g, /min-h-11 min-w-11/);
    assert.match(g, /lang=\{dil\}\s+aria-pressed=\{dil === t\.locale\}/);
    const k = read('src/components/admin/admin-shell.tsx');
    assert.match(k, /<DropdownMenuRadioGroup value=\{t\.locale\} onValueChange=\{onChoose\} aria-label=/);
    assert.match(read('src/components/ui/dropdown-menu.tsx'), /<Primitive\.RadioItem\s+className=\{cn\(\s+'flex min-h-11 /);
    for (const s of [g, k]) {
      assert.match(s, /\{DIL_ADLARI\[dil\]\.ad\}/);
      assert.doesNotMatch(s, /[\u{1F1E6}-\u{1F1FF}]|[Ff]lag|bayrak/u);
    }
  });
});

describe('I18N-P istemci sözlükleri', () => {
  const kaynak = new Map(readdirSync(new URL('src', KOK), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [`src/${f}`, read(`src/${f}`)]));
  const dosya = (s) => [`src/${s}.ts`, `src/${s}.tsx`, `src/${s}/index.ts`, `src/${s}/index.tsx`].find((f) => kaynak.has(f));
  const icerik = (f) => kaynak.get(f).replace(/\/\*[\s\S]*?\*\//g, '');
  const icindekiler = (f) => [...icerik(f).matchAll(/(?:^|\n)(?:import|export)(?! type)[^;]*?from ['"](?:@\/|#(?=i18n\/))([^'"]+)['"]/g)].map((m) => dosya(m[1])).filter(Boolean);
  const istemciMi = (f) => /^['"]use client['"];/m.test(kaynak.get(f));
  /** Panelde yalnız izin kancası kullanılır (vercel-insights); çerez penceresinin metni panelde çizilmez */
  const CIZILMEYEN = new Set(['src/components/common/cookie-consent.tsx site/cerez']);
  /** Sayfadan ulaşılan dosyalar; istemci sınırından sonrası istemci sayılır */
  function gez(baslangic) {
    const gorulen = new Map();
    const git = (f, istemci) => {
      const i = istemci || istemciMi(f);
      if (/^'use server';/m.test(kaynak.get(f)) || gorulen.get(f) === true || gorulen.get(f) === i) return;
      gorulen.set(f, i);
      icindekiler(f).forEach((x) => git(x, i));
    };
    git(baslangic, false);
    return gorulen;
  }
  const modulleri = (f) => (/\b(useT|getT)\(/.test(icerik(f)) ? [...icerik(f).matchAll(/from ['"](?:@\/|#)i18n\/tr\/([\w/-]+)['"]/g)].map((m) => m[1]) : []);
  const tasinan = JSON.parse(read('src/i18n/tasinan/panel.json')).metin;
  const sayfalar = [...kaynak.keys()].filter((f) => /^src\/app\/admin\/.*(page|layout|error)\.tsx$/.test(f) && tasinan.some((t) => f === t || f.startsWith(`${t}/`)));

  test('taşınan her panel ekranının istemci metinleri kabukta ya da ekranın kendi PanelSozluk listesindedir', () => {
    assert.ok(sayfalar.length >= 13, `sayfa: ${sayfalar.length}`);
    const kabuk = listeler.PANEL_KABUK_MODULLERI.map((m) => m.ad);
    const eksik = sayfalar.flatMap((s) => {
      const g = gez(s);
      const verilen = new Set([...kabuk, ...[...g.keys()].flatMap((f) => [...icerik(f).matchAll(/<PanelSozluk moduller=\{(\w+)\}/g)].flatMap((m) => listeler[m[1]].map((x) => x.ad)))]);
      return [...g].filter(([f, i]) => i && !f.startsWith('src/i18n/')).flatMap(([f]) => modulleri(f).filter((ad) => !verilen.has(ad) && !CIZILMEYEN.has(`${f} ${ad}`)).map((ad) => `${s} › ${f} › ${ad}`));
    });
    assert.deepEqual(eksik, []);
  });
  test('yalnız sunucuda okunan panel sözlükleri tarayıcı paketine girmez', () => {
    const sunucu = ['abonelik', 'abonelik-sayfasi', 'alan-adi-islem', 'ayar-islem', 'ayarlar', 'bildirim', 'bugun', 'ekip-islem', 'eslesmeler', 'eylem', 'fotograf-islem', 'genel-bakis', 'giris-sayfasi', 'gorev-islem', 'gorevler', 'hesabim', 'ilan-islem', 'ilanlar', 'kullanicilar', 'kurulum-listesi', 'menu', 'musteri-eylem', 'musteri-karti', 'musteriler', 'oturum', 'randevular', 'satis', 'satis-islem', 'seckiler', 'site-islem', 'site-yonetimi', 'takvim', 'talep-islem', 'talepler', 'yetkiler'].map((x) => `src/i18n/tr/panel/${x}.ts`);
    for (const f of sunucu) assert.ok(existsSync(new URL(f, KOK)), f);
    const kabuktan = [...kaynak.keys()].filter((f) => /^src\/components\/(admin|panel)\//.test(f) && istemciMi(f) && !/members|member-controls/.test(f));
    const sizan = kabuktan.flatMap((k) => [...gez(k).keys()].filter((f) => sunucu.includes(f)).map((f) => `${k} › ${f}`));
    assert.deepEqual([...new Set(sizan)], []);
  });
});

describe('I18N-P metinler', () => {
  test('menü: adresler, simgeler ve yetki süzgeci iki dilde aynı; İngilizcede Türkçe harf yok', () => {
    const hepsi = () => true;
    const [tr, ing] = [filterNav(hepsi, hepsi), filterNav(hepsi, hepsi, en(PANEL_MENU))];
    const iskelet = (n) => n.map((s) => [s.key, s.items.map((i) => [i.href, i.icon, i.permission, i.feature, i.match, i.children?.map((c) => [c.href, c.permission])])]);
    assert.deepEqual(iskelet(ing), iskelet(tr));
    assert.deepEqual(tr.map((s) => s.title), [undefined, 'Müşteri ilişkileri', 'Web sitesi', 'Yönetim']);
    assert.equal(tr[0].items[0].label, 'Bugün');
    for (const s of ing) for (const x of [s.title ?? '', s.short, ...s.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])]) assert.doesNotMatch(x, TURKCE);
    // Ray düğmesi 64 px: kısa ad tek kısa sözcük
    for (const s of ing) assert.ok(s.short.length <= 8, s.short);
  });
  test('her rol, yetki ve paket özelliği sözlükte', () => {
    for (const r of ROLES) for (const g of ['rol', 'rolAciklama']) assert.ok(EN[ROLLER.ad][`${g}.${r}`], r);
    for (const p of PERMISSIONS) assert.ok(EN[YETKILER.ad][`yetki.${p}`], p);
    for (const f of FEATURE_KEYS) assert.ok(EN[OZELLIKLER.ad][`ozellik.${f}`], f);
  });
  test('veritabanı iletileri: İngilizce karşılık; dil verilmezse Türkçe', () => {
    assert.equal(mapDbError({ message: 'last_owner' }), 'Organizasyonun en az bir aktif sahibi olmalıdır.');
    assert.equal(mapDbError({ message: 'last_owner' }, en(EYLEM)), 'The office must have at least one active owner.');
    assert.equal(mapDbError({ message: 'publish_checklist', details: 'price,photo' }, en(EYLEM)), 'Before you publish, add the following: price, at least one photo.');
    assert.equal(mapDbError({ message: 'subscription_restricted', hint: 'Düzenleme kapalı.' }), 'Düzenleme kapalı.');
    assert.doesNotMatch(mapDbError({ message: 'subscription_restricted', hint: 'Düzenleme kapalı.' }, en(EYLEM)), TURKCE);
    const gecis = { message: 'invalid_status_transition', hint: 'Randevu "cancelled" durumundan "confirmed" durumuna alınamaz.' };
    assert.equal(mapDbError(gecis), gecis.hint);
    assert.equal(mapDbError(gecis, en(EYLEM)), 'This status change is not allowed. Refresh the page and check the current status.');
    assert.equal(mapDbError({ message: 'toString', code: 'x' }), mapDbError({ message: 'baska', code: 'x' }), 'nesne üyeleri kod sayılmaz');
  });
  test('ActionError iletisi: Türkçe message, kullanıcının dilinde sonuç', async () => {
    const e = new ForbiddenError((_, cevir) => cevir(OZELLIKLER)('paketteYok', { ad: 'X' }));
    assert.equal(e.message, 'X özelliği paketinizde bulunmuyor.');
    assert.equal(toActionFailure(e, en).error, 'X is not included in your plan.');
    assert.equal(toActionFailure(new UnauthenticatedError(), en).error, 'Your session has expired. Please sign in again.');
    assert.equal(toActionFailure(new ActionError('Hazır metin'), en).error, 'Hazır metin');
    const r = await runAction(async () => { throw new ForbiddenError(); });
    assert.deepEqual([r.ok, r.error, r.code], [false, 'Bu işlem için yetkiniz yok.', 'forbidden']);
  });
  test('form hatası: genel Zod iletisi çevrilir, şemanın kendi metni aynen kalır', () => {
    const hata = z.object({ ad: z.string().min(3), e: z.email(), n: z.number(), ozel: z.string().min(1, { error: 'Kendi metni' }) }).safeParse({ ad: 'a', e: 'x', ozel: '' }).error;
    assert.deepEqual(toActionFailure(hata).fieldErrors, { ad: ['En az 3 karakter girin.'], e: ['Geçerli bir e-posta adresi girin.'], n: ['Bu alan zorunludur.'], ozel: ['Kendi metni'] });
    const i = toActionFailure(hata, en);
    assert.equal(i.error, 'Please check the highlighted fields.');
    for (const k of ['ad', 'e', 'n']) assert.doesNotMatch(i.fieldErrors[k][0], TURKCE, k);
    assert.deepEqual(i.fieldErrors.ozel, ['Kendi metni']);
  });
  test('abonelik şeridi İngilizce: tarih ve süre korunur', () => {
    const now = new Date('2026-12-24T09:00:00Z');
    const s = subscriptionStrip({ status: 'past_due', trial_ends_at: null, updated_at: '2026-12-20T09:00:00Z' }, { canExport: true, now }, en(ABONELIK_SERIDI));
    assert.match(s.message, /3 more days \(until 27 December 2026\)/);
    assert.doesNotMatch(JSON.stringify(s), TURKCE);
  });
});
