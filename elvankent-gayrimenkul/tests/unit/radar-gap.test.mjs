/**
 * P5-3 · Talep Radar boşluk (birim). Veritabanı davranışı tests/security/demand-radar-gap.test.mjs; ekran tests/e2e/demand-radar.spec.ts (TE-06).
 *
 *   TU-11  boşluk görünüm yardımcıları: ilan hücresi "1–4", neden metni, karşılanmamış payı yalnız görünür hücrelerden
 *   TU-12  bölüm karar sırası: not_installed → güncelleme; feature_unavailable → KARAYS Match paket kartı; too_broad ayrı; hata ayrı
 *   TU-13  adres: bosluk / ilanlar bölümleri; ilan bağlantısı ilan ekranındaki Match bölümüne (çapa var)
 *   TU-14  pending sözleşmesi: tek fonksiyon, invoker, boş search_path, stable, anon / PUBLIC yok; iki kapı; yalnız exact çift;
 *          Match kuralı tekrarlanmaz; tanımlayıcı yok; çıktıda kişi alanı yok; too_broad
 *   TU-15  ekran sözleşmesi: boşluk ayrı Suspense ile yüklenir, beklenmeyen hata yalnız bölümü etkiler; para birimi gizli
 *   TU-16  boşluk önbelleği: anahtar kullanıcı + ofis + rol + süzgeç (kullanıcılar arası paylaşım yok), 60 sn, hata saklanmaz, sınırlı
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RADAR_GAP_REASON_TEXT, RADAR_NO_SUPPLY_TEXT, RADAR_RANGE_TEXT, gapListingText, gapReasonText, gapShare } from '@/modules/crm/radar-shared';
import { RADAR_GAP_CACHE_MAX, RADAR_GAP_CACHE_TTL_MS, TtlPromiseCache, radarGapCacheKey } from '@/modules/crm/radar-cache';
import { RADAR_MATCH_ANCHOR, RADAR_SECTIONS, gapListingHref, isGapSection, parseRadarQuery, radarGapView, radarHref } from '@/modules/crm/radar-view';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const cnt = (customers) => ({ customers, suppressed: false });
const HID = { customers: null, suppressed: true };

describe('TU-11 boşluk görünüm yardımcıları', () => {
  test('ilan hücresi: bastırılmış "1–4", sayı tr-TR', () => {
    assert.equal(RADAR_RANGE_TEXT, '1–4');
    assert.equal(gapListingText(HID), '1–4');
    assert.equal(gapListingText({ customers: 3, suppressed: true }), '1–4', 'sayı alanı dolu gelse bile');
    assert.equal(gapListingText(null), '1–4');
    assert.equal(gapListingText(cnt(0)), '0');
    assert.equal(gapListingText(cnt(1234)), '1.234');
  });
  test('neden metni', () => {
    assert.equal(gapReasonText({ reason: 'no_supply' }), RADAR_NO_SUPPLY_TEXT);
    assert.equal(gapReasonText({ reason: 'no_supply' }), 'Portföyde ilan yok');
    assert.equal(gapReasonText({ reason: 'no_match' }), 'İlan var, kriterlere uyan yok');
    assert.equal(gapReasonText({ reason: null }), '');
    assert.deepEqual(Object.keys(RADAR_GAP_REASON_TEXT).sort(), ['no_match', 'no_supply']);
  });
  test('karşılanmamış payı yalnız iki hücre görünürken', () => {
    assert.equal(gapShare({ active: cnt(23), unmet: cnt(15) }), 65.2);
    assert.equal(gapShare({ active: cnt(7), unmet: HID }), null);
    assert.equal(gapShare({ active: HID, unmet: cnt(0) }), null);
    assert.equal(gapShare({ active: cnt(0), unmet: cnt(0) }), null);
    assert.equal(gapShare({ active: cnt(10), unmet: cnt(0) }), 0);
  });
});

describe('TU-12 boşluk bölümü karar sırası', () => {
  test('her hata kendi kartına; hata yoksa içerik', () => {
    assert.equal(radarGapView(null), 'ok');
    assert.equal(radarGapView('not_installed'), 'pending');
    assert.equal(radarGapView('feature_unavailable'), 'upgrade', 'sekme açık olduğuna göre eksik paket KARAYS Match');
    assert.equal(radarGapView('forbidden'), 'forbidden');
    assert.equal(radarGapView('subscription_suspended'), 'suspended');
    assert.equal(radarGapView('too_broad'), 'too_broad');
    assert.equal(radarGapView('invalid_filter'), 'invalid_filter');
    assert.equal(radarGapView('invalid_range'), 'failed');
    assert.equal(radarGapView('failed'), 'failed');
  });
  test("sunucu modülü too_broad sınıflar ve boşluk RPC'sini çağırır", () => {
    const src = read('src/modules/crm/radar.ts');
    assert.match(src, /if \(\/too_broad\/\.test\(m\)\) return 'too_broad';/);
    assert.ok(src.indexOf("return 'too_broad'") < src.indexOf("code === '42501'"), "too_broad forbidden'dan önce");
    assert.match(src, /rpc\('crm_radar_gap', \{ p_org: ctx\.org\.id, p_filters: filters \}\)/);
    assert.match(src, /console\.error\('\[radar\] crm_radar_gap', error\.code\)/);
  });
  test('Match paketi kartı ve too_broad yönlendirmesi', async () => {
    const v = await turkceKaynak('src/components/admin/radar/radar-gap.tsx');
    assert.match(v, /Karşılanmamış talep KARAYS Match ile çalışır/);
    assert.match(v, /Bir ilçe seçin ya da kapsamı "Kendi müşterilerim" yapın/);
    assert.match(v, /radarHref\(q, \{ kapsam: 'benim' \}\)/);
    assert.match(v, /Talep Radar'ın diğer bölümleri etkilenmedi/);
  });
});

describe('TU-13 adres ve bağlantılar', () => {
  test('bosluk ve ilanlar bölümleri', () => {
    assert.deepEqual([...RADAR_SECTIONS], ['genel', 'profil', 'egilim', 'bosluk', 'ilanlar']);
    for (const s of ['bosluk', 'ilanlar']) {
      const q = parseRadarQuery({ bolum: s, il: '6' });
      assert.equal(q.section, s);
      assert.deepEqual(q.notices, []);
      assert.equal(isGapSection(q.section), true);
      assert.equal(radarHref(q), `/admin/analitik?sekme=talep&bolum=${s}&il=6`);
    }
    for (const s of ['genel', 'profil', 'egilim']) assert.equal(isGapSection(s), false);
  });
  test('ilan → ilan ekranındaki Match bölümü', async () => {
    assert.equal(gapListingHref('3f1c0e2a-0000-4000-8000-000000000001'), '/admin/ilanlar/3f1c0e2a-0000-4000-8000-000000000001#uygun-musteriler');
    assert.equal(gapListingHref('a/b?c'), '/admin/ilanlar/a%2Fb%3Fc#uygun-musteriler');
    const page = await turkceKaynak('src/app/admin/(panel)/ilanlar/[id]/page.tsx');
    assert.ok(page.includes(`id="${RADAR_MATCH_ANCHOR}"`), 'çapa ilan ekranında');
    assert.match(page, /id="uygun-musteriler"\s+title="Uygun müşteriler"/);
  });
});

describe('TU-14 pending sözleşmesi', () => {
  const sql = read('supabase/pending/20270517000001_demand_radar_gap.sql');
  const code = sql
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
  test('tek fonksiyon: invoker, boş search_path, stable; anon / PUBLIC yok', () => {
    assert.deepEqual(
      [...code.matchAll(/create or replace function public\.(\w+)/g)].map((m) => m[1]),
      ['crm_radar_gap'],
    );
    const fn = code.slice(code.indexOf('create or replace function public.crm_radar_gap'));
    assert.match(fn, /\nstable\nsecurity invoker\nset search_path = ''\n/);
    assert.doesNotMatch(code, /security definer/i);
    assert.match(code, /revoke all on function public\.crm_radar_gap\(uuid, jsonb\) from public, anon;/);
    assert.match(code, /grant execute on function public\.crm_radar_gap\(uuid, jsonb\) to authenticated;/);
    assert.doesNotMatch(code, /create (table|index|policy|view|materialized)|insert into|alter table/i, 'yeni nesne / veri yok');
  });
  test('iki kapı, ortak süzgeç, yalnız exact; Match kuralı tekrarlanmaz', () => {
    assert.match(
      code,
      /perform public\._crm_radar_gate\(p_org\);\n\s+perform public\._crm_match_gate\(p_org\);\n\s+select \* into f from public\._crm_radar_filters\(p_filters\);/,
    );
    assert.match(code, /from public\._crm_match_pairs\(p_org, null, null\) m/);
    assert.match(code, /cross join lateral public\._crm_match_pairs\(p_org, cand\.criteria_id, null\) m/);
    assert.match(code, /where mp\.kind = 'exact'/);
    assert.doesNotMatch(code, /'near'/, 'yakın eşleşme hiçbir yerde kullanılmaz');
    assert.doesNotMatch(code, /budget_max \* 1\.1|budget_min \* 0\.9|t_budget|t_loc/, 'kural metni kopyalanmaz');
    assert.match(code, /ex as materialized/);
    assert.match(code, /raise exception 'too_broad'/);
    // Ölçek sınırı kapsama duyarlı: ofis genelini görmeyen (own / own_pool) çağıranda daha düşük tam yol sınırı ve ön süzgeç ağırlığı
    assert.match(code, /v_full_cap bigint := 1500000;/);
    assert.match(code, /if not \(p_org in \(select public\.crm_all_org_ids\(\)\)\) then\s+v_full_cap := 800000;\s+v_pre_weight := 1\.2;/);
    assert.match(code, /v_pre \* \(v_pub \+ 6000\) \* v_pre_weight > v_pre_cap/);
  });
  test('çıktıda kişi alanı yok; k = 5 hücreleri ve ikincil bastırma', () => {
    for (const k of ['customer_id', 'criteria_id', 'full_name', 'phone', 'email', 'notes']) {
      assert.doesNotMatch(code.slice(code.indexOf("select jsonb_build_object(\n    'meta'")), new RegExp(`'${k}'`), k);
    }
    assert.match(code, /'k', 5/);
    assert.equal(code.match(/public\._crm_radar_secondary\(jsonb_build_array\(/g)?.length, 2, 'üst kart ve bölge bölüntüsü');
    assert.doesNotMatch(code, /_crm_radar_cell\(/, 'kriter sayısı yok');
    assert.match(code, /limit v_top/);
  });
  test('geri dönüş başlığı', () => {
    assert.match(sql, /GERİ DÖNÜŞ: \(demand_radar_gap\/05_rollback\.sql\)\n--   drop function if exists public\.crm_radar_gap\(uuid, jsonb\);/);
  });
});

describe('TU-15 ekran sözleşmesi', () => {
  test('boşluk ayrı Suspense; beklenmeyen hata yalnız bölümü etkiler', async () => {
    const page = await turkceKaynak('src/app/admin/(panel)/analitik/page.tsx');
    assert.match(
      page,
      /<Suspense key=\{radarSearch\(q, \{\}, false\)\.toString\(\)\} fallback=\{<RadarGapSkeleton q=\{q\} \/>\}>\s*<RadarGapSection ctx=\{ctx\} q=\{q\} visibility=\{visibility\} \/>/,
    );
    const v = await turkceKaynak('src/components/admin/radar/radar-gap.tsx');
    assert.match(v, /try \{\s*res = await getDemandGap\(ctx, radarRpcFilters\(q\.filters\)\);\s*\} catch \{/);
    assert.match(v, /role=\{view === 'failed' \? 'alert' : 'status'\}/);
    assert.doesNotMatch(v, /text-white|bg-white/);
    assert.match(v, /Yalnız tam eşleşme sayılır:/);
    assert.match(v, /motion-reduce:animate-none/);
  });
  test('para birimi boşluk bölümlerinde gösterilmez', async () => {
    const v = await turkceKaynak('src/components/admin/radar/radar-sections.tsx');
    assert.match(v, /q\.section !== 'egilim' && !isGapSection\(q\.section\) && \(/);
  });
});

describe('TU-16 boşluk önbelleği (kullanıcıya özel, 60 sn)', () => {
  const f = { listing_type: 'sale', category: null, city_id: 6, district_id: null, scope: 'office' };
  test('anahtar: kullanıcı, ofis, rol ve süzgeç ayrı; varsayılan yazımlar aynı; para birimi anahtara girmez', () => {
    const k = radarGapCacheKey('u1', 'o1', 'owner', f);
    assert.notEqual(k, radarGapCacheKey('u2', 'o1', 'owner', f), 'başka kullanıcı');
    assert.notEqual(k, radarGapCacheKey('u1', 'o2', 'owner', f), 'başka ofis');
    assert.notEqual(k, radarGapCacheKey('u1', 'o1', 'agent', f), 'rol değişince');
    assert.notEqual(k, radarGapCacheKey('u1', 'o1', 'owner', { ...f, city_id: 7 }));
    assert.notEqual(k, radarGapCacheKey('u1', 'o1', 'owner', { ...f, scope: 'mine' }));
    assert.notEqual(k, radarGapCacheKey('u1', 'o1', 'owner', { ...f, listing_type: 'rent' }));
    assert.equal(k, radarGapCacheKey('u1', 'o1', 'owner', { listing_type: 'sale', city_id: 6, currency: 'USD' }), 'eksik = varsayılan');
    // Ayırıcı içeren değerler birbirine karışmaz (JSON dizisi)
    assert.notEqual(radarGapCacheKey('a","b', 'c', 'owner', f), radarGapCacheKey('a', 'b","c', 'owner', f));
    assert.notEqual(radarGapCacheKey('u1', 'o1', 'agent/own', f), radarGapCacheKey('u1', 'o1', 'agent/all', f), 'kapsam değişince');
    const src = read('src/modules/crm/radar.ts');
    assert.match(src, /radarGapCacheKey\(ctx\.user\.id, ctx\.org\.id, `\$\{ctx\.role\}\/\$\{mode\.scope\}`, filters\)/);
    assert.match(src, /\(r\) => r\.error === null/, 'yalnız başarılı sonuç saklanır');
    assert.equal(RADAR_GAP_CACHE_TTL_MS, 60_000);
    assert.ok(RADAR_GAP_CACHE_MAX > 0 && RADAR_GAP_CACHE_MAX <= 1000);
  });
  test('süre: 60 sn içinde aynı sonuç, sonra yeniden hesap; eşzamanlı istek tek hesap', async () => {
    let t = 0;
    let calls = 0;
    const c = new TtlPromiseCache(60_000, 10, () => t);
    const load = async () => ({ n: ++calls, error: null });
    const keep = (r) => r.error === null;
    const [a, b] = await Promise.all([c.get('k', load, keep), c.get('k', load, keep)]);
    assert.equal(calls, 1, 'eşzamanlı istekler birleşir');
    assert.equal(a, b);
    t = 59_999;
    assert.equal((await c.get('k', load, keep)).n, 1);
    t = 60_000;
    assert.equal((await c.get('k', load, keep)).n, 2, 'süre doldu');
    assert.equal((await c.get('other', load, keep)).n, 3, 'başka anahtar ayrı');
  });
  test('hata saklanmaz; atılan hata saklanmaz; boyut sınırlı', async () => {
    let calls = 0;
    const c = new TtlPromiseCache(60_000, 3, () => 0);
    const keep = (r) => r.error === null;
    await c.get('e', async () => ({ error: 'failed', n: ++calls }), keep);
    await c.get('e', async () => ({ error: 'failed', n: ++calls }), keep);
    assert.equal(calls, 2);
    await assert.rejects(c.get('x', async () => Promise.reject(new Error('ağ')), keep));
    assert.equal(c.size, 0);
    for (const k of ['a', 'b', 'c', 'd']) await c.get(k, async () => ({ error: null }), keep);
    assert.equal(c.size, 3, 'en eski atılır');
    let again = 0;
    await c.get('a', async () => ({ error: null, again: ++again }), keep);
    assert.equal(again, 1, 'atılan anahtar yeniden hesaplanır');
  });
});

test('TU-17 boşluk önbelleği: match.core görünmüyorsa önbellek atlanır; anahtarda rol/kapsam', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../../src/modules/crm/radar.ts', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export async function getDemandGap'));
  assert.match(fn, /if \(!ctx\.hasFeature\('match\.core'\)\) return compute\(\);/);
  assert.match(fn, /radarGapCacheKey\(ctx\.user\.id, ctx\.org\.id, `\$\{ctx\.role\}\/\$\{mode\.scope\}`, filters\)/);
  assert.ok(fn.indexOf("hasFeature('match.core')") < fn.indexOf('gapCache.get'), 'paket denetimi önbellekten önce');
});
