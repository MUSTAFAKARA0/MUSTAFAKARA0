/**
 * "Yalnız site ve ilan" kipi: uygulama tarafı. Veritabanı davranışı tests/security/site-only.test.mjs (SO-01…), ekranlar
 * tests/e2e/site-only.spec.ts.
 *
 *   SU-01  işaret yoksa izin ve özellik kümeleri aynen kalır; varsa yalnız müşteri alanı düşer
 *   SU-02  bekçi: müşteri izinlerinin ve özelliklerinin hepsi kapalı listede; site, ilan, ekip izinleri değil
 *   SU-03  ziyaretçi sitesi: geçiş yoksa kip yok; okuma hatasında form kapalı
 *   SU-04  menü: işaretli ofiste müşteri bölümleri ve Bugün yok; işaretsizde eskisi gibi
 *   SU-05  bekçi: müşteri tablosuna ya da fonksiyonuna dokunan her sunucu eylemi ortak kapıdan geçer
 *   SU-06  bekçi: müşteri verisi okuyan her route ve panel sayfası ortak kapıdan geçer
 *   SU-07  bekçi: ziyaretçi sitesinde form çizen her yer ve form eylemleri kipi sorar
 *   SU-08  ilanda gizli adres: form göstermez, eylem reddeder, kopyalama taşımaz
 *   SU-09  konsol reddi sayıları söyler
 *   SU-10  görüntülenme sayacı: uç olayı yazmadan önce kipi sorar; panel sayaç yerine açıklama gösterir
 *   SU-11  rol açıklaması kipte kapalı işleri saymaz; kipsiz ofiste metin aynen
 *   SU-12  alt bilgide değerleme bağlantısının adı; ofisin kendi yazdığı ad değişmez
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { FEATURE_KEYS } from '@/platform/features/catalog';
import { PERMISSIONS, ROLE_DESCRIPTIONS, roleDescription, ROLES } from '@/platform/auth/permissions';
import { footerLinkLabel } from '@/site-config/nav';
import { applySiteOnly, resolveSiteOnly, SITE_ONLY_CLOSED_FEATURES, SITE_ONLY_CLOSED_PERMISSIONS, siteOnlyRecordSummary } from '@/platform/features/site-only';
import { filterNav } from '@/components/admin/nav-config';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);
const CLOSED_PERMISSION = [...SITE_ONLY_CLOSED_PERMISSIONS].map((p) => p.replace('.', '\\.')).join('|');

const TABLES = 'customers|customer_contacts|customer_tags|customer_tag_links|leads|lead_activities|lead_stage_events|appointments|collections|collection_items|collection_events|collection_feedback|collection_appointment_requests|search_criteria|search_criteria_locations|tasks|task_events|match_events|crm_settings|pipeline_stages|notifications';
/** submit_platform_lead KARAYS'ın kendi formudur; present_purge yalnız eski sunum olayını siler */
const TOUCHES = new RegExp(`\\.from\\('(?:${TABLES})'\\)|rpc\\('(?:crm_|submit_lead|submit_search|present_(?!purge)|digest_)`);
/** Kapılar: kapalı listedeki izin (requirePermission / requirePagePermission / ctx.can) ya da açık kip denetimi */
const GATE = new RegExp(`require(?:Page)?Permission\\((?:[^)]*\\? )?'(?:${CLOSED_PERMISSION})'|requireCustomerArea(?:Page)?\\(ctx\\)|ctx\\??\\.siteOnly|requireFeatureKey\\(ctx, '(?:crm|match|notify)\\.`);

