/**
 * Konum gizliliği (supabase/pending/20270615000001_location_privacy.sql). Runbook: supabase/ops/location_privacy/README.md
 *
 *   KG-01  yaklaşık nokta gerçek noktaya 50–300 m uzaktadır, saklanan değerden gelir ve kararlıdır
 *   KG-02  aynı yer aynı yayın noktasını verir: kopya, aynı bina, silinip yeniden açılan ilan
 *   KG-03  yalnız "Sitede gösterim" değişince yayın noktası hemen yeniden hesaplanır: bütün yönler, panelin kullandığı istekle
 *   KG-04  mahalle / ilçe değişimi: mahalle gösteriminde merkez izler, yaklaşık gösterimde nokta değişmez
 *   KG-05  noktası girilmemiş ilan: seçim korunur, mahalle merkezi yayımlanır, sonra girilen nokta seçime uyar
 *   KG-06  konum kaydı olmayan (içe aktarılmış) ilanda gösterim değişimi yayına yansır
 *   KG-07  konum kaydındaki hassasiyet ilanla aynı kalır: kopyalama ve doğrudan konum yazımı
 *   KG-08  ada / parsel: ziyaretçi ve başka ofis okuyamaz ve süzemez; ofis üyesi okur; tabloya istemci yazamaz
 *   KG-09  ada / parsel yazma: eski panel isteği taşınır, null dokunmaz, '' siler, denetim kaydı alan adını tutar, yetkisiz yazamaz
 *   KG-10  var olan kayıtların dönüştürülmesi: önceki durum → 03; gösterim eşitlenir, ada / parsel korunur, updated_at değişmez
 *   KG-11  adres değişimi: küçük düzeltmede yayın noktası kıpırdamaz; büyük taşımada başka çapa kullanılır
 *   KG-12  gizli çapa hiçbir istemci rolüne açık değil: tablo, fonksiyon, gömülü okuma, değişiklik yanıtı, hata iletisi
 *   KG-13  05 güvenli geri dönüştür: yaklaşık ilanlar mahalle merkezinde, ada / parsel kapalı, gösterim değişimi işler; 03 yeniden uygulanır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anon, denied, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('kg');
let A;
let B;
let base;
let hoods;
let n = 0;
const P = { lat: 39.945, lng: 32.625 };
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111_200, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));
/** Aynı ofiste p noktasının yayın noktası (saklanan çapayla; beklenen değer) */
const shown = (p) => {
  const [lat, lng] = psql(`begin; select o_lat::float8 || ',' || o_lng::float8 from public._public_location('${A.id}', null, 'approximate', ${p.lat}, ${p.lng}, null, null); commit;`).split(',').map(Number);
  return { lat, lng };
};
const ops = (f) => psql(readFileSync(new URL(`../../supabase/ops/location_privacy/${f}`, import.meta.url), 'utf8').replace(/^\s*notify pgrst.*$/gm, ''));

