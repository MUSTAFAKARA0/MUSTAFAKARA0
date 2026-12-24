/**
 * PILOT · İlk kurulum ve tek seferlik tasarım seçimi (bekleyen migration I: supabase/pending/20261108000005_org_setup.sql).
 *
 *  SU-01  Durum çözümleme: bozuk / bilinmeyen satır → null (kimse akışa zorlanmaz); adım 0–5'e kırpılır; aile kimliği doğrulanır
 *  SU-02  Yönlendirme: yalnız açık kurulum + ayar yetkisi; tamamlanmış / eski ofis / satır yok → yönlendirme yok
 *  SU-03  Kilit: yalnız setup_completed + onboarding; eski (legacy) ofis ve satırsız ofis kilitlenmez; kilitli kapsam: tema, aile,
 *         palet (colors), yazı tipi (typography), ana/vurgu marka rengi; logo, ad, slogan, iletişim, metin, menü, SEO serbest
 *  SU-09  Palet adımı: aileye uygun paletler (açık ↔ koyu), beyaz liste, sunucuda doğrulama; palet marka rengi olarak yazılır
 *  SU-04  Devam: aday aile yoksa tasarım adımına döner; ön seçim yalnız izinli ailelerden
 *  SU-05  Sunucu sınırları: organizasyon oturumdan; panel düzeni yönlendirir; ofis işlemleri kilidi denetler; konsol akışı
 *  SU-06  Migration: var olan ofisler legacy+tamamlandı; definer + boş search_path; yetkiler; kilit tetikleyicisi; satır kilidi
 *  SU-07  Otomatik davet: açılışta mevcut güvenli davet servisi; yalnız yeni hesap; hata organizasyonu silmez; "sağlayıcı kabul etti" dili
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { SAHIP_DAVETI } from '@/i18n/tr/konsol/sahip-daveti';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { readFileSync } from 'node:fs';
import {
  parseOrgSetup,
  setupRequired,
  shouldRedirectToSetup,
  designLocked,
  isLockedDesignChange,
  sectionTouchesLockedKeys,
  resumeStep,
  initialFamily,
  familyToRecord,
  DESIGN_STEP,
  SETUP_STATES,
  SETUP_STEPS,
  LAST_SETUP_STEP,
  PALETTE_STEP,
  LOCKED_DESIGN_KEYS,
  isLockedBrandColorChange,
} from '../../src/modules/onboarding/setup-state.ts';
import { paletteOptionsFor, isPaletteAllowedForFamily, defaultPaletteFor } from '../../src/modules/onboarding/palette-options.ts';
import { PALETTES, findPalette } from '../../src/theme-engine/palettes.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
const row = (over = {}) => ({ state: 'setup_pending', origin: 'onboarding', step: 0, selected_family: null, completed_at: null, reopened_at: null, ...over });

describe('SU-01 durum çözümleme', () => {
  test('bozuk / bilinmeyen değer null döner', () => {
    for (const raw of [null, undefined, 'x', 42, {}, { state: 'bitti' }, row({ state: 'SETUP_COMPLETED' })]) assert.equal(parseOrgSetup(raw), null);
  });
  test('beş durum tanınır; adım kırpılır; geçersiz aile kimliği atılır', () => {
    assert.deepEqual([...SETUP_STATES], ['setup_pending', 'theme_selection_pending', 'theme_selected', 'setup_completed', 'reopened_by_platform']);
    for (const state of SETUP_STATES) assert.equal(parseOrgSetup(row({ state }))?.state, state);
    assert.equal(parseOrgSetup(row({ step: 99 })).step, LAST_SETUP_STEP);
    assert.equal(parseOrgSetup(row({ step: -3 })).step, 0);
    assert.equal(parseOrgSetup(row({ step: 1.5 })).step, 0);
    assert.equal(parseOrgSetup(row({ selected_family: '../x' })).selectedFamily, null);
    assert.equal(parseOrgSetup(row({ selected_family: 'sinematik-vitrin' })).selectedFamily, 'sinematik-vitrin');
    assert.equal(parseOrgSetup(row({ origin: 'legacy' })).origin, 'legacy');
    assert.equal(parseOrgSetup(row({ origin: '?' })).origin, 'onboarding');
    assert.equal(SETUP_STEPS.length, 6);
    assert.equal(LAST_SETUP_STEP, 5);
    assert.deepEqual(SETUP_STEPS.map((s) => s.label), ['Hoş geldiniz', 'Ofis bilgileri', 'Tasarım', 'Palet', 'Önizleme', 'Tamamla']);
  });
});

describe('SU-02 yönlendirme', () => {
  test('yalnız açık kurulum ve ayar yetkisi yönlenir', () => {
    for (const state of ['setup_pending', 'theme_selection_pending', 'theme_selected', 'reopened_by_platform']) {
      const s = parseOrgSetup(row({ state }));
      assert.equal(setupRequired(s), true, state);
      assert.equal(shouldRedirectToSetup(s, true), true, state);
      assert.equal(shouldRedirectToSetup(s, false), false, `${state}: danışman / görüntüleyici yönlenmez`);
    }
    assert.equal(shouldRedirectToSetup(parseOrgSetup(row({ state: 'setup_completed' })), true), false);
    assert.equal(shouldRedirectToSetup(parseOrgSetup(row({ state: 'setup_completed', origin: 'legacy' })), true), false);
    // Eski şema / satırsız ofis
    assert.equal(shouldRedirectToSetup(null, true), false);
  });
});

describe('SU-03 tasarım kilidi', () => {
  test('yalnız onboarding ile tamamlanmış kurulum kilitlidir', () => {
    assert.equal(designLocked(parseOrgSetup(row({ state: 'setup_completed' }))), true);
    assert.equal(designLocked(parseOrgSetup(row({ state: 'setup_completed', origin: 'legacy' }))), false);
    assert.equal(designLocked(null), false);
    for (const state of ['setup_pending', 'theme_selection_pending', 'theme_selected', 'reopened_by_platform']) assert.equal(designLocked(parseOrgSetup(row({ state }))), false, state);
  });
  test('kapsam veritabanıyla aynı: tema, style.origin.family, colors, typography, ana/vurgu marka rengi; bileşen stili ve diğer bölümler serbest', () => {
    assert.deepEqual([...LOCKED_DESIGN_KEYS], ['theme', 'style.origin.family', 'colors', 'typography', 'brand.primary_color', 'brand.accent_color']);
    const colors = { mode: 'preset', preset: 'premium-gold', scheme: 'light' };
    const typo = { heading: 'manrope' };
    const cur = { draftTheme: 'rezidans', publishedTheme: 'rezidans', draftFamily: 'sinematik-vitrin', publishedFamily: 'sinematik-vitrin', draftColors: colors, publishedColors: colors, draftTypography: typo, publishedTypography: typo };
    assert.equal(isLockedDesignChange('theme', 'klasik', cur), true);
    assert.equal(isLockedDesignChange('theme', 'rezidans', cur), false);
    assert.equal(isLockedDesignChange('style', { origin: { family: 'klasik-guven' } }, cur), true);
    assert.equal(isLockedDesignChange('style', { hero: 'centered' }, cur), true, 'aile kaldırılamaz');
    assert.equal(isLockedDesignChange('style', { hero: 'centered', origin: { family: 'sinematik-vitrin' } }, cur), false);
    // Palet ve yazı tipi: yeni değer reddedilir; aynı değer (anahtar sırası farklı olsa da) serbest
    assert.equal(isLockedDesignChange('colors', { mode: 'preset', preset: 'corporate-navy', scheme: 'light' }, cur), true);
    assert.equal(isLockedDesignChange('colors', { ...colors, scheme: 'dark' }, cur), true);
    assert.equal(isLockedDesignChange('colors', { scheme: 'light', preset: 'premium-gold', mode: 'preset' }, cur), false);
    assert.equal(isLockedDesignChange('typography', { heading: 'inter' }, cur), true);
    assert.equal(isLockedDesignChange('typography', {}, cur), true);
    assert.equal(isLockedDesignChange('typography', { heading: 'manrope' }, cur), false);
    // Yayınla / taslağı geri al: mevcut taslak ya da yayın değeri yazılabilir
    assert.equal(isLockedDesignChange('theme', 'klasik', { ...cur, draftTheme: 'klasik' }), false);
    assert.equal(isLockedDesignChange('colors', { mode: 'brand', scheme: 'light' }, { ...cur, draftColors: { mode: 'brand', scheme: 'light' } }), false);
    // Eksik (null) değer: yalnız null yazımı değişmez sayılır
    assert.equal(isLockedDesignChange('colors', null, { ...cur, draftColors: null, publishedColors: null }), false);
    assert.equal(isLockedDesignChange('colors', colors, { ...cur, draftColors: null, publishedColors: null }), true);
    for (const s of ['brand', 'header', 'navigation', 'home', 'footer', 'pages', 'seo']) {
      assert.equal(sectionTouchesLockedKeys(s), false, s);
      assert.equal(isLockedDesignChange(s, { theme: 'x', primary_color: '#000000' }, cur), false, s);
    }
    for (const s of ['theme', 'style', 'colors', 'typography']) assert.equal(sectionTouchesLockedKeys(s), true, s);
  });
  test('marka ana / vurgu rengi: canlı ya da bekleyen taslak değeri değişiklik değildir; yeni renk kilitli; logo / ad serbest', () => {
    const cur = { livePrimary: '#0e4d45', liveAccent: '#b5813a', draftPrimary: null, draftAccent: null };
    assert.equal(isLockedBrandColorChange({ primary_color: '#0e4d45', accent_color: '#b5813a' }, cur), false);
    assert.equal(isLockedBrandColorChange({ primary_color: '#0E4D45', accent_color: '#B5813A' }, cur), false, 'büyük/küçük harf');
    assert.equal(isLockedBrandColorChange({ primary_color: '#123456', accent_color: '#b5813a' }, cur), true);
    assert.equal(isLockedBrandColorChange({ primary_color: '#0e4d45', accent_color: '#123456' }, cur), true);
    assert.equal(isLockedBrandColorChange({ accent_color: '#b5813a' }, cur), false, 'gönderilmeyen alan değişmez');
    assert.equal(isLockedBrandColorChange({ primary_color: '#123456', accent_color: '#b5813a' }, { ...cur, draftPrimary: '#123456' }), false, 'bekleyen taslak değeri');
    assert.equal(isLockedBrandColorChange({ primary_color: null, accent_color: '#b5813a' }, cur), true);
  });
});

describe('SU-09 palet adımı', () => {
  test('aileye uygun paletler: ailenin paleti ilk; açık aileye yalnız açık, koyu aileye yalnız koyu palet', () => {
    const light = paletteOptionsFor('premium-gold');
    assert.equal(light[0].id, 'premium-gold');
    assert.equal(light[0].isFamilyDefault, true);
    assert.equal(light.filter((o) => o.isFamilyDefault).length, 1);
    assert.ok(light.length > 3);
    assert.ok(light.every((o) => o.scheme === 'light'));
    assert.equal(new Set(light.map((o) => o.id)).size, light.length);
    const dark = paletteOptionsFor('midnight-brass');
    assert.ok(dark.length >= 2);
    assert.ok(dark.every((o) => o.scheme === 'dark'));
    assert.equal(dark[0].id, 'midnight-brass');
    assert.deepEqual(paletteOptionsFor('yok'), []);
    assert.deepEqual(paletteOptionsFor(null), []);
    // Her seçenek beyaz listedeki gerçek paletin ana / vurgu rengini taşır (marka rengi olarak yazılan değer)
    for (const o of [...light, ...dark]) {
      const p = findPalette(o.id);
      assert.ok(p, o.id);
      assert.equal(o.primary, p.tokens.primary);
      assert.equal(o.accent, p.tokens.accent);
      assert.match(o.primary, /^#[0-9a-f]{6}$/);
      assert.match(o.accent, /^#[0-9a-f]{6}$/);
    }
  });
  test('sunucu doğrulaması: bilinmeyen palet ve görünüm düzeni uyuşmazlığı reddedilir; varsayılan ailenin paleti', () => {
    assert.equal(isPaletteAllowedForFamily('corporate-navy', 'premium-gold'), true);
    assert.equal(isPaletteAllowedForFamily('midnight-brass', 'premium-gold'), false, 'açık aileye koyu palet');
    assert.equal(isPaletteAllowedForFamily('premium-gold', 'midnight-brass'), false, 'koyu aileye açık palet');
    assert.equal(isPaletteAllowedForFamily('../x', 'premium-gold'), false);
    assert.equal(isPaletteAllowedForFamily('premium-gold', 'yok'), false);
    assert.equal(defaultPaletteFor('premium-gold'), 'premium-gold');
    assert.equal(defaultPaletteFor('yok'), null);
    assert.ok(PALETTES.length >= 10);
  });
  test('palet adımı tasarımdan hemen sonra; tamamlama sunucu işlemi paleti doğrular ve marka rengini yazar', () => {
    assert.equal(DESIGN_STEP, 2);
    assert.equal(PALETTE_STEP, 3);
    const code = read('src/app/actions/setup.ts');
    assert.match(code, /export async function finishSetup\(familyId: string \| null, paletteId\?: string \| null\)/);
    assert.match(code, /completeSetup\(ctx\.supabase, ctx\.org\.id, family\.data, palette\.data\)/);
    const server = read('src/site-editor/setup.ts');
    assert.match(server, /isPaletteAllowedForFamily\(palette\.id, family\.palette\)/);
    assert.match(server, /findPalette\(chosen\)/);
    assert.match(server, /brand: \{ primary_color: palette\.tokens\.primary, accent_color: palette\.tokens\.accent \}/);
    // Önizleme çerçevesi de aynı beyaz listeyi uygular
    assert.match(read('src/site-preview/office.ts'), /isPaletteAllowedForFamily\(paletteId, family\.palette\)/);
  });
  test('palet adımı arayüzü: panel ve giriş tonları gerçek kuruculardan, CSS metni üretilmez; radyo grubu + klavye + 44 px', async () => {
    const ui = await turkceKaynak('src/components/admin/setup-palette-step.tsx');
    assert.match(ui, /buildPanelTheme\(primary, accent, 'light'\)/);
    assert.match(ui, /buildAuthTheme\(primary, accent\)/);
    assert.doesNotMatch(ui, /dangerouslySetInnerHTML|<style|innerHTML|cssText|setProperty/);
    assert.match(ui, /role="radiogroup" aria-label="Renk paletleri"/);
    assert.match(ui, /e\.key === 'ArrowRight'/);
    assert.match(ui, /min-h-11/);
    assert.match(ui, /motion-reduce:transition-none/);
    const flow = read('src/components/admin/setup-flow.tsx');
    assert.match(flow, /finishSetup\(chosen\?\.id \?\? null, paletteId\)/);
    assert.match(flow, /palet: paletteId/);
  });
});

describe('SU-04 devam ve ön seçim', () => {
  test('aday aile yoksa palet / önizleme / onay adımından tasarım adımına dönülür', () => {
    for (const step of [3, 4, 5]) assert.equal(resumeStep(parseOrgSetup(row({ step }))), 2, `adım ${step}`);
    assert.equal(resumeStep(parseOrgSetup(row({ step: 1 }))), 1);
  });
  test('palet sunucuda aday olarak saklanmaz: palet adımından sonra kalınmışsa akış palet adımında açılır (yeniden onay)', () => {
    assert.equal(resumeStep(parseOrgSetup(row({ step: 3, selected_family: 'klasik-guven' }))), 3);
    for (const step of [4, 5]) assert.equal(resumeStep(parseOrgSetup(row({ step, selected_family: 'klasik-guven' }))), 3, `adım ${step}`);
    assert.equal(resumeStep(parseOrgSetup(row({ step: 2, selected_family: 'klasik-guven' }))), 2);
  });
  test('ön seçim yalnız izinli ailelerden: aday → mevcut → ilk izinli', () => {
    const allowed = ['klasik-guven', 'sinematik-vitrin'];
    assert.equal(initialFamily(allowed, 'sinematik-vitrin', 'klasik-guven'), 'sinematik-vitrin');
    assert.equal(initialFamily(allowed, 'yalin-galeri', 'klasik-guven'), 'klasik-guven');
    assert.equal(initialFamily(allowed, 'yalin-galeri', 'editoryal-luks'), 'klasik-guven');
    assert.equal(initialFamily([], 'klasik-guven', 'klasik-guven'), null);
  });
});

describe('SU-08 varsayılan tasarım ≠ emlakçının seçimi (CI #224 PO-3)', () => {
  test('aile yalnız tasarım adımından ileri geçerken kaydedilir', () => {
    assert.equal(DESIGN_STEP, 2);
    for (const step of [0, 1, 2]) assert.equal(familyToRecord(step, 'sinematik-vitrin'), null, `adım ${step}`);
    assert.equal(familyToRecord(3, 'sinematik-vitrin'), 'sinematik-vitrin');
    assert.equal(familyToRecord(4, 'klasik-guven'), 'klasik-guven');
    assert.equal(familyToRecord(5, 'klasik-guven'), 'klasik-guven');
    assert.equal(familyToRecord(3, null), null);
  });
  test('istemci ve sunucu işlemi aynı kuralı kullanır (önceden işaretli aile tasarım adımına girerken gönderilmez)', () => {
    assert.match(read('src/components/admin/setup-flow.tsx'), /saveSetupStep\(next, familyToRecord\(next, chosen\?\.id \?\? null\)\)/);
    assert.doesNotMatch(read('src/components/admin/setup-flow.tsx'), /next >= 2 \? \(chosen/);
    assert.match(read('src/app/actions/setup.ts'), /saveSetupProgress\(ctx\.supabase, ctx\.org\.id, step, familyToRecord\(step, family\.data\)\)/);
  });
});

describe('SU-05 sunucu sınırları', () => {
  test('kurulum işlemleri organizasyonu oturumdan alır ve settings.manage ister', () => {
    const code = read('src/app/actions/setup.ts');
    assert.match(code, /requirePermission\('settings\.manage'\)/);
    assert.doesNotMatch(code, /orgId|organizationId|p_org/, 'istemciden organizasyon alınmaz');
    assert.match(code, /saveSetupProgress\(ctx\.supabase, ctx\.org\.id,/);
    assert.match(code, /completeSetup\(ctx\.supabase, ctx\.org\.id,/);
  });
  test('panel düzeni açık kurulumda /admin/kurulum\'a yönlendirir; kurulum sayfası tamamlanmışta /admin\'e döner', () => {
    // G-SEC-11: şifre değişikliği bekleyen kullanıcı önce şifresini belirler (kurulum ↔ Hesabım döngüsü olmasın)
    assert.match(
      read('src/app/admin/(panel)/layout.tsx'),
      /if \(!ctx\.profile\.passwordChangeRequired && shouldRedirectToSetup\(setup, ctx\.can\('settings\.manage'\)\)\) redirect\('\/admin\/kurulum'\);/,
    );
    const page = read('src/app/admin/kurulum/page.tsx');
    assert.match(page, /if \(!setup \|\| !shouldRedirectToSetup\(setup, true\)\) redirect\('\/admin'\);/);
    assert.match(page, /selectableFamilies\(ctx\.supabase, ctx\.org\.id\)/);
  });
  test('ofis tasarım işlemleri ve sayfaları kilidi denetler; tasarım sekmesi kilitliyken menüde yok', async () => {
    const actions = await turkceKaynak('src/app/actions/admin-site.ts');
    assert.match(actions, /await assertSectionAllowed\(ctx, section, value\);/);
    assert.match(actions, /if \(isLockedDesignChange\(section, candidate, current\)\) throw new ActionError\(DESIGN_LOCKED, 'design_locked'\);/);
    // Marka formları: ana / vurgu rengi kilitliyken reddedilir (Site › Genel ve Şirket Ayarları); ad, slogan, logo serbest
    assert.match(actions, /export async function updateOfficeSiteBrand[\s\S]*?await assertBrandColorsUnlocked\(ctx, input\);/);
    assert.match(read('src/app/actions/admin-settings.ts'), /export async function saveCompanySettings[\s\S]*?await assertBrandColorsUnlocked\(ctx, input\);/);
    assert.match(read('src/site-editor/design-lock.ts'), /if \(!designLocked\(setup\)\) return;/);
    assert.match(await turkceKaynak('src/site-editor/design-lock.ts'), /Tasarım ve renkler kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin\./);
    // Salt okunur renk alanları + not (kilitliyken)
    for (const f of ['src/components/admin/settings/company-form.tsx', 'src/components/site-editor/brand-form.tsx']) {
      assert.match(read(f), /data-testid="colors-locked"/, f);
      assert.match(read(f), /colorsLocked/, f);
    }
    assert.match(read('src/app/admin/(panel)/sirket/page.tsx'), /colorsLocked=\{colorsLocked\}/);
    assert.match(read('src/app/admin/(panel)/site/page.tsx'), /colorsLocked=\{colorsLocked\}/);
    assert.doesNotMatch(await turkceKaynak('src/app/admin/(panel)/site/tasarim/page.tsx'), /renkler, iletişim|Logo, renkler/);
    assert.match(await turkceKaynak('src/components/platform/org-setup-card.tsx'), /tasarımı VE paleti \(renkleri\) yeniden seçer/);
    // Geri almada kilit reddi bağlama özel mesajla
    assert.match(actions, /Bu sürüm farklı bir tasarım kullanıyor; tasarım kilitli olduğu için bu sürüme dönülemez\./);
    assert.match(actions, /e\.code === 'design_locked'\) throw new ActionError\(ROLLBACK_DESIGN_LOCKED, 'design_locked'\)/);
    assert.match(actions, /export async function applyOfficeDesignFamily[\s\S]*?await assertDesignUnlocked\(ctx\);/);
    assert.match(read('src/app/admin/(panel)/site/tasarim/page.tsx'), /data-testid="design-locked"/);
    assert.match(read('src/app/admin/(panel)/site/layout.tsx'), /TABS\.filter\(\(t\) => t\.slug !== 'tasarim'\)/);
    assert.match(read('src/app/admin/(panel)/tasarim/onizleme/page.tsx'), /designLocked\([\s\S]*redirect\('\/admin\/site\/tasarim'\)/);
  });
  test('eski şemada okuma hata vermez (yalnız eksik şema → akış ve kilit yok); diğer hatalar fırlatılır', async () => {
    const server = await turkceKaynak('src/site-editor/setup.ts');
    assert.match(server, /if \(isMissingDesignAccessSchema\(error\)\) return \{ available: false, setup: null \};/);
    assert.match(server, /throw new ActionError\(\(_, cevir\) => 'Kurulum durumu okunamadı\. Lütfen sayfayı yenileyin\.', 'setup_read_failed'\);/);
    assert.match(read('src/modules/platform/design-access.ts'), /\['PGRST202', 'PGRST205', '42883', '42P01'\]/);
    // Aile seçilmeden tamamlanmaz
    assert.match(server, /if \(!familyId\) throw new ActionError\(\(_, cevir\) => 'Devam etmek için bir tasarım seçin\.', 'family_required'\);/);
  });
  test('sihirbazla açılan ofis: yalnız seçilen aile izinli; kurulumda o aile önceden seçili', () => {
    assert.match(read('src/app/actions/site-create.ts'), /platform_set_org_design_families', \{ p_org: orgId, p_families: \[family\] \}/);
    assert.match(read('src/app/admin/kurulum/page.tsx'), /initialFamily\(allowed, setup\.selectedFamily, site\.published\.style\.origin\?\.family \?\? null\)/);
    assert.equal(initialFamily(['sinematik-vitrin'], null, 'sinematik-vitrin'), 'sinematik-vitrin');
  });
  test('açılışta aile izni yazılamazsa uyarı sonuca taşınır (yutulmaz)', () => {
    const code = read('src/app/actions/platform.ts');
    assert.match(code, /if \(grant\.error\) \{[\s\S]*?warnings\.push\(/);
    assert.match(read('src/components/platform/org-controls.tsx'), /data-testid="create-warnings"/);
  });
  test('önizleme mevcut ofis önizleme çerçevesini kullanır (ikinci motor yok)', () => {
    const flow = read('src/components/admin/setup-flow.tsx');
    assert.match(flow, /src=\{`\/site-onizleme\/ofis\?\$\{new URLSearchParams\(\{ aile: chosen\.id, \.\.\.\(paletteId \? \{ palet: paletteId \} : \{\}\), s: 'ana-sayfa', \.\.\.\(t\.locale === 'tr' \? \{\} : \{ dil: t\.locale \}\) \}\)\}`\}/);
    assert.match(flow, /LivePreview/);
    assert.doesNotMatch(flow, /localStorage|sessionStorage/);
  });
});

describe('SU-06 migration', () => {
  const sql = read('supabase/pending/20261108000005_org_setup.sql');
  const fn = (name) => sql.slice(sql.indexOf(`create or replace function public.${name}(`), sql.indexOf('\n$$;', sql.indexOf(`create or replace function public.${name}(`)));
  test('var olan ofisler tamamlanmış (legacy) işaretlenir; var olan satıra dokunulmaz', () => {
    assert.match(sql, /insert into public\.organization_setup \(organization_id, state, origin, step, completed_at\)\nselect o\.id, 'setup_completed', 'legacy', 5, now\(\) from public\.organizations o\non conflict \(organization_id\) do nothing;/);
  });
  test('yeni ofis yalnız süper yönetici oturumuyla açılınca kurulum bekler', () => {
    assert.match(fn('organization_setup_init'), /if \(select auth\.uid\(\)\) is not null and public\.is_super_admin\(\) then/);
  });
  test('beş fonksiyon security definer ve boş search_path; RPC yetkileri', () => {
    for (const name of ['organization_setup_init', 'site_configs_design_lock', 'org_setup_progress', 'org_setup_complete', 'platform_reopen_org_setup']) {
      assert.match(fn(name), /security definer\nset search_path = ''/, name);
    }
    for (const sig of ['org_setup_progress(uuid, integer, text)', 'org_setup_complete(uuid, text, jsonb)', 'platform_reopen_org_setup(uuid, text)']) {
      assert.ok(sql.includes(`revoke all on function public.${sig} from public, anon, service_role;`), sig);
      assert.ok(sql.includes(`grant execute on function public.${sig} to authenticated;`), sig);
    }
    assert.match(sql, /revoke insert, update, delete, truncate on public\.organization_setup from authenticated;/);
  });
  test('yetki ve tek kazanan: settings.manage, satır kilidi, tamamlanmışta reddedilir; yeniden açma süper yönetici + denetim', () => {
    for (const name of ['org_setup_progress', 'org_setup_complete']) {
      const body = fn(name);
      assert.match(body, /has_org_permission\(p_org, 'settings\.manage'\)/, name);
      assert.match(body, /where s\.organization_id = p_org for update;/, name);
      assert.match(body, /if v_row\.state = 'setup_completed' then\s+raise exception 'setup_completed'/, name);
    }
    assert.match(fn('org_setup_complete'), /if p_family is null then\s+raise exception 'family_required'/);
    assert.match(fn('org_setup_complete'), /v_version := public\.site_apply_design\(p_org, p_family, v_design\);/);
    assert.match(fn('platform_reopen_org_setup'), /completed_at = null, completed_by = null,/);
    const reopen = fn('platform_reopen_org_setup');
    assert.match(reopen, /perform public\.assert_super_admin\(\);/);
    assert.match(reopen, /perform public\.write_audit\(p_org, 'site\.setup_reopened'/);
  });
  test('kilit tetikleyicisi taslak ve yayında tema / aile / palet / yazı tipi ve taslakta marka rengi değişimini süper yönetici olmayan oturumda reddeder', () => {
    const lock = fn('site_configs_design_lock');
    assert.match(lock, /if \(select auth\.uid\(\)\) is null or public\.is_super_admin\(\) then\s+return new;/);
    assert.match(lock, /s\.state = 'setup_completed' and s\.origin = 'onboarding'/);
    assert.match(lock, /raise exception 'design_locked' using errcode = '42501'/);
    assert.match(sql, /before update of draft, published on public\.site_configs/);
    // Ucuz jsonb karşılaştırması oturum / süper yönetici denetiminden önce
    assert.ok(lock.indexOf("new.draft -> 'colors', new.published -> 'colors'") < lock.indexOf('public.is_super_admin()'));
    // Kapsam: tema, aile, colors, typography (taslak + yayın) ve taslakta brand.primary_color / accent_color
    assert.match(lock, /array\['theme', 'style,origin,family', 'colors', 'typography'\]/);
    assert.match(lock, /array\['primary_color', 'accent_color'\]/);
    assert.match(lock, /new\.draft #> '\{brand,primary_color\}', new\.draft #> '\{brand,accent_color\}'/);
    // Marka rengi anahtarının taslaktan kalkması (yayında canlıya uygulanıp temizlenir) serbest; yeni değer yazılamaz
    assert.match(lock, /\(new\.draft #> v_path\) is not null and \(new\.draft #> v_path\) is distinct from \(old\.draft #> v_path\)/);
    // Serbest kalanlar kilitte geçmez: bileşen stilleri, hero, header, logo, ad
    assert.doesNotMatch(lock, /'hero'|logo|display_name|tagline|header/);
  });
  test('onayda palet rengi aynı işlemde marka rengi olur: site_apply_brand, biçim doğrulaması, bekleyen taslak renklerinin temizliği; tasarım bölümlerine brand girmez', () => {
    const body = fn('org_setup_complete');
    assert.match(body, /v_primary !~ '\^#\[0-9a-f\]\{6\}\$'/);
    assert.match(body, /v_design := p_sections - 'brand';/);
    assert.match(body, /perform public\.site_apply_brand\(p_org, jsonb_build_object\('primary_color', v_primary, 'accent_color', v_accent\)\);/);
    assert.match(body, /c\.draft #> '\{brand,primary_color\}' is not null/);
    // Marka rengi, tasarım yazılmadan ÖNCE uygulanır (sürüm anlık görüntüsü yeni renkleri taşır) ve kurulum durumundan ÖNCE (kilit tetikleyicisi devrede değil)
    assert.ok(body.indexOf('site_apply_brand') < body.indexOf('site_apply_design'));
    assert.ok(body.indexOf('site_apply_design') < body.indexOf("set state = 'setup_completed'"));
    assert.match(body, /'palette', v_design #>> '\{colors,preset\}'/);
    assert.match(sql, /step smallint not null default 0 check \(step between 0 and 5\)/);
    assert.match(fn('org_setup_progress'), /p_step > 5/);
  });
  test('marka rengi ikinci kapısı: organization_settings_color_lock (site_rollback site_apply_brand ile doğrudan yazar); yalnız renk, kilitli ofis, süper yönetici muaf; canlı guard\'a dokunulmaz', () => {
    const body = fn('organization_settings_color_lock');
    assert.match(body, /security definer\nset search_path = ''/);
    assert.match(body, /new\.primary_color is not distinct from old\.primary_color and new\.accent_color is not distinct from old\.accent_color/);
    assert.match(body, /if \(select auth\.uid\(\)\) is null or public\.is_super_admin\(\) then\s+return new;/);
    assert.match(body, /s\.state = 'setup_completed' and s\.origin = 'onboarding'/);
    assert.match(body, /raise exception 'design_locked' using errcode = '42501'/);
    assert.ok(sql.includes('revoke all on function public.organization_settings_color_lock() from public, anon, authenticated, service_role;'));
    assert.match(sql, /create trigger organization_settings_color_lock\n  before update of primary_color, accent_color on public\.organization_settings\n  for each row execute function public\.organization_settings_color_lock\(\);/);
    assert.doesNotMatch(sql, /create or replace function public\.organization_settings_guard/);
    assert.ok(sql.indexOf('create trigger organization_settings_color_lock') > sql.lastIndexOf('create or replace function'));
    assert.match(read('supabase/ops/org_setup/05_rollback.sql'), /drop trigger if exists organization_settings_color_lock on public\.organization_settings;/);
    assert.match(read('supabase/ops/org_setup/05_rollback.sql'), /drop function if exists public\.organization_settings_color_lock\(\);/);
    assert.match(fn('org_setup_complete'), /\{colors,preset\}'\) !~ '\^\[a-z0-9-\]\{1,40\}\$'/);
  });
  test('tetikleyiciler işlemin sonunda; yalnız varsa (pg_trigger) kaldırılır, koşulsuz drop trigger yok', () => {
    const body = sql.slice(sql.indexOf('\ncreate table if not exists public.organization_setup ('));
    assert.doesNotMatch(body, /^drop trigger if exists/m);
    assert.match(body, /if exists \(select 1 from pg_trigger where tgname = 'organization_setup_init'/);
    const lastFn = body.lastIndexOf('create or replace function');
    for (const t of ['create trigger organization_setup_init', 'create trigger site_configs_design_lock']) assert.ok(body.indexOf(t) > lastFn, t);
    const rollback = read('supabase/ops/org_setup/05_rollback.sql');
    assert.match(rollback, /if exists \(select 1 from pg_trigger where tgname = 'site_configs_design_lock'[\s\S]*?drop trigger if exists site_configs_design_lock on public\.site_configs;/);
  });
});

describe('SU-07 otomatik davet', () => {
  const service = read('src/modules/platform/invitations/service.ts');
  test('açılışta mevcut davet servisi; yalnız yeni hesap; hata organizasyonu silmez', () => {
    const body = service.slice(service.indexOf('export async function sendInitialOwnerInvitation'));
    assert.match(body, /if \(ownerAccount !== 'invitation_pending'\) return \{ status: 'not_applicable' \};/);
    assert.match(body, /const sent = await sendOwnerInvitation\(session, orgId\);/);
    assert.match(body, /catch \(e\) \{\s+return \{ status: 'failed'/);
    for (const p of ['src/app/actions/platform.ts', 'src/app/actions/site-create.ts']) {
      assert.match(read(p), /await sendInitialOwnerInvitation\(session, [\w.]+, created\.ownerAccount\)/, p);
    }
    assert.doesNotMatch(service, /deleteUser|delete\(\)/);
  });
  test('arayüz "e-posta sağlayıcısı tarafından kabul edildi" der; "ulaştı" / "teslim edildi" demez', async () => {
    const card = await turkceKaynak('src/components/platform/owner-invitation.tsx');
    const metinler = Object.values(SAHIP_DAVETI.tr).join('\n');
    for (const k of ['kabul', 'ilkGonderildi']) {
      assert.match(SAHIP_DAVETI.tr[k], /e-posta sağlayıcısı tarafından kabul edildi/);
      assert.ok(card.includes(`t('${k}', {`), k);
    }
    assert.doesNotMatch(card + metinler, /ulaştı|teslim edildi/);
  });
  test('gönderildi işareti yazılamazsa uyarı döner', () => {
    assert.match(service, /const marked = await session\.supabase\.rpc\('platform_mark_invitation_sent'[\s\S]*?if \(marked\.error\) \{[\s\S]*?warning:/);
  });
});

describe('SU-11 geri alma hata eşlemesi', () => {
  test('veritabanı design_locked iletisi anlaşılır renk / tasarım mesajına çevrilir; geri alma sürüm mesajına eşlenir', async () => {
    const { mapDbError } = await import('../../src/platform/actions.ts');
    assert.equal(mapDbError({ message: 'design_locked', code: '42501' }), 'Tasarım ve renkler kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin.');
    assert.match(read('src/app/actions/admin-site.ts'), /e\.code === 'design_locked'\) throw new ActionError\(ROLLBACK_DESIGN_LOCKED, 'design_locked'\)/);
  });
});

describe('SU-10 kilit davranışı: kilitsiz (eski / satırsız) ofis renkleri serbestçe düzenler; kilitli ofiste yalnız renk reddedilir', () => {
  /** Sahte oturum istemcisi: tablo → tek satır; zincir (select/eq) maybeSingle'a kadar */
  const fake = (tables) => ({
    from: (name) => {
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: tables[name] ?? null, error: null }) };
      return chain;
    },
  });
  const ctxOf = (setup, brand = { primary_color: '#0e4d45', accent_color: '#b5813a' }, draft = {}) => ({
    org: { id: crypto.randomUUID() },
    supabase: fake({ organization_setup: setup, organization_settings: brand, site_configs: { draft } }),
  });
  const done = { state: 'setup_completed', origin: 'onboarding', step: 5, selected_family: 'klasik-guven', completed_at: null, reopened_at: null };
  const colors = { primary_color: '#123456', accent_color: '#654321' };

  test('assertBrandColorsUnlocked: satırsız, legacy ve kurulumu açık ofis yeni renk yazabilir', async () => {
    const { assertBrandColorsUnlocked } = await import('../../src/site-editor/design-lock.ts');
    await assertBrandColorsUnlocked(ctxOf(null), colors);
    await assertBrandColorsUnlocked(ctxOf({ ...done, origin: 'legacy' }), colors);
    await assertBrandColorsUnlocked(ctxOf({ ...done, state: 'setup_pending' }), colors);
    await assertBrandColorsUnlocked(ctxOf({ ...done, state: 'reopened_by_platform' }), colors);
  });
  test('assertBrandColorsUnlocked: kilitli ofis yeni rengi reddeder; aynı renk, ad / logo / slogan (renk göndermeyen) serbest', async () => {
    const { assertBrandColorsUnlocked, DESIGN_LOCKED_MESSAGE } = await import('../../src/site-editor/design-lock.ts');
    await assert.rejects(assertBrandColorsUnlocked(ctxOf(done), colors), (e) => e.code === 'design_locked' && e.message === DESIGN_LOCKED_MESSAGE);
    await assert.rejects(assertBrandColorsUnlocked(ctxOf(done), { primary_color: '#0e4d45', accent_color: '#654321' }), (e) => e.code === 'design_locked');
    await assertBrandColorsUnlocked(ctxOf(done), { primary_color: '#0e4d45', accent_color: '#b5813a' });
    await assertBrandColorsUnlocked(ctxOf(done), { primary_color: '#0E4D45', accent_color: '#B5813A' });
    // Form yalnız ad / slogan / logo değiştirir; renk alanları değişmeden döner
    await assertBrandColorsUnlocked(ctxOf(done, undefined, { brand: { primary_color: '#123456' } }), { primary_color: '#123456', accent_color: '#b5813a' });
    assert.match(DESIGN_LOCKED_MESSAGE, /^Tasarım ve renkler kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin\.$/);
  });
});