describe('SU yalnız site ve ilan kipi', () => {
  test('SU-01 izin ve özellik kümesi', () => {
    const readable = new Set(FEATURE_KEYS.filter((k) => k !== 'org.site_only'));
    const permissions = new Set(PERMISSIONS);
    const off = applySiteOnly({ permissions, readable, writable: readable });
    assert.equal(off.siteOnly, false);
    assert.equal(off.permissions, permissions, 'aynı küme döner');
    assert.equal(off.readable, readable);
    const on = applySiteOnly({ permissions, readable: new Set(FEATURE_KEYS), writable: new Set(FEATURE_KEYS) });
    assert.equal(on.siteOnly, true);
    assert.deepEqual(
      [...on.permissions].sort(),
      ['analytics.read', 'audit.read', 'billing.manage', 'content.manage', 'data.export', 'media.manage', 'properties.create', 'properties.delete', 'properties.publish', 'properties.read', 'properties.update', 'seo.manage', 'settings.manage', 'users.manage'],
    );
    assert.deepEqual([...on.readable].sort(), ['analytics.engagement', 'domain.custom', 'export.advanced', 'org.demo', 'org.site_only', 'pdf.brochure']);
    assert.deepEqual([...on.writable].sort(), [...on.readable].sort());
  });

  test('SU-02 kapalı listeler eksiksiz', () => {
    for (const p of PERMISSIONS) assert.equal(SITE_ONLY_CLOSED_PERMISSIONS.has(p), /^(leads|appointments|collections)\./.test(p), p);
    for (const k of FEATURE_KEYS) {
      const customer = /^(crm|match|notify|reports)\./.test(k) || ['analytics.conversion', 'analytics.agent_performance', 'analytics.demand'].includes(k);
      assert.equal(SITE_ONLY_CLOSED_FEATURES.has(k), customer, `${k}: yeni özellik müşteri verisi kullanıyorsa kapalı listeye eklenmeli`);
    }
  });

  test('SU-03 ziyaretçi sitesinde okunamama', () => {
    assert.equal(resolveSiteOnly({ data: false, error: null }), false);
    assert.equal(resolveSiteOnly({ data: true, error: null }), true);
    for (const code of ['PGRST202', '42883']) assert.equal(resolveSiteOnly({ data: null, error: { code } }), false, 'geçiş yok: bugünkü davranış');
    for (const error of [{ code: '57014' }, { code: '42501' }, { code: '' }, {}]) assert.equal(resolveSiteOnly({ data: null, error }), true, JSON.stringify(error));
    for (const data of [null, undefined, 'false', 0]) assert.equal(resolveSiteOnly({ data, error: null }), true, 'beklenmeyen yanıt: form kapalı');
  });

  test('SU-04 menü', () => {
    const all = new Set(FEATURE_KEYS.filter((k) => k !== 'org.site_only'));
    const hrefs = (nav) => nav.flatMap((s) => s.items.map((i) => i.href));
    const open = hrefs(filterNav(() => true, (k) => all.has(k)));
    assert.ok(['/admin/bugun', '/admin/musteriler', '/admin/talepler', '/admin/randevular'].every((h) => open.includes(h)));
    const { permissions, readable, siteOnly } = applySiteOnly({ permissions: new Set(PERMISSIONS), readable: new Set(FEATURE_KEYS), writable: new Set() });
    const nav = filterNav((p) => permissions.has(p), (k) => readable.has(k), siteOnly);
    assert.deepEqual(nav.map((s) => s.title), [undefined, 'Raporlar', 'Web sitesi', 'Yönetim']);
    assert.deepEqual(hrefs(nav), [
      '/admin', '/admin/ilanlar', '/admin/analitik', '/admin/sirket', '/admin/site', '/admin/icerikler', '/admin/bolgeler', '/admin/medya', '/admin/seo', '/admin/ayarlar', '/admin/kullanicilar', '/admin/guvenlik',
    ]);
  });

  test('SU-05 sunucu eylemleri', () => {
    // Kendi kaydını okuyan / işaretleyen iki uç: izin kapısı modülde (canReadTasks → leads.read) ya da yalnız okundu bilgisi
    const OWN = new Set(['getTaskHistory', 'markNotificationsRead', 'setMorningDigest', 'submitLead', 'submitSearchRequest']);
    const CUSTOMER_FILES = ['admin-calendar', 'admin-crm', 'admin-customers', 'admin-criteria', 'admin-match', 'admin-pipeline', 'admin-tasks'];
    let seen = 0;
    for (const f of files('src/app/actions')) {
      const parts = read(f).split(/^export async function /m).slice(1);
      for (const body of parts) {
        const name = /^\w+/.exec(body)[0];
        if (OWN.has(name)) continue;
        if (!CUSTOMER_FILES.some((c) => f.endsWith(`/${c}.ts`)) && !TOUCHES.test(body)) continue;
        seen++;
        assert.match(body, GATE, `${f} › ${name}: müşteri verisi kapısı yok`);
      }
    }
    assert.ok(seen >= 30, `eylemler bulundu: ${seen}`);
    assert.match(read('src/app/actions/admin-tasks.ts'), /if \(!ctx \|\| !canReadTasks\(ctx\)/);
    assert.match(read('src/app/actions/admin-digest.ts'), /if \(on\) requireFeatureKey\(ctx, 'notify\.morning_digest'\)/);
    const session = read('src/platform/auth/session.ts');
    assert.match(session, /if \(SITE_ONLY_CLOSED_PERMISSIONS\.has\(permission\)\) requireCustomerArea\(ctx\);/);
    assert.match(session, /if \(SITE_ONLY_CLOSED_PERMISSIONS\.has\(permission\)\) requireCustomerAreaPage\(ctx\);/);
    assert.match(session, /if \(SITE_ONLY_CLOSED_FEATURES\.has\(key\)\) requireCustomerArea\(ctx\);/);
    // Bildirim alıcıları ayarı yalnız talep bildirimi içindir
    for (const name of ['saveNotificationSettings', 'sendTestNotification']) {
      assert.match(read('src/app/actions/admin-settings.ts').split(`function ${name}(`)[1].slice(0, 400), /requireCustomerArea\(ctx\)/, name);
    }
  });

  test('SU-06 routelar ve panel sayfaları', () => {
    const route = {
      'src/app/api/admin/export/[entity]/route.ts': /!ctx\.can\(ENTITY_PERMISSION\[entity\]\)/,
      'src/app/api/admin/analitik/talep/route.ts': /canExportDemandRadar\(ctx\)/,
      'src/app/api/admin/analitik/ekip/route.ts': /canExportTeam\(ctx\)/,
      'src/app/api/admin/bildirimler/route.ts': /if \(ctx\.siteOnly\)/,
      'src/app/api/admin/gorev-hedef/route.ts': /if \(ctx\.siteOnly\)/,
      'src/app/api/admin/musteriler/[id]/kisisel-veri/route.ts': /if \(ctx\.siteOnly\)/,
      'src/app/api/sunum/route.ts': /if \(tenant\.siteOnly\)/,
      'src/app/api/cron/morning-digest/route.ts': /const siteOnly = await siteOnlyFor\(run\.organization_id\);\s+if \(siteOnly !== false\)/,
    };
    for (const [f, gate] of Object.entries(route)) assert.match(read(f), gate, f);
    for (const f of files('src/app/api')) {
      if (TOUCHES.test(read(f)) || /from '@\/modules\/(crm|presentations)\//.test(read(f))) assert.ok(route[f], `${f}: müşteri verisine dokunuyor, kapısı listede yok`);
    }
    // Müşteri alanı sayfaları: adres doğrudan yazılsa da kapı ilk iştir
    for (const dir of ['satis', 'gorevler', 'talepler', 'takvim', 'eslesmeler', 'musteriler', 'randevular', 'koleksiyonlar']) {
      const pages = files(`src/app/admin/(panel)/${dir}`).filter((f) => f.endsWith('page.tsx'));
      assert.ok(pages.length > 0, dir);
      for (const f of pages) assert.match(read(f), GATE, f);
    }
    for (const f of files('src/app/admin').filter((x) => x.endsWith('.tsx') && TOUCHES.test(read(x)))) {
      assert.match(read(f), new RegExp(`${GATE.source}|ctx\\.can\\('(?:${CLOSED_PERMISSION})'\\)`), f);
    }
    assert.match(read('src/app/admin/(panel)/analitik/page.tsx'), /if \(tab !== 'etkilesim'\) requireCustomerAreaPage\(ctx\);/);
  });

  test('SU-07 ziyaretçi sitesi', () => {
    for (const f of [...files('src/app/t'), ...files('src/components'), ...files('src/site-preview')]) {
      const s = read(f);
      if (/<(LeadForm|ContactForms)\b/.test(s) && !f.includes('components/forms/')) assert.match(s, /siteOnly|formEnabled/, `${f}: form kipi sormadan çiziliyor`);
      if (/<(ContactPanel|DetailContactBars)\b/.test(s)) {
        const uses = s.match(/<(ContactPanel|DetailContactBars)\b[\s\S]*?\/>/g);
        for (const u of uses) assert.match(u, /formEnabled=\{!tenant\.siteOnly\}/, f);
      }
    }
    for (const f of ['src/app/t/[tenant]/s/page.tsx', 'src/app/t/[tenant]/koleksiyon/[token]/page.tsx']) assert.match(read(f), /if \(tenant\.siteOnly\) notFound\(\);/, f);
    const actions = read('src/app/actions/public.ts');
    for (const [name, rpc] of [['submitLead', 'submit_lead'], ['submitSearchRequest', 'submit_search_request']]) {
      const body = actions.split(`export async function ${name}(`)[1].split(/^export /m)[0];
      const gate = body.indexOf('if (tenant.siteOnly) return');
      assert.ok(gate > 0 && gate < body.indexOf(`rpc('${rpc}'`), `${name}: kapı yazmadan önce`);
      assert.match(body, /error\.message === 'site_only_mode'/, `${name}: önbellek eskiyse veritabanı reddi anlaşılır`);
    }
    assert.match(read('src/platform/tenant/tenant.ts'), /const siteOnly = resolveSiteOnly\(siteOnlyRes\);/);
    assert.match(read('src/platform/tenant/tenant.ts'), /siteState === 'open' && !siteOnly/);
  });

  test('SU-08 ilanda gizli adres ve uyarı', () => {
    const steps = read('src/components/admin/editor/steps-main.tsx');
    assert.match(steps, /\{!perms\.siteOnly && \(\s*<Field label="Açık adres \(gizli\)"/);
    assert.equal(steps.match(/id="loc-address"/g).length, 1);
    assert.match(steps, /id="aciklama-uyari"[\s\S]{0,200}perms\.siteOnly \? SITE_ONLY_LISTING_HINT/);
    const actions = read('src/app/actions/admin-properties.ts');
    const gate = actions.indexOf('if (ctx.siteOnly && location?.address) throw');
    assert.ok(gate > 0 && gate < actions.indexOf('.update({ ...patch,'), 'ret hiçbir alan yazılmadan önce');
    assert.match(actions, /\.\.\.\(ctx\.siteOnly \? \{ address: null \} : \{\}\)/, 'kopyalama');
    // İlan tablosunda mal sahibi alanı yoktur: eklenirse bu kip de onu ele almalıdır
    const types = read('src/types/supabase.ts');
    const row = types.slice(types.indexOf('      properties: {'), types.indexOf('Insert:', types.indexOf('      properties: {')));
    assert.doesNotMatch(row, /owner|seller|landlord|malik|internal_note|contact_/);
  });

  test('SU-09 konsol reddi', () => {
    assert.equal(siteOnlyRecordSummary('{"customers": 2, "leads": 1, "tasks": 0, "addresses": 3}'), '2 müşteri, 1 talep, 3 ilanda gizli açık adres');
    assert.equal(siteOnlyRecordSummary('bozuk'), '');
    assert.equal(siteOnlyRecordSummary(null), '');
    const action = read('src/app/actions/platform.ts').split('function setOrganizationSiteOnly(')[1].split(/^export /m)[0];
    assert.ok(action.indexOf('requireSuperAdmin()') < action.indexOf("rpc('platform_set_site_only'"));
    assert.match(action, /PGRST202/);
  });

  test('SU-10 görüntülenme sayacı', () => {
    const track = read('src/app/api/track/route.ts');
    const gate = track.indexOf('if (!tenant || tenant.siteOnly) return noContent;');
    assert.ok(gate > 0, 'kip kapısı');
    assert.ok(gate < track.indexOf(".from('properties')") && gate < track.indexOf("rpc('track_event'"), 'kapı her sorgudan ve yazmadan önce');
    // Ziyaretçi özetini yazan başka yol yok: olay tablosuna uygulama kodu doğrudan yazmaz
    for (const f of files('src')) {
      if (f.endsWith('types/supabase.ts')) continue;
      assert.doesNotMatch(read(f), /from\('property_events'\)/, f);
      if (!f.endsWith('api/track/route.ts')) assert.doesNotMatch(read(f), /rpc\('track_event'/, f);
    }
    // Sayaç okuyan her panel dosyası kipi sorar
    for (const [f, gateRe] of Object.entries({
      'src/app/admin/(panel)/page.tsx': /const canAnalytics = ctx\.can\('analytics\.read'\) && !ctx\.siteOnly;/,
      'src/app/admin/(panel)/analitik/page.tsx': /if \(ctx\.siteOnly\) \{[\s\S]{0,600}<SiteOnlyCounterNote/,
      'src/components/admin/listings/listings-table.tsx': /!perms\.siteOnly && \(/,
      'src/components/admin/editor/steps-publish.tsx': /perms\.siteOnly \? \(\s*<SiteOnlyCounterNote/,
    })) assert.match(read(f), gateRe, f);
    const analytics = read('src/app/admin/(panel)/analitik/page.tsx');
    assert.ok(analytics.indexOf('if (ctx.siteOnly) {') < analytics.indexOf("rpc('org_dashboard'"), 'kipte sayaç hiç okunmaz');
  });
});

describe('SU kipte kalan yazılar', () => {
  test('SU-11 rol açıklaması', () => {
    for (const r of ROLES) {
      assert.equal(roleDescription(r, false), ROLE_DESCRIPTIONS[r], r);
      assert.doesNotMatch(roleDescription(r, true), /müşteri|talep|randevu/i, r);
    }
    assert.equal(ROLE_DESCRIPTIONS.agent, 'İlan ekler, yayınlar; müşteri, talep ve randevuları yönetir.');
    assert.equal(roleDescription('agent', true), 'İlan ekler ve yayınlar.');
    // Ekranlar metni doğrudan okumaz: kip sorulmadan açıklama yazılmaz
    for (const f of [...files('src/app'), ...files('src/components')]) assert.doesNotMatch(read(f), /ROLE_DESCRIPTIONS/, f);
  });

  test('SU-12 alt bilgide değerleme bağlantısı', () => {
    assert.equal(footerLinkLabel('/degerleme', 'Değerleme talebi', true), 'Değerleme');
    assert.equal(footerLinkLabel('/degerleme', 'Değerleme talebi', false), 'Değerleme talebi');
    assert.equal(footerLinkLabel('/degerleme', 'Evinizin değeri', true), 'Evinizin değeri');
    assert.equal(footerLinkLabel('/iletisim', 'İletişim', true), 'İletişim');
  });
});