/** Yayındaki ilan (sunucu ekler); point yoksa konum kaydı açılmaz */
async function listing({ precision = 'approximate', point = P, ...row } = {}) {
  const p = ok(await service.from('properties').insert({
    organization_id: A.id, reference_no: '', slug: '', title: `Konum sınama ilanı ${W.run} ${++n}`, description: 'Konum gizliliğini sınamak için oluşturulan sentetik ilan kaydıdır; gerçek değildir.',
    listing_type: 'sale', status: 'published', price: 1_000_000, currency: 'TRY', location_precision: precision, ...base, ...row,
  }).select('id').single());
  if (point) ok(await service.from('property_locations').insert({ property_id: p.id, organization_id: A.id, latitude: point.lat, longitude: point.lng, precision }));
  return p.id;
}
/** Merkez koordinatlarının yanıtta aranan yazımı (JSON sayısında sondaki sıfırlar düşer) */
const centreParts = (pair) => pair.map((v) => v.replace(/0+$/, ''));
/** Ziyaretçinin gördüğü nokta */
const seen = async (id) => {
  const r = ok(await anon.from('properties').select('public_latitude, public_longitude, location_precision').eq('id', id).single());
  return { lat: r.public_latitude === null ? null : Number(r.public_latitude), lng: r.public_longitude === null ? null : Number(r.public_longitude), precision: r.location_precision };
};
/** Panelin kaydı: oturumla, yalnız değişen alan */
const save = async (id, patch, client = A.u.sahip.client) => assert.equal(ok(await client.from('properties').update(patch).eq('id', id).select('id')).length, 1, 'ilan güncellendi');
const at = (h) => ({ lat: Number(h.latitude), lng: Number(h.longitude) });
const same = (s, p, why) => assert.deepEqual({ lat: s.lat, lng: s.lng }, { lat: p.lat, lng: p.lng }, why);

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner', izleyen: 'viewer' });
  B = await W.org('b', { sahip: 'owner' });
  const type = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  const rows = ok(await service.from('neighborhoods').select('id, latitude, longitude, district:districts(id, city_id)').not('latitude', 'is', null).not('longitude', 'is', null).limit(50));
  const first = rows[0];
  const other = rows.find((r) => r.district.id === first.district.id && Number(r.latitude) !== Number(first.latitude));
  assert.ok(other, 'aynı ilçede merkezi farklı iki mahalle bulundu');
  hoods = [first, other];
  base = { property_type_id: type.id, city_id: first.district.city_id, district_id: first.district.id, neighborhood_id: first.id };
});
after(() => W.stop());

