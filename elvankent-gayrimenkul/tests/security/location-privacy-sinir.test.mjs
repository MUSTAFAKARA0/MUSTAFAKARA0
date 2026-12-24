/**
 * Konum gizliliği, sınır durumları (supabase/pending/20270615000001_location_privacy.sql). Temel kurallar: location-privacy.test.mjs
 *
 *   KG-14  ada / parsel kaydı yalnız kendi ilanına yazılır: var olan ilan kimliğiyle ekleme denemesi (yoksay / birleştir) hiçbir kaydı değiştirmez, açmaz
 *   KG-15  aynı ofiste yetkisiz rol ve UPDATE yolu; ofisi uyuşmayan kayıt veritabanında tutulamaz; sahibin birleştirmeli eklemesi çalışır
 *   KG-16  birkaç metrelik düzeltme yayın noktasını oynatmaz; aynı binadaki ilanlar aynı noktayı verir (farklı yerlerde)
 *   KG-17  eşzamanlı ilk kayıtlar tek yayın noktası üretir
 *   KG-18  aynı ilanlara iki yönden eşzamanlı yazma karşılıklı kilitlenmez; sonuç ilandaki seçime uyar
 *   KG-19  konum kaydı olmayan ilanda gösterim gidip gelince nokta kaymaz, kesin nokta seçilince aynen geri gelir
 *   KG-20  04 geri alınmış paketi, konum kaydı olmayan yaklaşık ilanı ve değişmiş fonksiyonu yakalar; 01 yarım koordinatı sayar
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('kgs');
let A;
let B;
let base;
let n = 0;
const text = () => ({ title: `Konum sınır ilanı ${W.run} ${++n}`, description: 'Konum gizliliğini sınamak için oluşturulan sentetik ilan kaydıdır; gerçek değildir.' });
async function listing(point, { precision = 'approximate', ...row } = {}, org = A) {
  const p = ok(await service.from('properties').insert({
    organization_id: org.id, reference_no: '', slug: '', ...text(), listing_type: 'sale', status: 'published', price: 1_000_000, currency: 'TRY', location_precision: precision, ...base, ...row,
  }).select('id').single());
  if (point) ok(await service.from('property_locations').insert({ property_id: p.id, organization_id: org.id, latitude: point.lat, longitude: point.lng, precision }));
  return p.id;
}
const seen = async (id) => {
  const r = ok(await anon.from('properties').select('public_latitude, public_longitude').eq('id', id).single());
  return `${Number(r.public_latitude)},${Number(r.public_longitude)}`;
};
const parcel = (id) => psql(`select organization_id || ',' || coalesce(block_no, '-') || ',' || coalesce(parcel_no, '-') from public.property_parcels where property_id = '${id}'`);
const shift = (p, metres, angle) => ({ lat: Number((p.lat + (metres * Math.cos(angle)) / 111_200).toFixed(6)), lng: Number((p.lng + (metres * Math.sin(angle)) / (111_320 * Math.cos((p.lat * Math.PI) / 180))).toFixed(6)) });
const somewhere = () => ({ lat: Number((39.7 + Math.random() * 0.2).toFixed(6)), lng: Number((32.3 + Math.random() * 0.2).toFixed(6)) });
const ops = (f) => psql(readFileSync(new URL(`../../supabase/ops/location_privacy/${f}`, import.meta.url), 'utf8').replace(/^\s*notify pgrst.*$/gm, ''));
/** Ayrı bağlantıda SQL çalıştırır; hata çıktısını döndürür */
const session = (sql) => new Promise((resolve, reject) => {
  const child = spawn('psql', [process.env.DB_URL, '-X', '-q', '-v', 'ON_ERROR_STOP=0', '-v', 'VERBOSITY=terse']);
  let err = '';
  child.stdout.resume();
  child.stderr.on('data', (d) => (err += d));
  child.on('error', reject);
  child.on('close', () => resolve(err));
  child.stdin.end(sql);
});

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner', izleyen: 'viewer', editor: 'editor', danisman: 'agent' });
  B = await W.org('b', { sahip: 'owner' });
  const type = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  const hood = ok(await service.from('neighborhoods').select('id, district:districts(id, city_id)').not('latitude', 'is', null).not('longitude', 'is', null).limit(1).single());
  base = { property_type_id: type.id, city_id: hood.district.city_id, district_id: hood.district.id, neighborhood_id: hood.id };
});
after(() => W.stop());
const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('Konum gizliliği: sınır durumları (20270615000001)', { concurrency: false }, () => {
  it('KG-14 başka ofis, var olan ilan kimliğiyle ada / parsel yazamaz ve okuyamaz', async () => {
    const p = somewhere();
    const full = await listing(p, { block_no: '101', parcel_no: '5' });
    const empty = await listing(p);
    const row = (id) => ({ id, organization_id: B.id, ...text(), listing_type: 'sale', category: 'konut', status: 'draft', reference_no: '', slug: '', ...base, block_no: 'X', parcel_no: 'Y' });
    for (const id of [full, empty]) {
      for (const ignoreDuplicates of [true, false]) await B.u.sahip.client.from('properties').upsert(row(id), { onConflict: 'id', ignoreDuplicates }).select('id');
      await B.u.sahip.client.from('properties').insert(row(id)).select('id');
      await B.u.sahip.client.from('properties').update({ block_no: 'X', parcel_no: 'Y' }).eq('id', id).select('id');
      await anon.from('properties').upsert(row(id), { onConflict: 'id', ignoreDuplicates: true });
    }
    assert.equal(parcel(full), `${A.id},101,5`, 'kayıtlı değer değişmedi');
    assert.equal(parcel(empty), '', 'kayıt açılmadı');
    ok(await A.u.sahip.client.from('properties').update({ block_no: '2024', parcel_no: '77' }).eq('id', empty).select('id').single());
    assert.equal(parcel(empty), `${A.id},2024,77`);
    assert.deepEqual(ok(await B.u.sahip.client.from('property_parcels').select('block_no').in('property_id', [full, empty])), [], 'başka ofis okuyamaz');
    assert.equal(ok(await A.u.sahip.client.from('property_parcels').select('block_no').in('property_id', [full, empty])).length, 2, 'ilanın ofisi okur');
  });

  it('KG-15 aynı ofis: yetkisiz rol, UPDATE yolu, birleştirmeli ekleme, ofis uyuşmazlığı', async () => {
    const id = await listing(somewhere(), { block_no: '7', parcel_no: '8' });
    const row = (v) => ({ id, organization_id: A.id, ...text(), listing_type: 'sale', category: 'konut', status: 'draft', reference_no: '', slug: '', ...base, block_no: v, parcel_no: v });
    // Yoksayılan ekleme ilanı değiştirmez, dolayısıyla ada / parseli de (yazma yetkisi olsa bile)
    for (const u of ['izleyen', 'editor', 'danisman', 'sahip']) {
      await A.u[u].client.from('properties').upsert(row(`Y-${u}`), { onConflict: 'id', ignoreDuplicates: true }).select('id');
      assert.equal(parcel(id), `${A.id},7,8`, `${u}: yoksayılan ekleme`);
    }
    await A.u.izleyen.client.from('properties').upsert(row('Z'), { onConflict: 'id' }).select('id');
    await A.u.izleyen.client.from('properties').update({ block_no: 'Z' }).eq('id', id).select('id');
    assert.equal(parcel(id), `${A.id},7,8`, 'izleyen değiştiremez');
    // Düzenleme yetkisi olan: UPDATE çalışır, birleştirmeli ekleme değeri kaybetmez
    ok(await A.u.editor.client.from('properties').update({ block_no: '9' }).eq('id', id).select('id').single());
    assert.equal(parcel(id), `${A.id},9,8`);
    const draft = ok(await A.u.sahip.client.from('properties').insert({ ...row('1'), id: randomUUID() }).select('id').single()).id;
    assert.equal(parcel(draft), `${A.id},1,1`, 'yeni ilan');
    const ref = ok(await service.from('properties').select('reference_no, slug').eq('id', draft).single());
    const merged = await A.u.sahip.client.from('properties').upsert({ ...row('2'), id: draft, slug: ref.slug }, { onConflict: 'id' }).select('id, block_no');
    // İlan no her eklemede yeniden üretilir; birleştirmeli ekleme bu yüzden (paketten bağımsız) reddedilebilir. İki durumda da tutarlı kalmalı
    if (merged.error) assert.equal(parcel(draft), `${A.id},1,1`, merged.error.message);
    else assert.equal(parcel(draft), `${A.id},2,2`, 'birleştirmeli ekleme');
    assert.throws(() => psql(`insert into public.property_parcels (property_id, organization_id, block_no) values ('${id}', '${B.id}', 'X') on conflict (property_id) do update set organization_id = excluded.organization_id`), /foreign key/, 'uyuşmayan ofis tutulamaz');
    assert.equal(psql('select count(*) from public.property_parcels x join public.properties p on p.id = x.property_id where p.organization_id <> x.organization_id'), '0');
  });

  it('KG-16 birkaç metrelik düzeltme ve aynı bina', async () => {
    const points = [{ lat: 39.95004, lng: 32.6505 }, { lat: 39.95123, lng: 32.65 }, ...Array.from({ length: 25 }, somewhere)];
    for (const p of points) {
      const id = await listing(p);
      const first = await seen(id);
      for (let i = 0; i < 4; i++) {
        const q = shift(p, 9, (i * Math.PI) / 2);
        ok(await A.u.sahip.client.from('property_locations').upsert({ property_id: id, organization_id: A.id, latitude: q.lat, longitude: q.lng, precision: 'approximate' }, { onConflict: 'property_id' }));
        assert.equal(await seen(id), first, '9 m düzeltme');
        assert.equal(await seen(await listing(q)), first, 'aynı binada ikinci ilan');
      }
    }
  });

  it('KG-17 eşzamanlı ilk kayıtlar tek yayın noktası üretir', async () => {
    for (let round = 0; round < 4; round++) {
      const p = somewhere();
      const ids = await Promise.all(Array.from({ length: 10 }, () => listing(null)));
      await Promise.all(ids.map((id, i) => service.from('property_locations').insert({ property_id: id, organization_id: A.id, latitude: shift(p, 5, i).lat, longitude: shift(p, 5, i).lng, precision: 'approximate' }).then(ok)));
      assert.equal(new Set(await Promise.all(ids.map(seen))).size, 1);
    }
  });

  it('KG-18 iki yönden eşzamanlı yazma kilitlenmez', async () => {
    const p = somewhere();
    const ids = await Promise.all(Array.from({ length: 3 }, () => listing(p)));
    const loop = (fn) => Array.from({ length: 240 }, (_, i) => fn(ids[i % ids.length], i)).join('\n');
    const errors = (await Promise.all([
      session(loop((id, i) => `update public.properties set location_precision = '${['neighborhood', 'approximate', 'exact'][Math.floor(i / 3) % 3]}' where id = '${id}';`)),
      session(loop((id, i) => `update public.property_locations set address = 'a${i}', latitude = ${p.lat} + ${i % 5} * 0.00001 where property_id = '${id}';`)),
      session(loop((id, i) => `insert into public.property_locations (property_id, organization_id, latitude, longitude, precision, address) select id, organization_id, ${p.lat}, ${p.lng}, location_precision, 'u${i}' from public.properties where id = '${id}' on conflict (property_id) do update set latitude = excluded.latitude, longitude = excluded.longitude, precision = excluded.precision, address = excluded.address;`)),
    ])).join('');
    assert.equal((errors.match(/deadlock detected/g) ?? []).length, 0, errors.slice(0, 400));
    assert.equal(errors.trim(), '');
    for (const precision of ['neighborhood', 'approximate']) {
      for (const id of ids) ok(await A.u.sahip.client.from('properties').update({ location_precision: precision }).eq('id', id).select('id').single());
      assert.equal(psql(`select count(*) from public.properties x join public.property_locations l on l.property_id = x.id where x.id in ('${ids.join("','")}') and (l.precision <> x.location_precision or (x.public_latitude, x.public_longitude) = (l.latitude, l.longitude))`), '0', precision);
    }
  });

  it('KG-19 konum kaydı olmayan ilan: gösterim gidip gelir', async () => {
    const p = somewhere();
    const id = await listing(null, { precision: 'exact', public_latitude: p.lat, public_longitude: p.lng });
    const to = async (precision) => {
      ok(await A.u.sahip.client.from('properties').update({ location_precision: precision }).eq('id', id).select('id').single());
      return seen(id);
    };
    const approx = await to('approximate');
    assert.notEqual(approx, `${p.lat},${p.lng}`);
    for (let i = 0; i < 3; i++) {
      await to('neighborhood');
      assert.equal(await to('approximate'), approx, 'kaymaz');
    }
    assert.equal(await to('exact'), `${p.lat},${p.lng}`, 'ofisin girdiği nokta kaybolmaz');
    assert.equal(await to('approximate'), approx);
  });

  it('KG-20 01 ve 04 bozuk durumu yakalar', async () => {
    const bad = (out) => out.split('\n').filter((l) => /\|HATA/.test(l));
    ops('03_apply.sql');
    assert.deepEqual(bad(ops('04_postflight.sql')), [], 'sağlam durumda HATA yok');
    const halves = () => Number(ops('01_preflight.sql').match(/tek koordinat[^|]*\|(\d+)\|/i)?.[1]);
    const was = halves();
    try {
      const id = await listing(null, { public_latitude: 39.8, public_longitude: 32.4 });
      assert.ok(bad(ops('04_postflight.sql')).length > 0, 'konum kaydı olmayan yaklaşık ilan');
      ok(await service.from('properties').delete().eq('id', id));
      const half = await listing(somewhere());
      psql(`begin; set local session_replication_role = replica; update public.property_locations set longitude = null where property_id = '${half}'; commit;`);
      assert.equal(halves(), was + 1, '01 yarım koordinatı sayar');
      ops('03_apply.sql');
      assert.deepEqual(bad(ops('04_postflight.sql')), [], '03 yarım koordinatı noktasız sayar');
      for (const f of ['_public_location', 'properties_public_location', 'properties_location_precision_sync', 'property_parcels_capture']) {
        const def = psql(`select pg_get_functiondef(oid) from pg_proc where proname = '${f}' and pronamespace = 'public'::regnamespace`);
        psql(def.replace(/\nbegin\n/, '\nbegin\n  perform 1;\n'));
        assert.ok(bad(ops('04_postflight.sql')).length > 0, `değişmiş ${f}`);
        psql(def);
      }
      ops('05_rollback.sql');
      assert.ok(bad(ops('04_postflight.sql')).length > 0, '05 sonrası TAMAM denmez');
    } finally {
      ops('03_apply.sql');
      psql("notify pgrst, 'reload schema'");
    }
    assert.deepEqual(bad(ops('04_postflight.sql')), []);
  });
});
