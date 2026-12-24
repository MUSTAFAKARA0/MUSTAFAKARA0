/**
 * Dil paketleri K1 ve B4: platform konsolunun bütün ekranları. Dil seçimi yalnız konsolu etkiler.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { trCevirici } from '@/i18n/cekirdek';
import { EN } from '@/i18n/en';
import { planAdi } from '@/i18n/konsol-plan';
import { konsolYoluCevrildi } from '@/i18n/konsol-yollari';
import * as listeler from '@/i18n/panel-moduller';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { SAHIP_DAVETI } from '@/i18n/tr/konsol/sahip-daveti';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { RANDEVU_FORMU } from '@/i18n/tr/panel/randevu-formu';
import { UYE_FORMU } from '@/i18n/tr/panel/uye-formu';
import { extensionError } from '@/modules/billing/manual-extension';
import { planChangeWarning } from '@/modules/billing/plan-change';
import { termPolicy, termRule } from '@/modules/billing/term-rules';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import { SITE_BILGISI } from '@/i18n/tr/konsol/site-bilgisi';
import { TASARIM_SUZGECI } from '@/i18n/tr/konsol/tasarim-suzgeci';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { resultText } from '@/components/site-editor/family-catalog-logic';
import { AUDIT_CATEGORIES, auditCategories, describeAudit } from '@/modules/audit/labels';
import { ALAN_ADI_ISLEM } from '@/i18n/tr/panel/alan-adi-islem';
import { DOMAIN_INPUT_MESSAGES } from '@/modules/domains/hostname';
import { customerStatus, parseOnboardingFlags } from '@/modules/platform/customer-status';
import { orgSchema, orgSemasi } from '@/modules/platform/org-schema';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { SEGMENTS } from '@/site-factory/catalog-segments';
import { DESIGN_FAMILIES, SURFACE_PART_LABELS } from '@/site-factory/families';
import { FIXED_SLOT_LABELS, VARIANT_LABELS } from '@/site-factory/labels';
import { siteBilgiSemasi } from '@/site-factory/site-info';
import { SITE_TYPES } from '@/site-factory/site-types';
import { PALETTES } from '@/theme-engine/palettes';
import { THEMES } from '@/theme-engine/themes';

const KOK = new URL('../../', import.meta.url);
const read = (f) => readFileSync(new URL(f, KOK), 'utf8');
const en = (m) => ceviriciSunucu(m, 'en');
const TURKCE = /[çğıöşüÇĞİÖŞÜ]/;
const sayfalar = readdirSync(new URL('src/app/platform', KOK), { recursive: true }).filter((f) => /(^|\/)page\.tsx$/.test(f)).map((f) => ({ f: `src/app/platform/${f}`, yol: `/platform/${f.replace(/\(konsol\)\/?/, '').replace(/\/?page\.tsx$/, '')}`.replace(/\/$/, '') }));

describe('I18N-K ekran sınırı', () => {
  test('her konsol ekranı dili metin okumadan önce uygular (yarım ekran yok)', () => {
    assert.ok(sayfalar.length > 25);
    for (const { f, yol } of sayfalar) {
      const k = read(f);
      const govde = k.slice(k.indexOf('export default'));
      const dil = govde.indexOf('await konsolDili()');
      const metin = govde.search(/\b(getT|getFormat)\(/);
      assert.ok(dil > 0 && (metin < 0 || dil < metin), yol);
      assert.ok(konsolYoluCevrildi(yol.replace('[id]', '00000000-0000-4000-8000-000000000001')), yol);
    }
  });
  test('yalnız konsol adresi konsol dilini kullanır', () => {
    for (const y of ['/admin', '/platformx', '/platform//x.test', '/platform/../admin', '/', '', null]) assert.equal(konsolYoluCevrildi(y), false, String(y));
    for (const y of ['/platform', '/platform/', '/platform/organizasyonlar/00000000-0000-4000-8000-000000000001']) assert.equal(konsolYoluCevrildi(y), true, y);
  });
  test('sunucu eylemi dili istemciden almaz: işlemin yapıldığı ekrandan bulur, bilinmezse Türkçe', () => {
    const s = read('src/platform/auth/panel-dili.ts');
    assert.match(s, /konsolYoluCevrildi\(new URL\(ekran\)\.pathname\) \? secim\(KONSOL_CEREZI\) : 'tr'/);
    assert.match(s, /const dil = \(await konsolEylemDili\(\)\) \?\? \(await secim\(CEREZLER\)\);/);
  });
  test('kapalıyken: seçici çizilmez, uç 404, sağlayıcı eklenmez', () => {
    assert.match(read('src/platform/auth/panel-dili.ts'), /konsolSecimi = cache\(async \(\): Promise<Locale> => \(panelDiliAcik\(\) \? /);
    assert.match(read('src/app/platform/dil/route.ts'), /POST\(request: Request\) \{\n\s+if \(!panelDiliAcik\(\)\) return new NextResponse\(null, \{ status: 404 \}\);\n\s+if \(!isSameOrigin\(request\)\)/);
    assert.match(read('src/app/platform/(konsol)/layout.tsx'), /dilSecimi=\{panelDiliAcik\(\)\}/);
    assert.match(read('src/components/platform/konsol-kabugu.tsx'), /\{dilSecimi && konsolYoluCevrildi\(yol\) && <KonsolDilSecimi /);
    assert.match(read('src/components/panel/platform-auth-card.tsx'), /\{dilDonusu && panelDiliAcik\(\) && <KonsolDilSecimi /);
    assert.match(read('src/app/platform/layout.tsx'), /dil === 'tr' \? undefined : /);
  });
  test('seçici: düz form, 44 px, diller kendi adıyla ve seçili olan bildirilir', () => {
    const s = read('src/components/panel/konsol-dil-secimi.tsx');
    assert.match(s, /<form method="post" action="\/platform\/dil"/);
    assert.match(s, /min-h-11 min-w-11/);
    assert.match(s, /lang=\{dil\}\s+aria-pressed=\{dil === t\.locale\}/);
  });
});

describe('I18N-K istemci sözlükleri', () => {
  test('çevrilmiş ekrandan ulaşılan istemci bileşenlerinin bütün modülleri verilir', () => {
    const dosya = (s) => [`src/${s}.ts`, `src/${s}.tsx`, `src/${s}/index.ts`, `src/${s}/index.tsx`].find((f) => existsSync(new URL(f, KOK)));
    const icerik = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    const gez = (kok) => {
      const g = new Map();
      const git = (f, ist) => {
        const i = ist || /^'use client';/m.test(read(f));
        if (/^'use server';/m.test(read(f)) || g.get(f) === true || g.get(f) === i) return;
        g.set(f, i);
        for (const m of icerik(f).matchAll(/(?:^|\n)(?:import|export)(?! type)[^;]*?from ['"](?:@\/|#(?=i18n\/))([^'"]+)['"]/g)) if (dosya(m[1])) git(dosya(m[1]), i);
      };
      git(kok, false);
      return g;
    };
    const kabuk = listeler.KONSOL_KABUK_MODULLERI.map((m) => m.ad);
    const eksik = [...sayfalar.map((s) => s.f), 'src/app/platform/(konsol)/siteler/[id]/layout.tsx', 'src/app/platform/layout.tsx', 'src/app/platform/(konsol)/layout.tsx', 'src/app/platform/(konsol)/error.tsx'].flatMap((s) => {
      const g = gez(s);
      const verilen = new Set([...kabuk, ...[...g.keys()].flatMap((f) => [...icerik(f).matchAll(/<PanelSozluk moduller=\{(\w+)\}/g)].flatMap((m) => listeler[m[1]].map((x) => x.ad)))]);
      return [...g].filter(([f, i]) => i && !f.startsWith('src/i18n/') && /\b(useT|getT)\(/.test(icerik(f)))
        .flatMap(([f]) => [...icerik(f).matchAll(/from '(?:@\/|#)i18n\/tr\/([\w/-]+)'/g)].map((m) => m[1]).filter((ad) => !verilen.has(ad) && ad !== 'site/cerez').map((ad) => `${s} › ${f} › ${ad}`));
    });
    assert.deepEqual(eksik, []);
  });
});

describe('I18N-K metinler', () => {
  test('karşılık sözlüklerinin Türkçesi kaynağıyla aynı ve eksiksiz', () => {
    const o = {};
    for (const t of SITE_TYPES) Object.assign(o, { [`tip.${t.id}.ad`]: t.name, [`tip.${t.id}.aciklama`]: t.description });
    for (const f of DESIGN_FAMILIES) Object.assign(o, { [`aile.${f.id}.ad`]: f.name, [`aile.${f.id}.aciklama`]: f.description, [`aile.${f.id}.kime`]: f.audience });
    for (const t of Object.values(THEMES)) o[`tema.${t.id}`] = t.name;
    for (const p of PALETTES) o[`palet.${p.id}`] = p.name;
    for (const [g, m] of Object.entries(VARIANT_LABELS)) for (const [k, v] of Object.entries(m)) o[`secenek.${g}.${k}`] = v;
    for (const [k, a, v] of FIXED_SLOT_LABELS) Object.assign(o, { [`parca.${k}.ad`]: a, [`parca.${k}.deger`]: v });
    for (const [g, m] of Object.entries(SURFACE_PART_LABELS)) for (const [k, v] of Object.entries(m)) o[`yuzey.${g}.${k}`] = v;
    assert.deepEqual({ ...TASARIM.tr }, o);
    for (const s of SEGMENTS) assert.equal(TASARIM_SUZGECI.tr[`bolum.${s.id}`], s.label);
    for (const [k, v] of Object.entries(DOMAIN_INPUT_MESSAGES)) assert.equal(OFIS_ISLEM.tr[`alanAdi.${k}`], v);
    assert.match(read('src/modules/domains/service.ts'), /const DB_MESSAGES: Record<string, Ileti> = iletiHaritasi\(ALAN_ADI_ISLEM, 'hata'\);/);
    for (const k of ['domain_taken', 'domain_exists', 'domain_limit']) assert.equal(ALAN_ADI_ISLEM.tr[`hata.${k}`], OFIS_ISLEM.tr[`alanAdi.${k}`], k);
    assert.equal(SITE_BILGISI.tr.baglanti, 'Bağlantı https:// ile başlayan geçerli bir adres olmalıdır; boşluk, tırnak ve < > \\ işaretleri kullanılamaz.');
    assert.equal(KONSOL_KABUK.tr.konsolAdi, PLATFORM_BRAND.consoleName);
  });
  test('müşteri durumu: kod ve ton iki dilde aynı, sorunlar çevrilir', () => {
    const girdi = { orgStatus: 'active', ownerPending: true, hasOwner: false, invitationStatus: 'expired', subscriptionStatus: null, trialEndsAt: null, domainsWaiting: 1, domainWaitingSince: '2026-01-01T00:00:00Z', flags: parseOnboardingFlags({ live: true }) };
    const [tr, ing] = [customerStatus(girdi), customerStatus(girdi, undefined, en(KONSOL_DURUM))];
    assert.deepEqual([ing.key, ing.tone, ing.issues.length], [tr.key, tr.tone, tr.issues.length]);
    assert.equal(tr.label, 'Dikkat');
    assert.doesNotMatch(ing.label + ing.issues.join(), TURKCE);
  });
  test('form şemaları: aynı kural, iki dilde ileti', () => {
    const bos = { name: '', slug: 'admin', prefix: '1', plan: '', owner_email: 'x', owner_name: '' };
    const [a, b] = [orgSchema.safeParse(bos).error.issues, orgSemasi(en(OFIS_ISLEM)).safeParse(bos).error.issues];
    assert.deepEqual(b.map((i) => i.path), a.map((i) => i.path));
    assert.ok(a.some((i) => i.message === 'Bu kısa ad sistem tarafından kullanılıyor.'));
    for (const i of b) assert.doesNotMatch(i.message, TURKCE);
    const s = siteBilgiSemasi(en(SITE_BILGISI)).safeParse({ siteName: 'x', phone: 'a', email: 'a', social: { x: 'a' } }).error.issues;
    assert.equal(s.length, 4);
    for (const i of s) assert.doesNotMatch(i.message, TURKCE);
  });
  test('paket adı: hazır paketler çevrilir, konsoldan değiştirilen ad ve Türkçe aynen kalır; ürün tanımı tek kaynakla aynı', () => {
    const [tr, ing] = [trCevirici(KONSOL_KABUK), en(KONSOL_KABUK)];
    const p = { id: 'kurumsal', name: 'Kurumsal' };
    assert.deepEqual([planAdi(tr, p), planAdi(ing, p), planAdi(ing, { ...p, name: 'Altın' }), planAdi(ing, { id: 'ozel', name: 'Özel' })], ['Kurumsal', 'Enterprise', 'Altın', 'Özel']);
    for (const id of ['baslangic', 'profesyonel', 'kurumsal']) assert.equal(ing(`plan.${id}`), en({ ad: 'panel/denetim', tr: EN['panel/denetim'] })(`plan.${id}`), 'işlem kaydıyla aynı ad');
    assert.equal(KONSOL_KABUK.tr.urun, PLATFORM_BRAND.product);
  });
  test('süzgeç sayacı', () => {
    const t = en(TASARIM_SUZGECI);
    assert.deepEqual([resultText(18, 5), resultText(18, 5, t), resultText(1, 1, t), resultText(18, 0, t)], ["18 aileden 5'i gösteriliyor", 'Showing 5 of 18 families', 'Showing 1 family', 'No matching families']);
  });
  test('işlem kaydı: her eylem İngilizcede de anlatılır; hedef adı aynen kalır', () => {
    const kodlar = [...read('src/modules/audit/labels.ts').matchAll(/case '([\w.]+)':/g)].map((m) => m[1]);
    assert.ok(kodlar.length > 90);
    for (const action of kodlar) {
      const d = describeAudit({ action, actor_label: null, target_type: null, target_label: 'Kuzey-1', metadata: { fields: ['price', 'title'], role: 'owner', from: 'active', to: 'suspended', status: 'active', plan: 'kurumsal', version: 2 } }, en);
      assert.doesNotMatch(`${d.text} ${d.detail ?? ''}`, TURKCE, action);
      assert.notEqual(d.text, action);
    }
    assert.equal(describeAudit({ action: 'property.updated', target_label: 'KD-1', metadata: { fields: ['price'] } }, en).detail, 'Fields changed: price');
    const ing = auditCategories(en({ ad: 'panel/denetim', tr: EN['panel/denetim'] }));
    for (const [k, c] of Object.entries(AUDIT_CATEGORIES)) assert.deepEqual(ing[k].prefixes, c.prefixes, k);
  });
});

describe('B4 konsolun kalan ekranları', () => {
  test('abonelik kuralları: süre, sayı ve koşul iki dilde de yazılı', () => {
    const t = en(ABONELIK_KURALI);
    const p = (enforced) => termPolicy(enforced === null ? null : { enforced, paid_grace_days: 5, site_suspend_after_days: 21 });
    assert.match(termRule('paid', p(true), t), /^Once the end date passes, a 5-day grace period.*restricted.*closes 21 days after the end date\. No data is deleted\.$/);
    assert.match(termRule('trial', p(true), t), /no grace period.*21 days/);
    assert.match(termRule('trial', p(false), t), /currently off/);
    assert.match(termRule('paid', p(null), t), /^If subscription restrictions are on.*If they are off, only a warning appears\.$/);
    const now = new Date('2026-12-24T09:00:00Z');
    const sub = { status: 'active', trialEndsAt: null, renewalAt: '2027-02-01T20:59:59Z' };
    assert.match(planChangeWarning(sub, 'active', new Date('2027-01-05T20:59:59Z'), now, t), /5 January 2027.*period ends 1 February 2027.*loses its remaining days/);
    assert.match(planChangeWarning(sub, 'trialing', null, now, t), /14-day trial starting today\. The current period end \(1 February 2027\) will be removed\./);
    assert.equal(extensionError(new Date('2029-01-01T00:00:00Z'), null, now, t), 'The period end can be at most 400 days ahead.');
  });
  test('iptal pencereleri: İngilizcede vazgeç düğmesi "Cancel" değil, Türkçesi ortak düğmeyle aynı', () => {
    for (const [m, k, keep, file, cancel] of [
      [RANDEVU_FORMU, 'iptalVazgec', 'Keep appointment', 'src/components/admin/crm/appointment-actions.tsx', /cancelLabel: t\('iptalVazgec'\)/],
      [UYE_FORMU, 'davetVazgec', 'Keep invitation', 'src/components/admin/users/member-controls.tsx', /cancelLabel=\{t\('davetVazgec'\)\}/],
      [SAHIP_DAVETI, 'iptalVazgec', 'Keep invitation', 'src/components/platform/owner-invitation.tsx', /cancelLabel: t\('iptalVazgec'\)/],
    ]) {
      assert.equal(m.tr[k], ARAYUZ.tr.vazgec);
      assert.equal(en(m)(k), keep);
      assert.match(read(file), cancel);
    }
    assert.match(read('src/components/panel/action-controls.tsx'), /cancelLabel=\{confirm\.cancelLabel\}/);
  });
  test('denetim kaydındaki hazır etiketler çevrilir, tanınmayan etiket ve Türkçe çıktı aynı kalır', () => {
    const kayit = (action, target_label) => ({ action, target_label, metadata: {} });
    assert.equal(describeAudit(kayit('site.published', 'Sürüm 3'), en).text, 'Published website changes (Version 3)');
    assert.equal(describeAudit(kayit('site.published', 'Sürüm 3')).text, 'Web sitesi değişikliklerini yayınladı (Sürüm 3)');
    assert.match(describeAudit(kayit('site.branding_uploaded', 'Mobil logo (taslak)'), en).text, /“Mobile logo”/);
    assert.match(describeAudit(kayit('site.branding_uploaded', 'Mobil logo (taslak)')).text, /“Mobil logo \(taslak\)”/);
    assert.match(describeAudit(kayit('site.branding_uploaded', 'Özel (taslak)'), en).text, /“Özel”/);
  });
});
