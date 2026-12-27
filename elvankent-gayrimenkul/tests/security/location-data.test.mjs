// KV · Konum verisi (supabase/pending/20270616000001_location_data.sql). Yalnız YEREL Supabase; kendi geçici ofisini kurar, sonunda siler.
//
//   KV-01  ziyaretçi iki ilçenin mahallelerini okur; geri dönüş kaydını ziyaretçi de üye de okuyamaz
//   KV-02  noktası boşaltılan mahalledeki "mahalle bölgesi" ilan ilçe merkezini, noktası doğrulanan mahalledeki kendi merkezini gösterir
//   KV-03  geri dönüş: eski noktalar gelir; ilan ve müşteri ölçütünde KULLANILAN yeni mahalle yerinde kalır, kullanılmayanlar silinir
//   KV-05  çöp kutusunda "mahalle bölgesi" ilan varken geri dönüş de uygulama da durmaz; merkezi değişmeyen ilana dokunulmaz (KV-03 ve KV-04 içinde)
//   KV-06  ofisin son gösterim seçimi (mahalle bölgesi) korunur; ilan merkeze taşınır (KV-03 ve KV-04 içinde)
//   KV-04  bu durumdan yeniden uygulama çalışır; bağlar ve kimlikler aynı, son kontrolde HATA yok
//
// KV uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('kv');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil');
if (!skip && !dbUrl) skip = 'DB_URL tanımlı değil';
const psql = (...args) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const betik = (f) => psql('-f', `supabase/ops/location_data/${f}`);
const uygulandi = () => psql('-c', "select to_regclass('public.location_data_log') is not null") === 't';
// 12 mahallenin noktasını boşaltan sonraki paket (neighborhood_points) bu testler sürerken geri alınır, sonunda yeniden uygulanır
const noktaBetigi = (f) => psql('-f', `supabase/ops/neighborhood_points/${f}`);
const noktaBosaltilmis = () => psql('-c', "select to_regclass('public.neighborhood_points_log') is not null") === 't';
let noktaGeriAlindi = false;

let org;
let atakent;
let torekent;
let ilanAtakent;
let ilanTorekent;
let ilanCop;
let ilanSecim;
let musteri;

const mahalle = async (ilce, slug) =>
  (await service.from('neighborhoods').select('id, latitude, longitude, district:districts!inner(id, slug, city_id, latitude, longitude)').eq('slug', slug).eq('district.slug', ilce).single()).data;
const secim = () => psql('-c', `select location_precision, public_latitude, public_longitude from public.properties where id = '${ilanSecim}'`);
const nokta = async (id) => {
  const { data, error } = await service.from('properties').select('public_latitude, public_longitude, neighborhood_id, district_id').eq('id', id).single();
  assert.ifError(error);
  return data;
};
const sincanSayisi = () => Number(psql('-c', "select count(*) from public.neighborhoods n join public.districts d on d.id = n.district_id where d.slug = 'sincan'"));

async function ilan(m, ad) {
  const type = await service.from('property_types').select('id').eq('slug', 'daire').single();
  const p = await service
    .from('properties')
    .insert({ organization_id: org.id, title: `KV deneme ilanı ${ad}`, listing_type: 'sale', property_type_id: type.data.id, city_id: m.district.city_id, district_id: m.district.id, neighborhood_id: m.id })
    .select('id')
    .single();
  assert.ifError(p.error);
  const l = await service.from('property_locations').upsert({ property_id: p.data.id, organization_id: org.id, precision: 'neighborhood' }, { onConflict: 'property_id' });
  assert.ifError(l.error);
  return p.data.id;
}

