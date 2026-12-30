/**
 * P2-0 · Merkezi özellik matrisi — uygulama tarafı. Veritabanı davranışı tests/security/feature-matrix.test.mjs (FM-01…09).
 *
 *   FU-01  katalog ve paket matrisi pending migration tohumuyla birebir (tek kaynak iki yerde kayamaz)
 *   FU-02  eski bayrak eşlemesi SQL'deki eski kip ile aynı
 *   FU-03  resolveFeatureSet: bilinmeyen anahtar düşer; fonksiyon yoksa (PGRST202) eski kip; geçici hatada okunur eski kip, yazma BOŞ; yetki hatası / beklenmeyen yanıt BOŞ (fail-closed)
 *   FU-04  orgCanMessage: bilinmeyen neden de ret mesajı verir
 *   FU-05  demo e-posta koruması: demo ofiste yalnız ayrılmış test alan adları
 *   FU-06  sunucu katmanı bağlantısı: özellik kontrolleri merkezi anahtarlarla; eski plan bayrağı panelde kullanılmıyor
 *   FU-07  her anahtarın veritabanı sahibi tanımlı; 'db_trigger' anahtarları migration'da tetikleyiciyle korunuyor
 *   FU-08  beş açıklama kurala ve ekrandaki adlara uyar: kısıtlı abonelikte düzenleme yalnız ayrıca kilitlenince kapalıdır
 *   FU-09  süresi bitmiş ofiste kapanan bölümler "askıda" demez
 *   FU-10  panel açıklamaları abonelik kısıtlamasından koşulsuz söz etmez
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURE_ENFORCEMENT, FEATURE_KEYS, LEGACY_FEATURE_MAP, PLAN_FEATURE_MATRIX, PLAN_IDS, isFeatureKey } from '@/platform/features/catalog';
import { legacyFeatureSet, orgCanMessage, resolveFeatureSet } from '@/platform/features/resolve';
import { filterDemoRecipients, isReservedTestAddress } from '@/modules/notifications/demo-guard';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const pending = read('supabase/pending/20261208000001_feature_matrix.sql');
// P2-C2 (CD) yeni anahtarı kendi bekleyen migration'ında ekler (notify.morning_digest; Profesyonel + Kurumsal)
const cd = read('supabase/pending/20270105000001_calendar_digest.sql');
// P5-1 (DR) Talep Radar anahtarını kendi bekleyen migration'ında ekler (analytics.demand; Profesyonel + Kurumsal)
const dr = read('supabase/pending/20270510000001_demand_radar.sql');
// SO "yalnız site ve ilan" işaretini kendi bekleyen migration'ında ekler (org.site_only)
const so = read('supabase/pending/20270617000001_site_only.sql');
const blockIn = (src, from) => src.slice(src.indexOf(from), src.indexOf(';', src.indexOf(from)));
const block = (from) => blockIn(pending, from) + blockIn(cd, from) + blockIn(dr, from) + (from.includes('feature_catalog') ? blockIn(so, from) : '');
const LEGACY = { crm: false, analytics: false, pdf: false, customDomain: false };

describe('FU merkezi özellik matrisi', () => {
  test('FU-01 katalog ve matris migration tohumuyla aynı', () => {
    const catalog = [...block('insert into public.feature_catalog').matchAll(/\('([a-z_.]+)', '[^']+', '(plan|marker)'\)/g)].map((m) => m[1]);
    assert.deepEqual([...catalog].sort(), [...FEATURE_KEYS].sort(), 'katalog anahtarları');
    const rows = [...block('insert into public.plan_features').matchAll(/\('([a-z]+)', '([a-z_.]+)'\)/g)].map((m) => [m[1], m[2]]);
    for (const plan of PLAN_IDS) {
      const sql = rows.filter(([p]) => p === plan).map(([, k]) => k).sort();
      assert.deepEqual(sql, [...PLAN_FEATURE_MATRIX[plan]].sort(), plan);
    }
    assert.equal(rows.length, 50);
    // Sahip kararı: özel alan adı bütün ücretli paketlerde; danışman performansı yalnız Kurumsal; seçki Başlangıç'ta yok
    for (const plan of PLAN_IDS) assert.ok(PLAN_FEATURE_MATRIX[plan].includes('domain.custom'), plan);
    assert.ok(!PLAN_FEATURE_MATRIX.profesyonel.includes('analytics.agent_performance'));
    assert.ok(!PLAN_FEATURE_MATRIX.baslangic.includes('crm.collections'));
    assert.ok(!Object.values(PLAN_FEATURE_MATRIX).flat().includes('org.demo'), 'demo işareti paketle verilmez');
    assert.ok(!Object.values(PLAN_FEATURE_MATRIX).flat().includes('org.site_only'), 'kip işareti paketle verilmez');
  });

  test('FU-02 eski bayrak eşlemesi SQL ile aynı', () => {
    for (const [flag, keys] of Object.entries(LEGACY_FEATURE_MAP)) {
      const sqlFlag = flag === 'customDomain' ? 'custom_domain' : flag;
      for (const k of keys) assert.ok(pending.includes(`('${sqlFlag}', '${k}')`), `${flag} → ${k} (site_configs eşlemesi)`);
    }
    assert.deepEqual([...legacyFeatureSet(LEGACY)], ['crm.leads']);
    assert.deepEqual([...legacyFeatureSet({ crm: true, analytics: true, pdf: true, customDomain: true })].sort(), ['analytics.engagement', 'crm.appointments', 'crm.collections', 'crm.customers', 'crm.leads', 'domain.custom', 'pdf.brochure']);
  });

  test('FU-03 resolveFeatureSet: okunur/yazılır ayrımı ve fail-closed', () => {
    const ok = resolveFeatureSet({ data: [{ feature_key: 'crm.customers', writable: true }, { feature_key: 'crm.collections', writable: false }, { feature_key: 'evil.admin', writable: true }, { nope: 1 }, null, { feature_key: 'crm.tasks', writable: 'true' }], error: null }, LEGACY);
    assert.equal(ok.source, 'matrix');
    assert.deepEqual([...ok.readable].sort(), ['crm.collections', 'crm.customers', 'crm.tasks'], 'bilinmeyen anahtar yok sayılır');
    assert.deepEqual([...ok.writable], ['crm.customers'], 'yazılır yalnız açık true');
    const legacy = resolveFeatureSet({ data: null, error: { code: 'PGRST202', message: 'yok' } }, { ...LEGACY, crm: true });
    assert.equal(legacy.source, 'legacy');
    assert.ok(legacy.readable.has('crm.customers') && legacy.writable.has('crm.customers'));
    for (const error of [{ code: '42501', message: 'forbidden' }, { code: 'PGRST301', message: 'jwt' }]) {
      const r = resolveFeatureSet({ data: [{ feature_key: 'crm.customers', writable: true }], error }, { crm: true, analytics: true, pdf: true, customDomain: true });
      assert.equal(r.source, 'none', JSON.stringify(error));
      assert.equal(r.readable.size + r.writable.size, 0, 'yetki hatası: boş');
    }
    for (const error of [{ code: '57014', message: 'timeout' }, { message: 'fetch failed' }, 'timeout', { code: '42883', message: 'iç hata' }]) {
      const r = resolveFeatureSet({ data: null, error }, { ...LEGACY, crm: true });
      assert.equal(r.source, 'degraded', JSON.stringify(error));
      assert.deepEqual([...r.readable].sort(), [...legacyFeatureSet({ ...LEGACY, crm: true })].sort(), 'geçici hata: okunur = bugünkü plan bayrakları');
      assert.equal(r.writable.size, 0, 'geçici hata: yazma fail-closed');
    }
    // Uygulanmamış (PGRST202) ile uygulanmış-ama-hata ayrımı: yalnız PGRST202 eski kipe yazma hakkı verir
    const full = { crm: true, analytics: true, pdf: true, customDomain: true };
    for (const error of [{ code: 'PGRST203', message: 'belirsiz' }, { code: 'PGRST204' }, { code: '42P01' }, { code: 'PGRST202x' }, { code: 202 }]) {
      assert.equal(resolveFeatureSet({ data: null, error }, full).writable.size, 0, `uygulanmamış sayılmaz: ${JSON.stringify(error)}`);
    }
    // Geçici hatada hiçbir girdi eski kip + matris birleşimi kadar bile yazma vermez (genişleme yok)
    for (const legacyFlags of [LEGACY, full]) {
      const r = resolveFeatureSet({ data: [{ feature_key: 'crm.customers', writable: true }], error: { code: '57014' } }, legacyFlags);
      assert.equal(r.writable.size, 0);
    }
    for (const data of [null, {}, 'crm.customers', 1]) assert.equal(resolveFeatureSet({ data, error: null }, LEGACY).readable.size, 0);
    assert.equal(isFeatureKey('crm.leads'), true);
    assert.equal(isFeatureKey('crm.leads '), false);
    assert.equal(isFeatureKey(undefined), false);
  });

  test('FU-08 açıklamalar kurala ve ekrandaki adlara uyar', () => {
    const src = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
    // Kısıtlı abonelik: düzenleme açıktır, yalnız restricted_edit_lock ile kapanır (docs/OPS02_ABONELIK_DURUMLARI.md §2)
    const kisitli = orgCanMessage('subscription_restricted', 'crm.tasks');
    const db = /subscription_restricted: '([^']+)'/.exec(src('platform/actions.ts'))[1];
    for (const m of [kisitli, db]) {
      assert.match(m, /ayrıca kapatılmadıysa/, m);
      assert.doesNotMatch(m, /düzenleme kapalı|görüntüleyebilir, düzenleyebilir/, m);
    }
    assert.match(kisitli, /yeni kayıt eklenemez/);
    // İki adımlı doğrulama: korunan şey şifredir, ele geçirilmiş hesap değil
    const hesap = src('app/admin/(panel)/hesap/page.tsx');
    assert.match(hesap, /Şifreniz başkasının eline geçse bile bu kod olmadan panele girilemez\./);
    assert.doesNotMatch(hesap, /Hesabınız ele geçirilse bile/);
    // Müşteriler sayfasının bölge süzgeci vardır
    const radar = src('components/admin/radar/radar-sections.tsx');
    assert.doesNotMatch(radar, /bölge filtresi desteklemediği/);
    assert.match(radar, /Müşteriler sayfasındaki il, ilçe ve mahalle filtresini/);
    for (const ad of ['il', 'ilce', 'mahalle']) assert.match(src('components/admin/region-filter-fields.tsx'), new RegExp(`name(: |=)['"]${ad}['"]`), ad);
    // Konsolun kutusunda olmayan seçenek adı yazılmaz
    const acilis = src('modules/platform/provisioning.ts');
    const durum = src('components/platform/site/status-form.tsx');
    const [, alan, secenek] = /"([^"]+)" alanında "([^"]+)" seçeneğini/.exec(acilis);
    assert.ok(durum.includes(`label="${alan}"`) && durum.includes(`>${secenek}</option>`), `${alan} / ${secenek}`);
  });

  test('FU-09 süresi bitmiş ofiste kapanan bölümler "askıda" demez: kısıtlama kapalıyken de kapanırlar', () => {
    const src = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
    for (const f of ['app/admin/(panel)/eslesmeler/page.tsx', 'app/admin/(panel)/analitik/page.tsx', 'components/admin/crm/match-results.tsx', 'components/admin/radar/radar-gap.tsx']) {
      const text = src(f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      assert.doesNotMatch(text, /askıda/i, f);
      assert.match(text, /Abonelik ya da deneme süreniz bittiği için/, f);
    }
  });

  test('FU-10 panel, abonelik kısıtlı mı bakmadan kısıtlamadan söz etmez', () => {
    const src = (f) => readFileSync(new URL(`../../src/app/admin/(panel)/${f}`, import.meta.url), 'utf8');
    for (const f of ['kullanicilar/page.tsx', 'musteriler/[id]/page.tsx', 'satis/asamalar/page.tsx']) assert.doesNotMatch(src(f), /['"][^'"\n]*kısıtlı[^'"\n]*['"]/i, f);
    assert.match(src('musteriler/[id]/page.tsx'), /description="Açık talepler de yeni sorumluya geçer\."/);
    // Yazılamamasının nedeni geçici okuma hatası da olabilir (platform/features/resolve.ts)
    assert.match(src('satis/asamalar/page.tsx'), /'Aşamalar şu anda değiştirilemez\.'/);
  });

  test('FU-04 orgCanMessage', () => {
    assert.equal(orgCanMessage('ok', 'crm.tasks'), null);
    assert.match(orgCanMessage('plan_feature_missing', 'crm.tasks'), /Görev ve hatırlatma yönetimi/);
    assert.match(orgCanMessage('subscription_restricted', 'crm.tasks'), /kısıtlı/);
    assert.ok(orgCanMessage('beklenmeyen', 'crm.tasks'), 'bilinmeyen neden ret');
  });

  test('FU-05 demo e-posta koruması', () => {
    for (const ok of ['a@example.test', 'demo-x@sub.example.test', 'x@foo.test', 'x@example.com', 'x@mail.example.org', 'x@a.invalid', 'x@localhost']) {
      assert.equal(isReservedTestAddress(ok), true, ok);
    }
    for (const bad of ['mustafa@gmail.com', 'x@example.com.tr', 'x@testmail.com', 'x@karays.com', 'test@outlook.com', 'x@example.co',
      'x@gmail.com,y@example.test', 'victim@gmail.com\n@example.test', 'a@real.com@b.test', ' a@example.test', 'a b@example.test', 'x@gmail.com;y@example.test', `${'a'.repeat(250)}@x.test`]) {
      assert.equal(isReservedTestAddress(bad), false, bad);
    }
    assert.deepEqual(filterDemoRecipients(true, ['a@example.test', 'gercek@gmail.com']), ['a@example.test']);
    assert.deepEqual(filterDemoRecipients(false, ['gercek@gmail.com']), ['gercek@gmail.com']);
  });

  test('FU-06 sunucu katmanı merkezi anahtarları kullanır', () => {
    const files = [];
    const walk = (dir) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f)) files.push(p);
      }
    };
    walk(new URL('src', root).pathname);
    const offenders = files.filter((f) => !f.endsWith('platform/auth/session.ts') && /plan\.features\.|requireFeature\(ctx, '/.test(readFileSync(f, 'utf8')));
    assert.deepEqual(offenders, [], 'panel ve eylemler eski plan bayrağı yerine hasFeature / requireFeatureKey kullanır');
    const crm = read('src/app/actions/admin-crm.ts');
    for (const k of ['crm.customers', 'crm.appointments', 'crm.collections']) assert.match(crm, new RegExp(`requireFeatureKey\\(ctx, '${k.replace('.', '\\.')}'\\)`));
    const session = read('src/platform/auth/session.ts');
    assert.match(session, /rpc\('org_feature_set', \{ p_org: ctx\.org\.id \}\)/);
    assert.match(session, /rpc\('org_feature_set', \{ p_org: chosen\.orgId \}\)/, 'yavaş yolda diğer çağrılarla paralel');
    assert.match(session, /resolveFeatureSet\(res, ctx\.plan\.features\)/);
    assert.match(session, /if \(!ctx\.canUseFeature\(key\)\) \{/, 'requireFeatureKey yazılır kümeye bakar');
    assert.match(session, /if \(ctx\.featureSource === 'degraded'\) throw new ForbiddenError\(/, 'geçici hatada yazma reddi açık mesajla');
    assert.doesNotMatch(session, /export function requireFeature\(/, 'eski plan bayrağı kontrolü kaldırıldı');
    for (const f of ['src/modules/notifications/lead.ts', 'src/modules/platform/invitations/member.ts', 'src/modules/platform/invitations/service.ts']) {
      assert.match(read(f), /filterDemoRecipients\(/, `${f}: demo koruması`);
    }
  });

  test('FU-07 her anahtarın veritabanı sahibi tanımlı', () => {
    assert.deepEqual(Object.keys(FEATURE_ENFORCEMENT).sort(), [...FEATURE_KEYS].sort());
    for (const [key, layer] of Object.entries(FEATURE_ENFORCEMENT)) {
      // P2-0 tohumundaki ya da modülü getiren alt paketteki (P2-D: search_criteria, P2-C1: tasks) aa1 tetikleyicisi
      if (layer === 'db_trigger') assert.match(pending + read('supabase/pending/20261222000001_search_criteria.sql') + read('supabase/pending/20261229000001_tasks_today.sql'), new RegExp(`execute function public\\.feature_write_guard\\('${key.replace('.', '\\.')}'\\)`), `${key}: aa1 tetikleyicisi`);
      if (layer === 'marker') assert.match(pending + so, new RegExp(`\\('${key.replace('.', '\\.')}', '[^']+', 'marker'\\)`), `${key}: işaret türü`);
    }
    // Kip işareti hak vermez, yazmayı kapatır: tetikleyici müşteri tablolarında
    for (const t of ['customers', 'leads', 'appointments', 'collections', 'search_criteria', 'tasks', 'customer_tags']) assert.match(so, new RegExp(`create trigger aa0_site_only_guard before insert or update of organization_id on public\\.${t}\\n`), t);
    assert.equal(FEATURE_ENFORCEMENT['domain.custom'], 'db_rpc');
    assert.match(read('supabase/migrations/20261009000001_custom_domains.sql'), /custom_domain_enabled from public\.org_plan\(p_org\)/, 'özel alan adı veritabanında paket denetimi');
    // P2-B: özel satış aşamaları veritabanında paket denetimli (istemci yazımında tetikleyici → crm_stage_write_check)
    assert.equal(FEATURE_ENFORCEMENT['crm.stages_custom'], 'db_rpc');
    const sp = read('supabase/pending/20261215000001_sales_pipeline.sql');
    assert.match(sp, /org_has_feature_core\(p_org, 'crm\.stages_custom'\)/, 'özel aşama paket denetimi');
    assert.match(sp, /create trigger a1_pipeline_stage_guard before insert or update on public\.pipeline_stages/, 'her istemci yazımında');
    // Görünüm anahtarları yazma yolu açmaz: Kanban taşıması standart aşama işlemidir (crm.stages_standard, tüm paketler)
    for (const k of ['crm.kanban', 'crm.timeline', 'crm.calendar_advanced']) assert.equal(FEATURE_ENFORCEMENT[k], 'read_only', k);
    // P2-C2: sabah özeti yalnız Profesyonel + Kurumsal; açma ve her gönderim veritabanında paket + abonelik denetimli
    assert.equal(FEATURE_ENFORCEMENT['notify.morning_digest'], 'db_rpc');
    assert.ok(!PLAN_FEATURE_MATRIX.baslangic.includes('notify.morning_digest'));
    for (const plan of ['profesyonel', 'kurumsal']) assert.ok(PLAN_FEATURE_MATRIX[plan].includes('notify.morning_digest'), plan);
    assert.match(cd, /if p_enabled and not public\.org_has_feature_core\(p_org, 'notify\.morning_digest'\)/, 'açma paket denetimli');
    assert.match(cd, /and public\.org_has_feature_core\(p_org, 'notify\.morning_digest'\)/, 'gönderim uygunluğu paket denetimli');
    assert.ok(PLAN_FEATURE_MATRIX.baslangic.includes('crm.stages_standard'));
    for (const k of ['crm.kanban', 'crm.stages_custom', 'crm.timeline']) assert.ok(!PLAN_FEATURE_MATRIX.baslangic.includes(k), `Başlangıç: ${k} yok`);
    // P2-D: yapılandırılmış talep kriterleri üç pakette; yeni kriter veritabanında paket + abonelik denetimli
    assert.equal(FEATURE_ENFORCEMENT['crm.requests'], 'db_trigger');
    for (const plan of PLAN_IDS) assert.ok(PLAN_FEATURE_MATRIX[plan].includes('crm.requests'), `${plan}: crm.requests`);
    const sc = read('supabase/pending/20261222000001_search_criteria.sql');
    assert.match(sc, /create trigger aa0_entitlement_guard before insert on public\.search_criteria\n/, 'kriter abonelik denetimi');
    assert.match(sc, /create trigger aa1_feature_guard before insert on public\.search_criteria\n\s+for each row execute function public\.feature_write_guard\('crm\.requests'\)/);
  });
});
