/**
 * Çok kayıtlı ofis: uzun kimlik listesi adresi taşırmaz (414 → HTTP 500), istek başına 1.000 satır sınırı sayıları ve listeleri
 * sessizce eksiltmez. Gerçek modüller, gerçek istemci, sahte PostgREST (tests/support/postgrest-fake.mjs).
 * Çalıştırma: npm run test:unit
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const ORG = uuid(1);
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const ctxOf = (supabase, extra = {}) => ({ supabase, org: { id: ORG, slug: 'ofis' }, user: { id: uuid(2) }, can: () => true, hasFeature: () => true, canUseFeature: () => true, ...extra });

describe('YH-1 talep araması', async () => {
  const { listLeads } = await import('@/modules/crm/admin-queries');
  const run = async (filters, customers = times(1000, (i) => ({ id: uuid(i + 10) }))) => {
    const fake = postgrestFake(({ table }) => (table === 'customers' ? customers : { rows: [], count: 1240 }));
    const result = await listLeads(ctxOf(fake.supabase), { page: 1, ...filters });
    return { result, calls: fake.calls, lead: fake.calls.find((c) => c.table === 'leads') };
  };

  test('YH-1a çok müşteriyle eşleşen ad: adres taşmaz, müşteri koşulu aynı sorgudadır, toplam kesilmez', async () => {
    const { result, calls, lead } = await run({ q: 'ilknur' });
    assert.equal(result.total, 1240);
    assert.deepEqual(calls.map((c) => c.table), ['leads'], 'ayrı müşteri kimliği sorgusu yok');
    assert.equal(lead.params.get('customer_id'), null);
    assert.match(lead.params.get('select'), /customer:customers!inner\(/);
    assert.match(lead.params.get('customer.or'), /^\(full_name\.imatch\."[^"]+",email\.ilike\.\*ilknur\*\)$/);
  });
  test('YH-1b telefon parçası yalnız dört rakamdan sonra aranır; ofis, çöp, süzgeç ve sayfa koşulları korunur', async () => {
    const { lead } = await run({ q: '0532 111', status: 'new', assigned: 'me', page: 3 });
    assert.match(lead.params.get('customer.or'), /,phone_key\.like\.\*0532111\*\)$/);
    assert.equal(lead.params.get('organization_id'), `eq.${ORG}`);
    assert.equal(lead.params.get('customer.organization_id'), `eq.${ORG}`);
    assert.equal(lead.params.get('deleted_at'), 'is.null');
    assert.equal(lead.params.get('status'), 'eq.new');
    assert.equal(lead.params.get('assigned_to'), `eq.${uuid(2)}`);
    assert.equal(lead.params.get('order'), 'created_at.desc,id.asc');
    assert.equal(lead.params.get('offset'), '50');
  });
  test('YH-1c arama yokken (ya da tek harfte) müşteri birleştirmesi satır düşürmez', async () => {
    for (const q of [undefined, 'i']) {
      const { lead } = await run({ q });
      assert.match(lead.params.get('select'), /customer:customers\(/);
      assert.doesNotMatch(lead.params.get('select'), /!inner/);
      assert.equal(lead.params.get('customer.or'), null);
      assert.equal(lead.params.get('customer.organization_id'), null);
    }
  });
});

/** Herkese açık okumalar kendi istemcisini kurar: ağ çağrısı sahte PostgREST'e yönlendirilir */
async function withPublicFake(answer, run) {
  const fake = postgrestFake(answer);
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    return { result: await run(), calls: fake.calls };
  } finally {
    globalThis.fetch = original;
  }
}