before(async () => {
  if (skip) return;
  if (!uygulandi()) {
    if (process.env.CI) throw new Error('CI: KV uygulanmamış');
    skip = 'KV uygulanmamış';
    return;
  }
  if (noktaBosaltilmis()) {
    noktaBetigi('05_rollback.sql');
    noktaGeriAlindi = true;
  }
  org = await fx.makeOrg('kv', { sahip: 'owner' });
  atakent = await mahalle('etimesgut', 'atakent');
  torekent = await mahalle('sincan', 'torekent');
  ilanAtakent = await ilan(atakent, 'Atakent');
  ilanTorekent = await ilan(torekent, 'Törekent');
  ilanCop = await ilan(atakent, 'çöp');
  assert.ifError((await service.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', ilanCop)).error);
  // Ofis noktayı "tam konum" ile koymuş, sonra yalnız gösterim seçimini "mahalle bölgesi" yapmış
  ilanSecim = await ilan(atakent, 'seçim');
  assert.ifError((await service.from('property_locations').update({ precision: 'exact', latitude: 39.9511, longitude: 32.6122 }).eq('property_id', ilanSecim)).error);
  assert.ifError((await service.from('properties').update({ location_precision: 'neighborhood' }).eq('id', ilanSecim)).error);
  musteri = await fx.customerFor(org.id);
  const c = await service.from('search_criteria').insert({ organization_id: org.id, customer_id: musteri.id, title: 'KV', listing_type: 'sale', currency: 'TRY' }).select('id').single();
  assert.ifError(c.error);
  const s = await service.from('search_criteria_locations').insert({ criteria_id: c.data.id, organization_id: org.id, city_id: torekent.district.city_id, district_id: torekent.district.id, neighborhood_id: torekent.id });
  assert.ifError(s.error);
});

after(async () => {
  if (fx.missing) return;
  // Bir test yarıda kaldıysa veritabanı diğer testler için uygulanmış hâle getirilir
  if (dbUrl && org && !uygulandi()) betik('03_apply.sql');
  if (noktaGeriAlindi) noktaBetigi('03_apply.sql');
  await fx.cleanup();
});

describe('KV konum verisi', () => {
  test('KV-01 mahalleler herkese açık, geri dönüş kaydı istemciye kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    for (const client of [anon, org.u.sahip.client]) {
      const list = await client.from('neighborhoods').select('id, district:districts!inner(slug)').eq('district.slug', 'sincan');
      assert.equal(list.data?.length, 57);
      assert.ok((await client.from('location_data_log').select('id').limit(1)).error);
    }
    for (const role of ['anon', 'authenticated'])
      assert.equal(psql('-c', `select has_table_privilege('${role}', 'public.location_data_log', 'select, insert, update, delete')`), 'f', role);
  });

  test('KV-02 noktası boş mahallede ilçe merkezi, dolu mahallede kendi merkezi gösterilir', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(atakent.latitude, null);
    const a = await nokta(ilanAtakent);
    assert.deepEqual([a.public_latitude, a.public_longitude], [atakent.district.latitude, atakent.district.longitude]);
    const b = await nokta(ilanTorekent);
    assert.ok(torekent.latitude);
    assert.deepEqual([b.public_latitude, b.public_longitude], [torekent.latitude, torekent.longitude]);
  });

  test('KV-03 / KV-05 geri dönüş eski noktayı getirir, kullanılan yeni mahalleyi silmez; çöpteki ilan durdurmaz', async (t) => {
    if (skip) return t.skip(skip);
    const once = psql('-c', `select updated_at from public.properties where id = '${ilanTorekent}'`);
    betik('05_rollback.sql');
    assert.equal(psql('-c', `select updated_at from public.properties where id = '${ilanTorekent}'`), once, 'merkezi değişmeyen ilana dokunulmaz');
    assert.equal(psql('-c', `select deleted_at is not null from public.properties where id = '${ilanCop}'`), 't');
    const a = await nokta(ilanAtakent);
    assert.deepEqual([a.public_latitude, a.public_longitude, a.neighborhood_id], [39.967, 32.688, atakent.id]);
    assert.equal(secim(), 'neighborhood|39.967000|32.688000');
    const b = await nokta(ilanTorekent);
    assert.equal(b.neighborhood_id, torekent.id);
    const kalan = sincanSayisi();
    assert.ok(kalan >= 1 && kalan < 57, `Sincan'da kalan: ${kalan}`);
    assert.equal(psql('-c', `select count(*) from public.search_criteria_locations where neighborhood_id = ${torekent.id}`), '1');
  });

  test('KV-04 kullanılan satır kalmışken yeniden uygulanır; kimlikler aynı', async (t) => {
    if (skip) return t.skip(skip);
    assert.doesNotMatch(betik('01_preflight.sql'), /DUR/);
    betik('03_apply.sql');
    assert.doesNotMatch(betik('04_postflight.sql'), /HATA/);
    assert.equal(sincanSayisi(), 57);
    assert.equal((await mahalle('sincan', 'torekent')).id, torekent.id);
    const a = await nokta(ilanAtakent);
    assert.deepEqual([a.public_latitude, a.public_longitude], [atakent.district.latitude, atakent.district.longitude]);
    assert.equal(secim(), `neighborhood|${atakent.district.latitude.toFixed(6)}|${atakent.district.longitude.toFixed(6)}`);
  });
});
