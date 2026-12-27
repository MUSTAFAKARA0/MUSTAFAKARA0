// MN · Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql). Yalnız YEREL Supabase; kendi geçici ofisini kurar, sonunda siler.
//
//   MN-01  12 mahallenin noktası boş, adı ve adresi yerinde; geri dönüş kaydı kimseye açık değil; yeniden uygulama bir şey değiştirmez
//   MN-02  noktası boş mahallede "mahalle bölgesi" ilan ilçe merkezini gösterir; kendi konumu olan ilan kendi yerinde kalır
//   MN-03  geri alma ve yeniden uygulama: noktalar döner / boşalır; ilanın kendi konumu, yayın noktası, güncellenme tarihi ve ölçüt bağı aynı
//   MN-04  nokta beklenenden farklıysa ya da kayıt yoksa uygulama durur, hiçbir şey değişmez
//   MN-05  bu arada nokta girilmiş mahalle varsa geri alma durur, girilen nokta silinmez
//   MN-06  uygulamadan önce kayıtlı "mahalle bölgesi" ilanın yayın noktası konumu kaydedilene kadar aynı; kayıtla ilçe merkezine, geri almadan sonraki kayıtla mahalle noktasına geçer
//
// Paket uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('mn');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil');
if (!skip && !dbUrl) skip = 'DB_URL tanımlı değil';
const psql = (...args) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const betik = (f) => psql('-f', `supabase/ops/neighborhood_points/${f}`);
const uygulandi = () => psql('-c', "select to_regclass('public.neighborhood_points_log') is not null") === 't';
const durdu = (f, ileti) =>
  assert.throws(() => betik(f), (e) => {
    assert.match(String(e.stderr), ileti);
    return true;
  });

const ALAN = "from public.neighborhoods n join public.districts d on d.id = n.district_id where d.slug || '/' || n.slug in ('etimesgut/balikuyumcu', 'etimesgut/baglica', 'etimesgut/devlet', 'etimesgut/eryaman', 'etimesgut/goksu', 'etimesgut/tunahan', 'etimesgut/yavuz-selim', 'etimesgut/istasyon', 'sincan/fatih', 'sincan/torekent', 'sincan/yenicimsit', 'sincan/ilyakut')";
const noktali = () => psql('-c', `select count(*), count(n.latitude), count(n.longitude) ${ALAN}`);
const mahalleler = () => psql('-c', "select md5(string_agg(n::text, '' order by n.id)) from public.neighborhoods n");
const adlar = () => psql('-c', "select md5(string_agg((to_jsonb(n) - 'latitude' - 'longitude')::text, '' order by n.id)) from public.neighborhoods n");
const ilanlar = () =>
  psql('-c', `select md5(string_agg(p::text || coalesce(l::text, ''), '' order by p.id)) from public.properties p left join public.property_locations l on l.property_id = p.id where p.organization_id = '${org.id}'`);

let org;
let torekent;
let ilanMahalle;
let ilanTam;

async function ilan(ad, konum) {
  const type = await service.from('property_types').select('id').eq('slug', 'daire').single();
  const p = await service
    .from('properties')
    .insert({ organization_id: org.id, title: `MN deneme ilanı ${ad}`, listing_type: 'sale', property_type_id: type.data.id, city_id: torekent.district.city_id, district_id: torekent.district.id, neighborhood_id: torekent.id })
    .select('id')
    .single();
  assert.ifError(p.error);
  assert.ifError((await service.from('property_locations').upsert({ property_id: p.data.id, organization_id: org.id, ...konum }, { onConflict: 'property_id' })).error);
  return p.data.id;
}
const nokta = async (id) => {
  const { data, error } = await service.from('properties').select('public_latitude, public_longitude').eq('id', id).single();
  assert.ifError(error);
  return [data.public_latitude, data.public_longitude];
};

before(async () => {
  if (skip) return;
  if (!uygulandi()) {
    if (process.env.CI) throw new Error('CI: MN uygulanmamış');
    skip = 'MN uygulanmamış';
    return;
  }
  org = await fx.makeOrg('mn', { sahip: 'owner' });
  torekent = (await service.from('neighborhoods').select('id, name, latitude, longitude, district:districts!inner(id, slug, city_id, latitude, longitude)').eq('slug', 'torekent').eq('district.slug', 'sincan').single()).data;
  ilanMahalle = await ilan('mahalle', { precision: 'neighborhood' });
  ilanTam = await ilan('tam', { precision: 'exact', latitude: 39.9901, longitude: 32.5601 });
  const musteri = await fx.customerFor(org.id);
  const c = await service.from('search_criteria').insert({ organization_id: org.id, customer_id: musteri.id, title: 'MN', listing_type: 'sale', currency: 'TRY' }).select('id').single();
  assert.ifError(c.error);
  assert.ifError((await service.from('search_criteria_locations').insert({ criteria_id: c.data.id, organization_id: org.id, city_id: torekent.district.city_id, district_id: torekent.district.id, neighborhood_id: torekent.id })).error);
});

after(async () => {
  if (fx.missing) return;
  // Bir test yarıda kaldıysa veritabanı diğer testler için uygulanmış hâle getirilir
  if (dbUrl && org && !uygulandi()) betik('03_apply.sql');
  await fx.cleanup();
});