describe('YH-2 site haritası ve yayındaki ilan sayıları', async () => {
  const { getInventoryCounts, getSitemapProperties } = await import('@/modules/properties/queries');

  test('YH-2a site haritası 1.000 ilanda kesilmez; süzgeç ve sıra korunur, sayfa sırası kararlıdır', async () => {
    const all = times(2300, (i) => ({ slug: `ilan-${i}`, updated_at: '2026-12-01T00:00:00Z' }));
    const { result, calls } = await withPublicFake(() => all, () => getSitemapProperties(ORG));
    assert.equal(new Set(result.map((p) => p.slug)).size, 2300);
    assert.deepEqual(calls.map((c) => c.params.get('offset') ?? '0'), ['0', '1000', '2000']);
    for (const c of calls) {
      assert.equal(c.params.get('order'), 'updated_at.desc,id.asc');
      assert.deepEqual([c.params.get('organization_id'), c.params.get('status'), c.params.get('deleted_at'), c.params.get('is_demo')], [`eq.${ORG}`, 'eq.published', 'is.null', 'eq.false']);
    }
  });
  test('YH-2b ana sayfa sayıları bütün yayındaki ilanlardan', async () => {
    const all = times(2300, (i) => ({ listing_type: i % 2 ? 'sale' : 'rent', category: 'konut', type: { slug: 'daire' } }));
    const { result, calls } = await withPublicFake(() => all, () => getInventoryCounts(ORG));
    assert.equal(result.total, 2300);
    assert.deepEqual(result.byListingType, { sale: 1150, rent: 1150 });
    assert.equal(result.combos['sale:daire'], 1150);
    for (const c of calls) assert.deepEqual([c.params.get('order'), c.params.get('status'), c.params.get('deleted_at')], ['id.asc', 'eq.published', 'is.null']);
  });
  test('YH-2c sayfalardan biri okunamazsa yarım sayı gösterilmez (var olan boş durum)', async () => {
    const answer = ({ params }) => (params.get('offset') === '1000' ? { status: 500, body: { code: '57014', message: 'zaman aşımı' } } : times(2300, () => ({ slug: 'x', updated_at: 'y', listing_type: 'sale', category: 'konut', type: null })));
    assert.deepEqual((await withPublicFake(answer, () => getSitemapProperties(ORG))).result, []);
    assert.equal((await withPublicFake(answer, () => getInventoryCounts(ORG))).result.total, 0);
  });
  test('YH-2d tam 1.000 ilanda fazladan yalnız bir boş sayfa sorulur; daha azında tek istek', async () => {
    const run = (n) => withPublicFake(() => times(n, (i) => ({ slug: `i${i}`, updated_at: 'y' })), () => getSitemapProperties(ORG));
    assert.equal((await run(1000)).calls.length, 2);
    assert.equal((await run(999)).calls.length, 1);
  });
});

