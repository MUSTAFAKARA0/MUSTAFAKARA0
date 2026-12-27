// MN · Mahalle noktaları (supabase/pending/20270622000001_neighborhood_points.sql). Yalnız YEREL Supabase; kendi geçici ofisini kurar, sonunda siler.
//
//   MN-01  12 mahallenin noktası boş, adı ve adresi yerinde; geri dönüş kaydı kimseye açık değil; yeniden uygulama bir şey değiştirmez
//   MN-02  noktası boş mahallede "mahalle bölgesi" ilan ilçe merkezini gösterir; kendi konumu olan ilan kendi yerinde kalır
//   MN-03  geri alma ve yeniden uygulama: noktalar döner / boşalır; ilanın kendi konumu, yayın noktası, güncellenme tarihi ve ölçüt bağı aynı
//   MN-04  nokta beklenenden farklıysa ya da kayıt yoksa uygulama durur, hiçbir şey değişmez
//   MN-05  bu arada nokta girilmiş mahalle varsa geri alma durur, girilen nokta silinmez
//   MN-06  eski mahalle noktasındaki "mahalle bölgesi" ilan (yayında, taslak, çöp kutusunda, başka ofiste) ilçe merkezine geçer; "tam" ve "yaklaşık"
//          ilan aynı noktada bile olsa kalır; güncellenme tarihi, fiyat düşüşü ve işlem geçmişi aynı; geri alma hepsini başlangıca döndürür
//   MN-07  arada noktası, gösterimi ya da mahallesi değişen ve silinen ilan geri almada atlanır ve sayılır; ötekiler geri yazılır
//   MN-08  açık bir ilan kaydı varken uygulama onu bekler ve o ilanı da taşır; karşılıklı beklemede uygulama vazgeçer, ilan kaydı sürer
//
// Paket uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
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
const geriAl = () => {
  const [, , geri, atlanan, merkezde] = betik('05_rollback.sql').split('\n').at(-1).split('|').map(Number);
  return { geri, atlanan, merkezde };
};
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

async function ilan(ad, konum, ofis = org, ek = {}) {
  const type = await service.from('property_types').select('id').eq('slug', 'daire').single();
  const p = await service
    .from('properties')
    .insert({ ...ek, organization_id: ofis.id, title: `MN deneme ilanı ${ad}`, listing_type: 'sale', property_type_id: type.data.id, city_id: torekent.district.city_id, district_id: torekent.district.id, neighborhood_id: torekent.id })
    .select('id')
    .single();
  assert.ifError(p.error);
  assert.ifError((await service.from('property_locations').upsert({ property_id: p.data.id, organization_id: ofis.id, ...konum }, { onConflict: 'property_id' })).error);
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
  // Silinen test ilanlarının kaydı kalmasın
  if (dbUrl && org) {
    betik('05_rollback.sql');
    betik('03_apply.sql');
  }
});