describe('MN mahalle noktaları', () => {
  test('MN-01 noktalar boş, adlar yerinde; kayıt kapalı; yeniden uygulama bir şey değiştirmez', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(noktali(), '12|0|0');
    assert.equal(torekent.name, 'Törekent');
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    for (const client of [anon, org.u.sahip.client, service]) assert.ok((await client.from('neighborhood_points_log').select('neighborhood_id').limit(1)).error);
    for (const role of ['anon', 'authenticated', 'service_role'])
      assert.equal(psql('-c', `select has_table_privilege('${role}', 'public.neighborhood_points_log', 'select, insert, update, delete, truncate')`), 'f', role);
    const once = mahalleler();
    betik('03_apply.sql');
    assert.equal(mahalleler(), once);
    assert.equal(psql('-c', 'select count(*) from public.neighborhood_points_log'), '12');
    assert.doesNotMatch(betik('04_postflight.sql'), /HATA|DUR/);
  });

  test('MN-02 "mahalle bölgesi" ilan ilçe merkezini, tam konumlu ilan kendi yerini gösterir', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual([torekent.latitude, torekent.longitude], [null, null]);
    assert.deepEqual(await nokta(ilanMahalle), [torekent.district.latitude, torekent.district.longitude]);
    assert.deepEqual(await nokta(ilanTam), [39.9901, 32.5601]);
  });

  test('MN-03 geri alma ve yeniden uygulama yalnız noktayı değiştirir', async (t) => {
    if (skip) return t.skip(skip);
    const [m, a, i] = [mahalleler(), adlar(), ilanlar()];
    betik('05_rollback.sql');
    assert.equal(uygulandi(), false);
    assert.equal(noktali(), '12|12|12');
    assert.doesNotMatch(betik('01_preflight.sql'), /DUR/);
    assert.deepEqual([adlar(), ilanlar()], [a, i]);
    durdu('05_rollback.sql', /DUR: geri alınacak kayıt yok/);
    betik('03_apply.sql');
    assert.equal(noktali(), '12|0|0');
    assert.deepEqual([mahalleler(), adlar(), ilanlar()], [m, a, i]);
    assert.equal(psql('-c', `select count(*) from public.search_criteria_locations where organization_id = '${org.id}' and neighborhood_id = ${torekent.id}`), '1');
  });

  test('MN-04 farklı nokta ya da eksik kayıt: uygulama durur, hiçbir şey değişmez', (t) => {
    if (skip) return t.skip(skip);
    betik('05_rollback.sql');
    try {
      for (const [boz, duzelt, ileti] of [
        ['latitude = latitude + 0.000001', 'latitude = latitude - 0.000001', /DUR: beklenmeyen mahalle kaydı: sincan\/torekent \(farklı\)/],
        ["slug = 'torekent-x'", "slug = 'torekent'", /DUR: beklenmeyen mahalle kaydı: sincan\/torekent \(yok\)/],
      ]) {
        psql('-c', `update public.neighborhoods set ${boz} where id = ${torekent.id}`);
        try {
          const once = mahalleler();
          assert.match(betik('01_preflight.sql'), /DUR: beklenmeyen kayıt: sincan\/torekent/);
          durdu('03_apply.sql', ileti);
          assert.equal(mahalleler(), once);
          assert.equal(uygulandi(), false);
        } finally {
          psql('-c', `update public.neighborhoods set ${duzelt} where id = ${torekent.id}`);
        }
      }
    } finally {
      betik('03_apply.sql');
    }
    assert.equal(noktali(), '12|0|0');
  });

  test('MN-05 bu arada girilen nokta geri almayı durdurur ve silinmez', (t) => {
    if (skip) return t.skip(skip);
    psql('-c', `update public.neighborhoods set latitude = 39.9, longitude = 32.5 where id = ${torekent.id}`);
    try {
      const once = mahalleler();
      durdu('05_rollback.sql', /DUR: 12 mahalleden yalnız 11 tanesi/);
      assert.equal(mahalleler(), once);
      assert.equal(uygulandi(), true);
    } finally {
      psql('-c', `update public.neighborhoods set latitude = null, longitude = null where id = ${torekent.id}`);
    }
  });

  test('MN-06 önceden kayıtlı "mahalle bölgesi" ilan: yayın noktası yalnız konum kaydıyla değişir, geri alma onu taşımaz', async (t) => {
    if (skip) return t.skip(skip);
    const merkez = [torekent.district.latitude, torekent.district.longitude];
    const yaz = async (tablo, sutun, id, deger) => assert.ifError((await service.from(tablo).update(deger).eq(sutun, id)).error);
    betik('05_rollback.sql');
    try {
      const m = await service.from('neighborhoods').select('latitude, longitude').eq('id', torekent.id).single();
      assert.ifError(m.error);
      const mahalle = [m.data.latitude, m.data.longitude];
      assert.notDeepEqual(mahalle, merkez);
      const id = await ilan('önceden kayıtlı', { precision: 'neighborhood' });
      assert.deepEqual(await nokta(id), mahalle);

      betik('03_apply.sql');
      assert.deepEqual(await nokta(id), mahalle);
      await yaz('properties', 'id', id, { title: 'MN deneme ilanı yeni başlık' });
      assert.deepEqual(await nokta(id), mahalle);
      await yaz('property_locations', 'property_id', id, { address: 'Deneme adresi' });
      assert.deepEqual(await nokta(id), merkez);

      betik('05_rollback.sql');
      assert.deepEqual(await nokta(id), merkez);
      await yaz('property_locations', 'property_id', id, { address: 'Deneme adresi 2' });
      assert.deepEqual(await nokta(id), mahalle);
    } finally {
      if (!uygulandi()) betik('03_apply.sql');
    }
    assert.equal(noktali(), '12|0|0');
  });
});