describe('YH-3 "Fiyatı düşenler" süzgeci', async () => {
  const { searchProperties } = await import('@/modules/properties/queries');
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  /** valid: rozet kuralına uyan düşüş; invalid: yayından önce (taslakta) düzeltilmiş fiyat */
  const candidates = (valid, invalid, extra = {}) =>
    times(valid + invalid, (i) => ({ id: uuid(i + 10), status: 'published', price: 90, price_previous: 100, currency: 'TRY', published_at: ago(i < valid ? 40 : 1), price_dropped_at: ago(5), ...extra }));
  const run = async (rows, currencies = []) => {
    const answer = ({ params }) => {
      const select = params.get('select') ?? '';
      if (select === 'id,price_previous_currency') return currencies.filter((c) => params.get('id').includes(c.id));
      return select.startsWith('id,status,price,') ? rows : { rows: [], count: 777 };
    };
    const { result, calls } = await withPublicFake(answer, () => searchProperties(ORG, { priceDrop: true, page: 1 }));
    const list = calls.find((c) => (c.params.get('select') ?? '').includes('cover:'));
    return { result, calls, list, ids: (key) => (list.params.getAll('id').find((v) => v.startsWith(key)) ?? '').match(/[0-9a-f-]{36}/g) ?? [] };
  };

  test('YH-3a az düşüşte yalnız uyan kimlikler sorulur', async () => {
    const { ids, list } = await run(candidates(3, 2));
    assert.deepEqual(ids('in.'), [uuid(10), uuid(11), uuid(12)]);
    assert.equal(list.params.get('price_dropped_at'), null);
  });
  test('YH-3b çok düşüşte adres taşmaz ve sonuç eksilmez: aday kümesi sorulur, uymayanlar dışlanır', async () => {
    const { result, ids, list } = await run(candidates(1500, 4));
    assert.equal(result.total, 777);
    assert.deepEqual(ids('in.'), [], 'uyan 1.500 kimlik adrese yazılmaz');
    assert.deepEqual(ids('not.in.'), times(4, (i) => uuid(i + 1510)));
    assert.match(list.params.get('price_dropped_at'), /^gte\./);
    assert.deepEqual([list.params.get('organization_id'), list.params.get('status'), list.params.get('deleted_at')], [`eq.${ORG}`, 'eq.published', 'is.null']);
  });
  test('YH-3c çok düşüş, uymayan yok: dışlama yazılmaz', async () => {
    const { ids, list } = await run(candidates(300, 0));
    assert.deepEqual([ids('in.'), ids('not.in.')], [[], []]);
    assert.match(list.params.get('price_dropped_at'), /^gte\./);
  });
  test('YH-3d uyan da uymayan da çoksa en yeni düşüşlerle sınırlanır; adres yine taşmaz', async () => {
    const { ids } = await run(candidates(400, 400));
    assert.deepEqual(ids('in.'), times(100, (i) => uuid(i + 10)));
  });
  test('YH-3e dövizli çok ilanda önceki para birimi parça parça okunur', async () => {
    const rows = candidates(450, 0, { currency: 'USD' });
    const { calls, ids } = await run(rows, rows.slice(0, 449).map((r) => ({ id: r.id, price_previous_currency: 'USD' })));
    assert.equal(calls.filter((c) => c.params.get('select') === 'id,price_previous_currency').length, 5);
    assert.deepEqual(ids('not.in.'), [uuid(459)], 'para birimi bilinmeyen ilan düşüş sayılmaz');
  });
});