const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('Konum gizliliği (20270615000001)', { concurrency: false }, () => {
  it('KG-01 yaklaşık nokta: uzaklık, rastgelelik, kararlılık', async () => {
    const dirs = [];
    for (let i = 0; i < 40; i++) {
      const p = { lat: Number((39.9 + Math.random() * 0.09).toFixed(6)), lng: Number((32.6 + Math.random() * 0.09).toFixed(6)) };
      const s = await seen(await listing({ point: p }));
      const d = metres(s, p);
      assert.ok(d >= 50 && d <= 300, `uzaklık ${d.toFixed(0)} m`);
      dirs.push(`${s.lat > p.lat}${s.lng > p.lng}`);
    }
    assert.equal(new Set(dirs).size, 4, 'yayın noktası her yöne düşer');
    // Ülkenin uçları: boylam derecesi kısalıp uzasa da sınır tutar
    for (const p of [{ lat: 35.9, lng: 36.1 }, { lat: 42.05, lng: 35.1 }]) {
      const d = metres(await seen(await listing({ point: p })), p);
      assert.ok(d >= 50 && d <= 300, `uç ${d.toFixed(0)} m`);
    }
    const id = await listing();
    const first = await seen(id);
    for (let i = 0; i < 5; i++) {
      await save(id, { title: `Konum sınama ilanı ${W.run} kayıt ${i}` });
      ok(await A.u.sahip.client.from('property_locations').upsert({ property_id: id, organization_id: A.id, latitude: P.lat, longitude: P.lng, precision: 'approximate' }, { onConflict: 'property_id' }));
      await save(id, { location_precision: 'neighborhood' });
      await save(id, { location_precision: 'approximate' });
      assert.deepEqual(await seen(id), first, 'istekte ve kayıtta değişmez');
    }
    // Yayın noktasının tek kaynağı saklanan değerdir
    const seenPoints = new Set([JSON.stringify(first)]);
    for (let i = 0; i < 3; i++) {
      psql(`delete from public.location_anchors where organization_id = '${A.id}'`);
      await save(id, { location_precision: 'neighborhood' });
      await save(id, { location_precision: 'approximate' });
      seenPoints.add(JSON.stringify(await seen(id)));
    }
    assert.equal(seenPoints.size, 4);
  });

  it('KG-02 aynı yer aynı yayın noktasını verir', async () => {
    const want = shown(P);
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await listing({ point: { lat: P.lat + i * 0.00002, lng: P.lng - i * 0.00002 } })); // aynı bina: birkaç metre fark
    for (const id of ids) same(await seen(id), want, 'aynı bina');
    ok(await service.from('properties').delete().in('id', ids));
    same(await seen(await listing()), want, 'silinip yeniden açılan ilan');
    // Başka ofis kendi çapasını kullanır
    const other = ok(await service.from('properties').insert({
      organization_id: B.id, reference_no: '', slug: '', title: `Konum sınama ilanı ${W.run} B`, description: 'Konum gizliliğini sınamak için oluşturulan sentetik ilan kaydıdır; gerçek değildir.',
      listing_type: 'sale', status: 'published', price: 1_000_000, currency: 'TRY', location_precision: 'approximate', ...base,
    }).select('id').single()).id;
    ok(await service.from('property_locations').insert({ property_id: other, organization_id: B.id, latitude: P.lat, longitude: P.lng, precision: 'approximate' }));
    assert.notDeepEqual(await seen(other), { ...want, precision: 'approximate' });
  });

  it('KG-03 yalnız gösterim değişince yayın noktası hemen değişir (bütün yönler)', async () => {
    const want = { exact: P, approximate: shown(P), neighborhood: at(hoods[0]) };
    for (const from of Object.keys(want)) for (const to of Object.keys(want)) {
      if (from === to) continue;
      const id = await listing({ precision: from });
      same(await seen(id), want[from], `${from}: başlangıç`);
      await save(id, { location_precision: to });
      const s = await seen(id);
      assert.equal(s.precision, to);
      same(s, want[to], `${from} → ${to}`);
      assert.equal(ok(await service.from('property_locations').select('precision').eq('property_id', id).single()).precision, to, 'konum kaydı da izler');
    }
  });

  it('KG-04 mahalle değişimi', async () => {
    const [h1, h2] = hoods;
    const hood = await listing({ precision: 'neighborhood' });
    same(await seen(hood), at(h1));
    await save(hood, { neighborhood_id: h2.id });
    same(await seen(hood), at(h2), 'merkez izler');
    const approx = await listing();
    await save(approx, { neighborhood_id: h2.id });
    same(await seen(approx), shown(P), 'yaklaşık nokta mahalleden etkilenmez');
    const both = await listing({ precision: 'exact' });
    await save(both, { neighborhood_id: h2.id, location_precision: 'neighborhood' });
    same(await seen(both), at(h2), 'aynı kayıtta mahalle ve gösterim');
    await save(hood, { neighborhood_id: null });
    const d = ok(await service.from('districts').select('latitude, longitude').eq('id', base.district_id).single());
    same(await seen(hood), { lat: d.latitude === null ? null : Number(d.latitude), lng: d.longitude === null ? null : Number(d.longitude) }, 'mahalle yoksa ilçe merkezi');
  });

  it('KG-05 noktası girilmemiş ilan', async () => {
    const none = await listing({ point: null });
    for (const p of ['neighborhood', 'exact', 'approximate']) {
      await save(none, { location_precision: p });
      assert.deepEqual(await seen(none), { lat: null, lng: null, precision: p }, 'konum kaydı yok: nokta üretilmez');
    }
    const id = await listing({ point: null });
    const upsert = (row) => A.u.sahip.client.from('property_locations').upsert({ property_id: id, organization_id: A.id, ...row }, { onConflict: 'property_id' });
    ok(await upsert({ address: 'Sınama adresi', latitude: null, longitude: null, precision: 'approximate' }));
    assert.deepEqual(await seen(id), { ...at(hoods[0]), precision: 'neighborhood' }, 'yalnız adres: mahalle merkezi');
    await save(id, { location_precision: 'approximate' });
    assert.deepEqual(await seen(id), { ...at(hoods[0]), precision: 'approximate' }, 'seçim korunur, nokta merkezde kalır');
    ok(await upsert({ address: 'Sınama adresi', latitude: P.lat, longitude: P.lng, precision: 'approximate' }));
    assert.deepEqual(await seen(id), { ...shown(P), precision: 'approximate' }, 'sonradan girilen nokta seçime uyar');
    ok(await upsert({ address: 'Sınama adresi', latitude: null, longitude: null, precision: 'approximate' }));
    assert.deepEqual(await seen(id), { ...at(hoods[0]), precision: 'neighborhood' }, 'nokta kaldırılınca merkez');
  });

  it('KG-06 konum kaydı olmayan ilanda gösterim değişimi', async () => {
    for (const [to, want] of [['approximate', shown(P)], ['neighborhood', at(hoods[0])]]) {
      const id = await listing({ point: null, precision: 'exact', public_latitude: P.lat, public_longitude: P.lng });
      await save(id, { location_precision: to });
      same(await seen(id), want, to);
    }
  });

  it('KG-07 kopyalama ve doğrudan konum yazımı', async () => {
    const id = await listing({ precision: 'exact' });
    await save(id, { location_precision: 'neighborhood' });
    // İlanı kopyala (duplicateProperty): konum satırı precision ile birlikte taşınır
    const src = ok(await A.u.sahip.client.from('property_locations').select('address, latitude, longitude, precision').eq('property_id', id).single());
    const copy = await listing({ point: null, precision: 'neighborhood' });
    ok(await A.u.sahip.client.from('property_locations').insert({ ...src, property_id: copy, organization_id: A.id }));
    assert.deepEqual(await seen(copy), { ...at(hoods[0]), precision: 'neighborhood' });
    ok(await A.u.sahip.client.from('property_locations').update({ precision: 'approximate' }).eq('property_id', id));
    assert.deepEqual(await seen(id), { ...shown(P), precision: 'approximate' });
  });

  it('KG-08 ada / parsel yalnız ofis üyesine açık', async () => {
    const id = await listing();
    await save(id, { block_no: 'KG9', parcel_no: '77' });
    const cols = 'id, block_no, parcel_no';
    for (const [who, c] of [['ziyaretçi', anon], ['başka ofis', B.u.sahip.client]]) {
      assert.deepEqual(ok(await c.from('properties').select(cols).eq('id', id)), [{ id, block_no: null, parcel_no: null }], `${who}: sütun boş`);
      assert.deepEqual(ok(await c.from('properties').select('id').eq('block_no', 'KG9')), [], `${who}: süzemez`);
      assert.ok(denied(await c.from('property_parcels').select('block_no').eq('property_id', id)), `${who}: tablo kapalı`);
      ok(await c.from('properties').select('*').eq('id', id).single()); // eski sitenin select('*') sorgusu çalışır
    }
    assert.deepEqual(ok(await anon.from('properties').select('id, property_locations(address)').eq('id', id).then((r) => (r.error ? { data: [], error: null } : r))), [], 'gömülü okuma da kapalı');
    assert.ok(denied(await anon.from('properties').select('id, property_parcels(block_no)').eq('id', id)), 'gömülü ada / parsel kapalı');
    for (const u of ['sahip', 'izleyen']) assert.deepEqual(ok(await A.u[u].client.from('property_parcels').select('block_no, parcel_no').eq('property_id', id)), [{ block_no: 'KG9', parcel_no: '77' }], u);
    for (const r of [
      await A.u.sahip.client.from('property_parcels').update({ block_no: 'X' }).eq('property_id', id).select('property_id'),
      await A.u.sahip.client.from('property_parcels').insert({ property_id: id, organization_id: A.id, block_no: 'X' }).select('property_id'),
      await A.u.sahip.client.from('property_parcels').delete().eq('property_id', id).select('property_id'),
    ]) assert.match(r.error?.message ?? '', /permission denied/, 'istemci tabloya doğrudan yazamaz');
  });

  it('KG-09 ada / parsel yazma', async () => {
    const created = ok(await A.u.sahip.client.from('properties').insert({ organization_id: A.id, title: `Ada ilanı ${W.run}`, listing_type: 'sale', category: 'konut', slug: '', reference_no: '', status: 'draft', block_no: '101', parcel_no: ' 5 ', ...base }).select('id, block_no, updated_at').single());
    const id = created.id;
    const parcel = async () => ok(await A.u.sahip.client.from('property_parcels').select('block_no, parcel_no').eq('property_id', id).maybeSingle());
    assert.equal(created.block_no, null, 'yanıtta da boş');
    assert.deepEqual(await parcel(), { block_no: '101', parcel_no: '5' }, 'eklemede taşınır (ilan kopyalama)');
    await save(id, { block_no: null, parcel_no: null, title: `Ada ilanı ${W.run} b` });
    assert.deepEqual(await parcel(), { block_no: '101', parcel_no: '5' }, 'boş görünen alan kayıtlı değeri silmez');
    psql(`delete from public.audit_logs where target_id = '${id}'`);
    await save(id, { parcel_no: '6', description: 'Yeni açıklama' });
    assert.deepEqual(await parcel(), { block_no: '101', parcel_no: '6' });
    const audit = ok(await service.from('audit_logs').select('metadata, actor_id').eq('target_id', id).eq('action', 'property.updated'));
    assert.deepEqual(audit, [{ metadata: { fields: ['description', 'parcel_no'] }, actor_id: A.u.sahip.id }]);
    await save(id, { block_no: '' });
    assert.deepEqual(await parcel(), { block_no: null, parcel_no: '6' }, "'' siler");
    assert.ok(denied(await A.u.izleyen.client.from('properties').update({ block_no: '9' }).eq('id', id).select('id')));
    assert.ok(denied(await B.u.sahip.client.from('properties').update({ block_no: '9' }).eq('id', id).select('id')));
    assert.ok((await A.u.sahip.client.from('properties').update({ block_no: 'x'.repeat(21) }).eq('id', id).select('id')).error, 'uzunluk sınırı');
    assert.deepEqual(await parcel(), { block_no: null, parcel_no: '6' });
    ok(await service.from('properties').delete().eq('id', id));
    assert.equal(ok(await service.from('property_parcels').select('property_id').eq('property_id', id)).length, 0, 'ilanla birlikte silinir');
  });

  it('KG-10 var olan kayıtların dönüştürülmesi (önceki durum → 03)', async () => {
    const ids = { exact: await listing({ precision: 'exact' }), approx: await listing(), import: await listing({ point: null, public_latitude: P.lat, public_longitude: P.lng }) };
    // Paketten önce yazılmış satırlar: tetikleyiciler kapalıyken kurulur
    psql(`begin; alter table public.properties disable trigger user;
      update public.properties set location_precision = 'neighborhood' where id = '${ids.exact}';
      update public.properties set block_no = 'K1', parcel_no = 'K2', public_latitude = ${P.lat}, public_longitude = ${P.lng} where id = '${ids.approx}';
      alter table public.properties enable trigger user; commit;`);
    assert.match(ops('01_preflight.sql'), /yayın noktası değişecek[^|]*\|[1-9]\d* \/ [1-9]/);
    for (const f of ['01_preflight.sql', '02_save_state.sql', '04_postflight.sql']) assert.doesNotMatch(ops(f), /3[0-9]\.\d{3,}|K1|K2/, `${f}: koordinat ya da ada / parsel yazmaz`);
    const stamps = () => psql(`select string_agg(id || updated_at::text, ',' order by id) from public.properties where organization_id = '${A.id}'`);
    const was = stamps();
    ops('03_apply.sql');
    const row = (id) => psql(`select public_latitude::float8 || ',' || public_longitude::float8 || ',' || coalesce(block_no, '-') from public.properties where id = '${id}'`);
    const g = shown(P);
    const check = () => {
      assert.equal(row(ids.exact), `${at(hoods[0]).lat},${at(hoods[0]).lng},-`);
      assert.equal(row(ids.approx), `${g.lat},${g.lng},-`);
      assert.equal(row(ids.import), `${g.lat},${g.lng},-`);
    };
    check();
    ops('03_apply.sql'); // tekrar çalıştırılabilir; noktalar kaymaz
    check();
    assert.equal(stamps(), was, 'updated_at değişmedi');
    assert.equal(psql(`select block_no || parcel_no from public.property_parcels where property_id = '${ids.approx}'`), 'K1K2');
  });

  it('KG-11 adres değişimi', async () => {
    const id = await listing();
    const first = await seen(id);
    const move = async (p) => {
      ok(await A.u.sahip.client.from('property_locations').upsert({ property_id: id, organization_id: A.id, latitude: p.lat, longitude: p.lng, precision: 'approximate' }, { onConflict: 'property_id' }));
      return seen(id);
    };
    // Küçük düzeltme (kapı, blok): yayın noktası değişmez
    for (const d of [0.00001, 0.0001, -0.0001]) assert.deepEqual(await move({ lat: P.lat + d, lng: P.lng + d }), first);
    // Uzağa taşıma: iki çapa bağımsızdır
    let gap = 0;
    for (let i = 1; i <= 8; i++) {
      const p = { lat: P.lat + i * 0.0011, lng: P.lng + i * 0.0014 };
      const s = await move(p);
      const d = metres(s, p);
      assert.ok(d >= 50 && d <= 300);
      const real = { lat: p.lat - P.lat, lng: p.lng - P.lng };
      gap = Math.max(gap, metres({ lat: s.lat - first.lat, lng: s.lng - first.lng }, real));
    }
    assert.ok(gap > 100, `yayın farkı ile gerçek fark ayrışır (${gap.toFixed(0)} m)`);
    assert.deepEqual(await move(P), first, 'eski adrese dönünce eski yayın noktası');
  });

  it('KG-12 gizli çapa hiçbir istemci rolüne açık değil', async () => {
    // Merkez de yayın noktası da rastgele üretilir: tek koordinatın yazımı, herkese açık bir değerle rastlantıyla uyabilir (CI #51566524098).
    // Tarama daraltılmaz; böyle bir rastlantıda ilan başka noktada yeniden açılır ve denetim o ilanın kendi merkeziyle yapılır.
    let id;
    let secret;
    for (let i = 0; !secret; i++) {
      assert.ok(i < 20, 'herkese açık değer her denemede merkezi içeriyor: rastlantı değil, sızıntı olabilir');
      const point = { lat: Number((P.lat + 0.003 * i).toFixed(6)), lng: P.lng };
      id = await listing({ point });
      const [lat, lng, ...open] = psql(`select concat_ws('|', a.latitude, a.longitude, p.public_latitude, p.public_longitude)
        from public.location_anchor_links k join public.location_anchors a on a.id = k.anchor_id join public.properties p on p.id = k.property_id where k.property_id = '${id}'`).split('|');
      assert.ok(metres({ lat: Number(lat), lng: Number(lng) }, { lat: Number(open[0]), lng: Number(open[1]) }) >= 100, 'yayın noktası merkezden uzak');
      const parts = centreParts([lat, lng]);
      if (!parts.some((v) => [...open, String(point.lat), String(point.lng)].some((x) => x.includes(v)))) secret = [lat, lng];
    }
    const answers = [];
    for (const c of [anon, B.u.sahip.client, A.u.sahip.client, A.u.izleyen.client, service]) {
      for (const t of ['location_anchors', 'location_anchor_links']) {
        const table = await c.from(t).select('*');
        assert.match(table.error?.message ?? '', /permission denied/, t);
        answers.push(table);
      }
      for (const [fn, args] of [
        ['_location_anchor', { p_org: A.id, p_property: id, p_lat: P.lat, p_lng: P.lng }],
        ['_public_location', { p_org: A.id, p_property: id, p_precision: 'approximate', p_lat: P.lat, p_lng: P.lng, p_district: null, p_neighborhood: null }],
      ]) {
        const r = await c.rpc(fn, args);
        assert.ok(r.error, fn);
        answers.push(r);
      }
      const nested = await c.from('organizations').select('id, location_anchors(*)').limit(1);
      assert.ok(denied(nested), 'gömülü okuma: yetki hatası ya da (ofis satırı hiç görünmüyorsa) boş liste');
      answers.push(nested, await c.from('properties').select('id, location_anchor_links(*)').eq('id', id), await c.from('properties').select('*').eq('id', id));
    }
    // Değişiklik yanıtı ve hata iletisi
    answers.push(await A.u.sahip.client.from('properties').update({ location_precision: 'approximate' }).eq('id', id).select('*'));
    answers.push(await A.u.sahip.client.from('property_locations').upsert({ property_id: id, organization_id: A.id, latitude: 999, longitude: P.lng, precision: 'approximate' }, { onConflict: 'property_id' }).select('*'));
    const text = JSON.stringify(answers);
    const leaked = (s) => centreParts(secret).some((v) => s.includes(v));
    assert.ok(!leaked(text), 'çapa merkezi yanıtta yok');
    // Kanıt: tek koordinat bile herhangi bir yanıta karışsa denetim yakalar
    for (const v of secret) assert.ok(leaked(JSON.stringify([...answers, { data: [{ deger: Number(v) }], error: null }])), 'sızan koordinat yakalanır');
    assert.equal(psql("select count(*) from pg_views where schemaname not in ('pg_catalog', 'information_schema') and definition ~ 'location_anchor'"), '0', 'görünüm yok');
    assert.equal(psql("select string_agg(proname, ',' order by proname) from pg_proc where prosrc ~ 'location_anchor'"), '_location_anchor,_public_location', 'başka fonksiyon okumuyor');
  });

  it('KG-13 güvenli geri dönüş (05) ve yeniden uygulama', async () => {
    const id = await listing({ block_no: 'G1' });
    const exact = await listing({ precision: 'exact' });
    const before05 = await seen(id);
    try {
      ops('05_rollback.sql');
      const row = (x) => psql(`select location_precision || ',' || public_latitude::float8 || ',' || public_longitude::float8 || ',' || coalesce(block_no, '-') from public.properties where id = '${x}'`);
      const centre = `${at(hoods[0]).lat},${at(hoods[0]).lng},-`;
      assert.equal(row(id), `approximate,${centre}`, 'yaklaşık ilan mahalle merkezinde; ofisin seçimi duruyor');
      assert.equal(row(exact), `exact,${P.lat},${P.lng},-`);
      psql(`update public.properties set location_precision = 'approximate' where id = '${exact}'; update public.property_locations set address = 'x' where property_id = '${id}'; update public.properties set block_no = 'G2' where id = '${id}';`);
      assert.equal(row(exact), `approximate,${centre}`, 'gösterim değişimi geri dönüşten sonra da işler');
      assert.equal(row(id), `approximate,${centre}`, 'yeniden kayıt da merkezde kalır; ada sütunda görünmez');
    } finally {
      ops('03_apply.sql');
      psql("notify pgrst, 'reload schema'");
    }
    assert.deepEqual(await seen(id), before05, 'yeniden uygulayınca aynı yayın noktası');
    assert.equal(psql(`select block_no from public.property_parcels where property_id = '${id}'`), 'G2');
  });
});