describe('MN mahalle noktaları', () => {
  test('MN-01 noktalar boş, adlar yerinde; kayıt kapalı; yeniden uygulama bir şey değiştirmez', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(noktali(), '12|0|0');
    assert.equal(torekent.name, 'Törekent');
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    for (const tablo of ['neighborhood_points_log', 'neighborhood_points_listing_log']) {
      for (const client of [anon, org.u.sahip.client, service]) assert.ok((await client.from(tablo).select('neighborhood_id').limit(1)).error, tablo);
      for (const role of ['anon', 'authenticated', 'service_role'])
        assert.equal(psql('-c', `select has_table_privilege('${role}', 'public.${tablo}', 'select, insert, update, delete, truncate')`), 'f', `${tablo} ${role}`);
    }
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

  /** Paketi geri alır, mahallenin eski noktasını okur, işi yapar; sonunda paket yine uygulanmış olur */
  const geriAlinmisken = async (is, topla = () => {}) => {
    betik('05_rollback.sql');
    try {
      const m = await service.from('neighborhoods').select('latitude, longitude').eq('id', torekent.id).single();
      assert.ifError(m.error);
      const mahalle = [m.data.latitude, m.data.longitude];
      const merkez = [torekent.district.latitude, torekent.district.longitude];
      assert.notDeepEqual(mahalle, merkez);
      await is({ mahalle, merkez });
    } finally {
      topla();
      if (!uygulandi()) betik('03_apply.sql');
    }
    assert.equal(noktali(), '12|0|0');
  };
  const yaz = async (tablo, sutun, id, deger) => assert.ifError((await service.from(tablo).update(deger).eq(sutun, id)).error);
  const satir = (id, haric = '') => psql('-c', `select to_jsonb(p) ${haric} from public.properties p where p.id = '${id}'`);
  const NOKTASIZ = "- 'public_latitude' - 'public_longitude'";

  test('MN-06 eski noktadaki "mahalle bölgesi" ilan ilçe merkezine geçer, başka hiçbir şey değişmez; geri alma başlangıca döndürür', async (t) => {
    if (skip) return t.skip(skip);
    const baska = await fx.makeOrg('mn2', { sahip: 'owner' });
    await geriAlinmisken(async ({ mahalle, merkez }) => {
      const yayin = await ilan('yayında', { precision: 'neighborhood' }, org, { status: 'published', price: 900000, description: 'Deneme açıklaması. '.repeat(5) });
      const cop = await ilan('çöp kutusunda', { precision: 'neighborhood' });
      await yaz('properties', 'id', cop, { deleted_at: new Date().toISOString() });
      const tasinan = [yayin, cop, await ilan('taslak', { precision: 'neighborhood', latitude: 39.9901, longitude: 32.5601 }), await ilan('başka ofis', { precision: 'neighborhood' }, baska)];
      const tam = await ilan('tam', { precision: 'exact', latitude: mahalle[0], longitude: mahalle[1] });
      const yaklasik = await ilan('yaklaşık', { precision: 'approximate', latitude: 39.9901, longitude: 32.5601 });
      await yaz('properties', 'id', yaklasik, { public_latitude: mahalle[0], public_longitude: mahalle[1] });
      psql('-c', `begin; set local session_replication_role = replica; update public.properties set updated_at = now() - interval '9 days', price_previous = 1000000, price_previous_currency = 'TRY', price_dropped_at = now() - interval '9 days' where id = '${yayin}'; commit;`);
      const hepsi = [...tasinan, tam, yaklasik];
      for (const id of hepsi) assert.deepEqual(await nokta(id), mahalle);

      const yan = () =>
        psql('-c', `select (select count(*) from public.audit_logs), (select count(*) from public.property_price_history), (select md5(string_agg(x::text, '' order by x.id)) from public.property_public_prices x), (select md5(string_agg(x::text, '' order by x.property_id)) from public.property_locations x)`);
      const [tamSatir, noktasiz, yanda] = [hepsi.map((id) => satir(id)), hepsi.map((id) => satir(id, NOKTASIZ)), yan()];
      assert.match(noktasiz[0], /"price_previous": 1000000/);

      betik('03_apply.sql');
      for (const id of tasinan) assert.deepEqual(await nokta(id), merkez);
      for (const id of [tam, yaklasik]) assert.deepEqual(await nokta(id), mahalle);
      assert.deepEqual(hepsi.map((id) => satir(id, NOKTASIZ)), noktasiz);
      assert.equal(yan(), yanda);
      assert.doesNotMatch(betik('04_postflight.sql'), /HATA|DUR/);
      assert.equal(psql('-c', `select count(*) from public.neighborhood_points_listing_log where property_id in (${hepsi.map((id) => `'${id}'`).join(', ')})`), '4');

      assert.equal(geriAl().atlanan, 0);
      assert.deepEqual(hepsi.map((id) => satir(id)), tamSatir);
      assert.equal(yan(), yanda);
    });
  });

  test('MN-07 arada değişen ya da silinen ilanın üstüne yazılmaz ve sayılır; ötekiler geri yazılır', async (t) => {
    if (skip) return t.skip(skip);
    const oteki = await service.from('neighborhoods').select('id').eq('district_id', torekent.district.id).is('latitude', null).neq('id', torekent.id).limit(1).single();
    assert.ifError(oteki.error);
    await geriAlinmisken(async ({ mahalle, merkez }) => {
      const m = {};
      for (const ad of ['başlık', 'adres', 'gösterim', 'mahalle', 'elle', 'silinen']) m[ad] = await ilan(ad, { precision: 'neighborhood', latitude: 39.9901, longitude: 32.5601 });
      betik('03_apply.sql');
      await yaz('properties', 'id', m['başlık'], { title: 'MN deneme ilanı yeni başlık' });
      await yaz('property_locations', 'property_id', m.adres, { address: 'Deneme adresi' });
      await yaz('properties', 'id', m['gösterim'], { location_precision: 'exact' });
      await yaz('properties', 'id', m.mahalle, { neighborhood_id: oteki.data.id });
      await yaz('properties', 'id', m.elle, { public_latitude: 39.95, public_longitude: 32.55 });
      assert.ifError((await service.from('properties').delete().eq('id', m.silinen)).error);
      assert.deepEqual(await nokta(m.mahalle), merkez);
      const elde = [m['gösterim'], m.mahalle, m.elle];
      const once = elde.map((id) => satir(id));

      const sonuc = geriAl();
      assert.equal(sonuc.atlanan, 4);
      assert.ok(sonuc.geri >= 2);
      assert.deepEqual(elde.map((id) => satir(id)), once);
      for (const id of [m['başlık'], m.adres]) assert.deepEqual(await nokta(id), mahalle);
    });
  });

  test('MN-08 açık ilan kaydı: uygulama bekler ve o ilanı da taşır; karşılıklı beklemede uygulama vazgeçer, ilan kaydı sürer', async (t) => {
    if (skip) return t.skip(skip);
    const uygula = () => promisify(execFile)('psql', [dbUrl, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', 'supabase/ops/neighborhood_points/03_apply.sql']).then(() => 'tamam', (e) => String(e.stderr));
    const bekliyor = async (tablo) => {
      const son = Date.now() + 2500;
      while (psql('-c', `select count(*) from pg_locks where relation = 'public.${tablo}'::regclass and mode = 'ShareRowExclusiveLock' and not granted`) !== '1')
        assert.ok(Date.now() < son, `uygulama ${tablo} kilidinde beklemedi`);
    };
    const acik = []; // yarıda kalan testin açık işlemi kilidi tutmasın
    const oturum = () => {
      const p = spawn('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { stdio: ['pipe', 'pipe', 'pipe'] });
      acik.push(p);
      let cikti = '';
      let hata = '';
      p.stdout.on('data', (d) => (cikti += d));
      p.stderr.on('data', (d) => (hata += d));
      const bitti = new Promise((r) => p.on('close', (kod) => r({ kod, hata })));
      return {
        yolla: (sql) => p.stdin.write(`${sql}\n`),
        hazir: async (sql) => {
          p.stdin.write(`${sql}\nselect 'HAZIR';\n`);
          while (!cikti.includes('HAZIR')) {
            assert.equal(p.exitCode, null, hata);
            await new Promise((r) => p.stdout.once('data', r));
          }
        },
        bitir: () => {
          p.stdin.end();
          return bitti;
        },
      };
    };
    await geriAlinmisken(async ({ mahalle, merkez }) => {
      const id = await ilan('açık kayıt', { precision: 'exact', latitude: 39.9901, longitude: 32.5601 });
      const a = oturum();
      // Uygulama başlarken bu ilan henüz "tam konum" görünür; açık işlem onu eski mahalle noktasına almıştır
      await a.hazir(`begin; update public.property_locations set precision = 'neighborhood' where property_id = '${id}';`);
      const ilk = uygula();
      await bekliyor('property_locations');
      a.yolla('commit;');
      assert.deepEqual(await a.bitir(), { kod: 0, hata: '' });
      assert.equal(await ilk, 'tamam');
      assert.deepEqual(await nokta(id), merkez);

      betik('05_rollback.sql');
      assert.deepEqual(await nokta(id), mahalle);
      const b = oturum();
      await b.hazir(`begin; update public.properties set title = 'MN deneme ilanı açık başlık' where id = '${id}';`);
      const ikinci = uygula();
      await bekliyor('properties');
      b.yolla(`update public.property_locations set address = 'Deneme adresi' where property_id = '${id}'; commit;`);
      assert.deepEqual(await b.bitir(), { kod: 0, hata: '' });
      assert.match(await ikinci, /lock timeout/);
      assert.equal(uygulandi(), false);
      assert.deepEqual(await nokta(id), mahalle);
    }, () => acik.forEach((p) => p.kill()));
  });
});