describe('YH-4 satış aşamalarındaki açık talep sayısı', async () => {
  const { openLeadCounts } = await import('@/modules/crm/pipeline');
  const stages = [{ id: uuid(101) }, { id: uuid(102) }, { id: uuid(103) }];

  test('YH-4a her aşamanın sayısı ayrı ve tam sayılır; satır okunmaz', async () => {
    const totals = { [uuid(101)]: 4200, [uuid(102)]: 966, [uuid(103)]: 0 };
    const { calls, supabase } = postgrestFake(({ params }) => ({ rows: [], count: totals[params.get('stage_id').slice(3)] }));
    const counts = await openLeadCounts(ctxOf(supabase), stages);
    assert.deepEqual(Object.fromEntries(counts), totals);
    for (const c of calls) {
      assert.equal(c.method, 'HEAD');
      assert.deepEqual([c.params.get('organization_id'), c.params.get('outcome')], [`eq.${ORG}`, 'is.null']);
      assert.equal(c.params.get('deleted_at'), null, 'çöp kutusundakiler dahil (arşivleme kuralıyla aynı)');
    }
  });
  test('YH-4b sayı okunamazsa 0 gösterilmez, hata verilir', async () => {
    const { supabase } = postgrestFake(({ params }) => (params.get('stage_id').endsWith('102') ? { status: 500, body: { code: '57014', message: 'x' } } : []));
    await assert.rejects(openLeadCounts(ctxOf(supabase), stages), /Aşama talep sayıları yüklenemedi/);
  });
  test('YH-4c ekran bu sayıyı kullanır', () => {
    const page = readFileSync(new URL('../../src/app/admin/(panel)/satis/asamalar/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /const open = await openLeadCounts\(ctx, stages\);/);
    assert.doesNotMatch(page, /\.from\('leads'\)/);
  });
});

describe('YH-5 dışa aktarma', async () => {
  const { EXPORT_MAX_ROWS, afterRow, exportFile, loadExportRows } = await import('@/modules/export/rows');
  // Satır i: her 3 satır aynı anda oluşturulmuş (sayfa sınırı eşit zamanlara denk gelir)
  const row = (i) => ({ id: uuid(i), created_at: `t${Math.floor(i / 3)}`, no: i });
  const source = (n) => async (after, limit) => {
    const from = after ? Number(after.id.slice(-12)) + 1 : 0;
    return { data: times(Math.max(0, Math.min(limit, n - from)), (i) => row(from + i)), error: null };
  };
  const text = (parts) => new Response(parts).text();
  const columns = [{ key: 'no', label: 'No' }, { key: 'ad', label: 'Ad' }];
  const file = (loaded, format) => exportFile({ entity: 'talepler', columns, format, base: 'ofis-talepler-2026-12-23', ...loaded });

  test('YH-5a 10.000 kayıttan sonrası da gelir; sınırın altında kesildi denmez', async () => {
    const r = await loadExportRows(source(11_200));
    assert.equal(r.rows.length, 11_200);
    assert.equal(r.rows.at(-1).no, 11_199);
    assert.equal(r.truncated, false);
  });
  test('YH-5b tam sınırda kesilmiş sayılmaz; bir fazlasında sayılır ve satır sayısı sınırda kalır', async () => {
    assert.equal(EXPORT_MAX_ROWS, 50_000);
    const exact = await loadExportRows(source(EXPORT_MAX_ROWS));
    assert.deepEqual([exact.rows.length, exact.truncated], [50_000, false]);
    const over = await loadExportRows(source(EXPORT_MAX_ROWS + 1));
    assert.deepEqual([over.rows.length, over.truncated], [50_000, true]);
  });
  test('YH-5c bir sayfa okunamazsa yarım dosya verilmez', async () => {
    await assert.rejects(loadExportRows(async (after) => (after ? { data: null, error: { message: 'zaman aşımı' } } : { data: times(1000, row), error: null })), /zaman aşımı/);
  });
  test('YH-5g süre bütçesi dolunca okuma durur ve dosya eksik sayılır; bütçe içinde biten okuma eksik sayılmaz', async () => {
    let t = 0;
    const slow = await loadExportRows(source(9000), () => (t += 15_000));
    assert.deepEqual([slow.rows.length, slow.truncated], [3000, true]);
    t = 0;
    const last = await loadExportRows(source(2500), () => (t += 15_000));
    assert.deepEqual([last.rows.length, last.truncated], [2500, false]);
    t = 0;
    const whole = await loadExportRows(source(3000), () => (t += 15_000));
    assert.deepEqual([whole.rows.length, whole.truncated], [3000, false], 'süre dolduğunda kayıtlar tam bittiyse dosya eksik değildir');
  });
  test('YH-5h sonraki sayfa atlama sayısıyla değil son satırdan sorulur (eşit zamanda kimlikle); araya giren silme satır atlatmaz', async () => {
    const { calls, supabase } = postgrestFake(() => []);
    const at = '2026-12-01T10:00:00.123456+00:00';
    await afterRow(supabase.from('leads').select('id, created_at').eq('organization_id', ORG), null, 1000);
    await afterRow(supabase.from('leads').select('id, created_at').eq('organization_id', ORG), { created_at: at, id: uuid(9) }, 1000);
    const [first, next] = calls.map((c) => c.params);
    for (const p of [first, next]) assert.deepEqual([p.get('order'), p.get('limit'), p.get('offset'), p.get('organization_id')], ['created_at.desc,id.asc', '1000', null, `eq.${ORG}`]);
    assert.equal(first.get('or'), null);
    assert.equal(next.get('created_at'), `lte.${at}`);
    assert.equal(next.get('or'), `(created_at.lt."${at}",id.gt.${uuid(9)})`);
  });
  test('YH-5d kesilen dosya bunu adında ve içinde söyler; tam dosyanın biçimi değişmez', async () => {
    const rows = [{ no: 1, ad: 'İnci' }, { no: 2, ad: '=1+1' }];
    const csv = file({ rows, truncated: false }, 'csv');
    assert.equal(csv.filename, 'ofis-talepler-2026-12-23.csv');
    // text() baştaki BOM'u atar; baytlarda durduğu ayrıca denetlenir
    assert.equal(await text(csv.body), "No;Ad\r\n1;İnci\r\n2;'=1+1\r\n");
    const bytes = new Uint8Array(await new Response(file({ rows, truncated: false }, 'csv').body).arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
    const json = JSON.parse(await text(file({ rows, truncated: false }, 'json').body));
    assert.deepEqual([json.entity, json.count, json.rows, 'truncated' in json], ['talepler', 2, [{ no: 1, ad: 'İnci' }, { no: 2, ad: '=1+1' }], false]);

    const cutCsv = file({ rows, truncated: true }, 'csv');
    assert.equal(cutCsv.filename, 'ofis-talepler-2026-12-23-EKSIK-ilk-2-kayit.csv');
    assert.match(await text(cutCsv.body), /\r\nUYARI: Bu dosya eksiktir\. En yeni 2 kayıt yazıldı, daha eski kayıtlar dosyada yok\.\r\n$/);
    const cutJson = JSON.parse(await text(file({ rows, truncated: true }, 'json').body));
    assert.equal(cutJson.truncated, true);
    assert.match(cutJson.warning, /Bu dosya eksiktir/);
  });
  test('YH-5e büyük dosya parça parça gönderilir, içerik bozulmaz', async () => {
    const rows = times(5000, (i) => ({ no: i, ad: 'Şğıİöü'.repeat(10) }));
    const parts = [];
    for await (const c of file({ rows, truncated: false }, 'csv').body) parts.push(c);
    assert.ok(parts.length > 5, `${parts.length} parça`);
    assert.equal(Buffer.concat(parts).toString('utf8').split('\r\n').length, 5002);
  });
  test('YH-5f uç bu yükleyiciyi kullanır; kesilme denetim kaydına da yazılır', () => {
    const route = readFileSync(new URL('../../src/app/api/admin/export/[entity]/route.ts', import.meta.url), 'utf8');
    assert.equal(route.match(/loadExportRows\(\(after, limit\) =>/g).length, 3);
    assert.match(route, /metadata: \{ entity, format, rows: rows\.length, truncated \}/);
    assert.doesNotMatch(route, /10_000/);
  });
});

describe('YH-6 müşteri kartındaki eşleşmeler', async () => {
  const { getCriteriaMatches } = await import('@/modules/crm/match');
  const { getMatchMarks } = await import('@/modules/crm/match-events');

  test('YH-6a çok ölçütlü müşteride ilan bilgisi parça parça okunur; adres taşmaz, sonuç eksilmez', async () => {
    const criteria = times(6, (i) => uuid(i + 1));
    const answer = ({ table, params, body }) => {
      if (table === 'rpc/crm_match_for_criteria') {
        const k = criteria.indexOf(JSON.parse(body).p_criteria);
        return { status: 200, body: { exact_count: 50, matches: times(50, (i) => ({ property_id: uuid(1000 + k * 50 + i), kind: 'exact', checks: {}, currency: 'TRY' })) } };
      }
      return params.get('id').match(/[0-9a-f-]{36}/g).map((id) => ({ id, title: `Başlık ${id}`, reference_no: 'A-1', rooms_label: null }));
    };
    const { calls, supabase } = postgrestFake(answer);
    const { byCriteria } = await getCriteriaMatches(ctxOf(supabase), criteria);
    const items = Object.values(byCriteria).flatMap((c) => c.items);
    assert.equal(items.length, 300);
    assert.ok(items.every((m) => m.title === `Başlık ${m.propertyId}`));
    assert.equal(calls.filter((c) => c.table === 'properties').length, 3);
  });
  test('YH-6b danışman işaretleri 1.000 satırda kesilmez (kesilen işaret "yeni" görünür, sürüm uyuşmazlığı verirdi)', async () => {
    const rows = times(1500, (i) => ({ criteria_id: uuid(1), property_id: uuid(i + 10), status: 'forwarded', version: 3 }));
    const { calls, supabase } = postgrestFake(() => rows);
    const marks = await getMatchMarks(ctxOf(supabase), [uuid(1)]);
    assert.equal(marks.size, 1500);
    assert.ok(calls.every((c) => c.params.get('order') === 'id.asc'));
  });
});

describe('YH-7 Bugün ekranı: ekipteki geciken / bugünkü görev sayısı', async () => {
  const { getTodayData } = await import('@/modules/crm/today');

  test('YH-7a 1.000 açık görevden sonrası da sayılır', async () => {
    const [a, b] = [uuid(2), uuid(3)];
    const team = times(2400, (i) => ({ assigned_to: i % 2 ? a : b, due_at: '2020-01-01T10:00:00Z', all_day: false }));
    const { calls, supabase } = postgrestFake(({ table, params }) => {
      if (table === 'rpc/list_org_members') return [a, b].map((id) => ({ user_id: id, full_name: id, status: 'active' }));
      if (table === 'tasks' && params.get('select') === 'assigned_to,due_at,all_day') return team;
      return [];
    });
    const today = await getTodayData(ctxOf(supabase, { role: 'owner' }));
    assert.deepEqual(today.team?.map((m) => m.overdue), [1200, 1200]);
    const pages = calls.filter((c) => c.params.get('select') === 'assigned_to,due_at,all_day');
    assert.deepEqual(pages.map((c) => [c.params.get('order'), c.params.get('organization_id'), c.params.get('status')]), times(3, () => ['id.asc', `eq.${ORG}`, 'eq.open']));
  });
});

describe('YH-8 içerik yönetimi', async () => {
  const { postCounts } = await import('@/modules/content/admin-queries');

  test('YH-8a yazı sayıları 1.000 yazıda kesilmez', async () => {
    const { supabase } = postgrestFake(() => times(1200, (i) => ({ status: i < 700 ? 'published' : 'draft', published_at: '2020-01-01T00:00:00Z', deleted_at: i % 100 ? null : '2020-01-01T00:00:00Z' })));
    assert.deepEqual(await postCounts(ctxOf(supabase)), { all: 1188, draft: 495, published: 693, scheduled: 0, cop: 12 });
  });
});

describe('YH-9 KARAYS konsolu', async () => {
  const { listCustomers } = await import('@/modules/platform/customers');
  const { listPlatformSites } = await import('@/modules/platform/queries');
  const { listOpenEndedOrgIds } = await import('@/modules/billing/open-ended');
  const { familyUsage } = await import('@/modules/platform/design-access');
  const N = 1300;

  test('YH-9a organizasyon, müşteri durumu, site ve süresiz abonelik listeleri 1.000 ofiste kesilmez', async () => {
    const { calls, supabase } = postgrestFake(({ table }) =>
      table === 'rpc/platform_organizations'
        ? times(N, (i) => ({ id: uuid(i), name: `Ofis ${i}`, slug: `o${i}`, status: 'active' }))
        : table === 'rpc/platform_customer_overview'
          ? times(N, (i) => ({ organization_id: uuid(i), owner_email: `s${i}@example.test`, owner_user_id: uuid(i) }))
          : table === 'rpc/platform_sites'
            ? times(N, (i) => ({ organization_id: uuid(i) }))
            : times(N, (i) => uuid(i)),
    );
    const session = { supabase, user: { id: uuid(2) } };
    const customers = await listCustomers(session);
    assert.equal(customers.length, N);
    assert.equal(customers.at(-1).ownerEmail, `s${N - 1}@example.test`);
    assert.equal((await listPlatformSites(session)).length, N);
    assert.equal((await listOpenEndedOrgIds(session)).size, N);
    const order = (table) => calls.find((c) => c.table === `rpc/${table}`).params.get('order');
    assert.equal(order('platform_organizations'), 'is_default.desc,created_at.asc,id.asc');
    assert.equal(order('platform_sites'), 'is_default.desc,name.asc,organization_id.asc');
    assert.equal(order('platform_customer_overview'), 'organization_id.asc');
  });
  test('YH-9b tasarım kataloğu: kullanan site sayısı ofis kimlikleri adrese yazılmadan sayılır', async () => {
    const { calls, supabase } = postgrestFake(() => times(N, (i) => ({ published: { style: { origin: { family: i % 2 ? 'a' : 'b' } } } })));
    assert.deepEqual(Object.fromEntries(await familyUsage(supabase)), { a: 650, b: 650 });
    assert.ok(calls.every((c) => c.table === 'site_configs' && c.params.get('organization_id') === null && c.params.get('order') === 'organization_id.asc'));
    const page = readFileSync(new URL('../../src/app/platform/(konsol)/siteler/tasarim-katalogu/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /familyUsage\(session\.supabase\)/);
  });
  test('YH-9c platform_sites yalnız sayfalayan işlevden okunur', () => {
    for (const p of ['page.tsx', 'siteler/page.tsx', 'siteler/tasarim-katalogu/page.tsx']) {
      const src = readFileSync(new URL(`../../src/app/platform/(konsol)/${p}`, import.meta.url), 'utf8');
      assert.doesNotMatch(src, /rpc\(["']platform_sites["']\)/, p);
    }
  });
});

test('YH-10 organizasyon ayrıntısı: kullanıcı listesi 500 kişide kesilince üye yokmuş ya da not yazarı silinmiş gibi yazılmaz', async () => {
  const src = await turkceKaynak('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
  // platform_users en yeni 500 hesabı döndürür (veritabanı sınırı): sahip e-postası ofis satırından, eksik üye sayısı açıkça
  assert.match(src, /email=\{invitation\?\.email \?\? owner\?\.email \?\? org\.ownerEmail\}/);
  assert.match(src, /const membersCut = \(usersRes\.data\?\.length \?\? 0\) >= USER_LIST_LIMIT;/);
  assert.match(src, /n\.author_id \? \(emails\.get\(n\.author_id\) \?\? 'KARAYS ekibi'\) : 'silinmiş kullanıcı'/);
});

test('YH-11 okunamayan sayılar sessizce 0 olmaz: günlükte iz kalır, hata iletisi ve kişisel veri yazılmaz', async () => {
  const { listPlatformSites } = await import('@/modules/platform/queries');
  const { familyUsage } = await import('@/modules/platform/design-access');
  const { postCounts } = await import('@/modules/content/admin-queries');
  const { supabase } = postgrestFake(() => ({ status: 500, body: { code: '57014', message: 'gizli@example.test' } }));
  const logs = [];
  const original = console.error;
  console.error = (...args) => logs.push(args);
  try {
    assert.deepEqual(await listPlatformSites({ supabase }), []);
    assert.equal((await familyUsage(supabase)).size, 0);
    assert.equal((await postCounts(ctxOf(supabase))).all, 0);
  } finally {
    console.error = original;
  }
  assert.deepEqual(logs, ['site listesi okunamadı', 'tasarım ailesi kullanımı okunamadı', 'yazı sayıları okunamadı'].map((m) => [m, { code: '57014' }]));
});
