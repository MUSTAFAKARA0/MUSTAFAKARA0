/**
 * Konum kayıt türleri (supabase/pending/20270616000004_location_places.sql, KY) ve Türkiye geneli liste betikleri
 * (scripts/mahalle-paketi.mjs; burada yalnız uydurma liste kullanılır).
 *
 *   KY-01  ziyaretçi tür ve semt adını okur; ne ziyaretçi ne ofis üyesi mahalle ya da semt ekleyebilir
 *   KY-02  bildirim: yetkili üye yalnız kendi ofisine ve kendi ilanına bağlı yazar; kimlik ve zaman istemciden alınmaz; tekrar 23505
 *   KY-03  bildirimi yalnız ofisin üyeleri okur; güncelleme ve silme kapalı; ziyaretçi okuyamaz
 *   KY-04  ofis başına günlük üst sınır eşzamanlı istekle aşılamaz; öteki ofisi etkilemez
 *   KY-05  Elvankent semttir; kimliği ve adresi aynıdır; semt adı mahalleyle birlikte silinir
 *   KY-06  geri alma: bildirim varken durur
 *   KY-07  uydurma ülke listesi: uygula → denetle → kullanılan satır varken geri al → yeniden uygula → geri al; bağlar aynı
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { betikler, ilceKumesi, listeHazirla } from '../../scripts/mahalle-paketi.mjs';
import { anon, denied, errText, makeWorld, missing, newClient, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('ky');
const O = {};
const T = 'missing_neighborhood_reports';
let uygulandi = false;
let ilce;
const dosya = (sql) => execFileSync('psql', [process.env.DB_URL, '-X', '-q', '-A', '-t', '-F', '|', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8', maxBuffer: 1 << 24 }).trim();

before(async () => {
  if (missing) return;
  uygulandi = psql(`select to_regclass('public.${T}') is not null`) === 't';
  if (!uygulandi) {
    if (process.env.CI) throw new Error('CI: KY uygulanmamış');
    return;
  }
  await W.start();
  const tip = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  ilce = ok(await service.from('districts').select('id, city_id, cities!inner(slug)').eq('slug', 'cankaya').eq('cities.slug', 'ankara').single());
  for (const k of ['a', 'b']) {
    O[k] = await W.org(k, { sahip: 'owner', danisman: 'agent', izleyen: 'viewer' });
    O[k].ilan = ok(await service.from('properties').insert({ organization_id: O[k].id, title: `KY ${k}`, listing_type: 'sale', property_type_id: tip.id, city_id: ilce.city_id, district_id: ilce.id }).select('id').single()).id;
  }
});
after(async () => {
  if (missing || !uygulandi) return;
  if (psql("select to_regclass('public.location_nationwide_log') is not null") === 't') dosya(betikler(liste(), 'uydurma')['05_rollback.sql']);
  await W.stop();
});
const it = (name, fn) => test(name, async (t) => (missing || !uygulandi ? t.skip('Yerel Supabase yok ya da KY uygulanmamış') : fn(t)));
const bildirim = (o, ek = {}) => ({ organization_id: o.id, district_id: ilce.id, name: 'Uydurma', slug: 'uydurma', property_id: o.ilan, ...ek });

/** Her ilçeye bir mahalle ve bir köy: gerçek yer adı değildir */
function liste() {
  const satirlar = readFileSync('supabase/data/konum/il_ilce.csv', 'utf8').trim().split('\n').slice(1).map((l) => l.split(';')).flatMap(([il, ad]) => [`${il};${ad};Uydurma;mahalle;${ad}`, `${il};${ad};Uydurma;koy;`]);
  const r = listeHazirla(['il;ilce;ad;tur;belediye', ...satirlar].join('\n'), ilceKumesi());
  assert.deepEqual(r.hatalar, []);
  return r.satirlar;
}

describe('KY konum kayıt türleri (20270616000004)', { concurrency: false }, () => {
  it('KY-01 okuma açık, ortak listeye istemci yazamaz', async () => {
    const m = ok(await anon.from('neighborhoods').select('id, kind').limit(1).single());
    assert.ok(['mahalle', 'semt'].includes(m.kind));
    ok(await anon.from('neighborhood_aliases').select('name'));
    for (const c of [anon, O.a.u.sahip.client]) {
      assert.ok(denied(await c.from('neighborhoods').insert({ district_id: ilce.id, name: 'KY ek', slug: 'ky-ek' }).select('id')));
      assert.ok(denied(await c.from('neighborhoods').update({ kind: 'koy' }).eq('id', m.id).select('id')));
      assert.ok(denied(await c.from('neighborhood_aliases').insert({ neighborhood_id: m.id, name: 'KY ek', slug: 'ky-ek' }).select('id')));
    }
  });

  it('KY-02 bildirim yazma', async () => {
    const { danisman, izleyen } = O.a.u;
    const eski = '2020-01-01T00:00:00Z';
    ok(await danisman.client.from(T).insert(bildirim(O.a, { created_by: O.b.u.sahip.id, created_at: eski })));
    const r = ok(await service.from(T).select('*').eq('organization_id', O.a.id).single());
    assert.equal(r.created_by, danisman.id);
    assert.ok(new Date(r.created_at).getTime() > Date.now() - 600_000);
    assert.equal((await danisman.client.from(T).insert(bildirim(O.a))).error?.code, '23505');
    assert.ok(denied(await izleyen.client.from(T).insert(bildirim(O.a, { slug: 'izleyen' })).select('id')), 'yetkisiz rol');
    assert.ok((await danisman.client.from(T).insert(bildirim(O.b, { slug: 'baska' }))).error, 'başka ofis adına');
    assert.match(errText(await danisman.client.from(T).insert(bildirim(O.a, { slug: 'baska-ilan', property_id: O.b.ilan }))), /mismatch/);
    assert.ok((await anon.from(T).insert(bildirim(O.a, { slug: 'ziyaretci' }))).error);
    assert.equal(ok(await service.from('neighborhoods').select('id').eq('slug', 'uydurma')).length, 0, 'ortak listeye eklenmez');
  });

  it('KY-03 bildirim okuma', async () => {
    for (const u of Object.values(O.a.u)) assert.equal(ok(await u.client.from(T).select('id')).length, 1);
    assert.equal(ok(await O.b.u.sahip.client.from(T).select('id')).length, 0);
    assert.ok(denied(await newClient().from(T).select('id')));
    assert.ok(denied(await O.a.u.sahip.client.from(T).update({ name: 'Değişti' }).eq('organization_id', O.a.id).select('id')));
    assert.ok(denied(await O.a.u.sahip.client.from(T).delete().eq('organization_id', O.a.id).select('id')));
    assert.equal(ok(await service.from(T).select('name').eq('organization_id', O.a.id).single()).name, 'Uydurma');
  });

  it('KY-04 günlük sınır', async () => {
    ok(await service.from(T).insert(Array.from({ length: 47 }, (_, i) => bildirim(O.a, { slug: `dolgu-${i}` }))));
    const c = O.a.u.sahip.client;
    const r = await Promise.all(Array.from({ length: 6 }, (_, i) => c.from(T).insert(bildirim(O.a, { slug: `yaris-${i}` }))));
    assert.equal(r.filter((x) => !x.error).length, 2);
    for (const x of r.filter((y) => y.error)) assert.match(errText(x), /rate_limited/);
    ok(await O.b.u.sahip.client.from(T).insert(bildirim(O.b)));
  });

  it('KY-05 semt', async () => {
    const e = ok(await service.from('neighborhoods').select('slug, kind, district:districts!inner(slug)').eq('kind', 'semt'));
    assert.deepEqual(e.map((x) => `${x.district.slug}/${x.slug}`), ['etimesgut/elvankent']);
    const m = ok(await service.from('neighborhoods').insert({ district_id: ilce.id, name: 'KY geçici', slug: 'ky-gecici' }).select('id').single());
    ok(await service.from('neighborhood_aliases').insert({ neighborhood_id: m.id, name: 'KY semt', slug: 'ky-semt' }));
    ok(await service.from('neighborhoods').delete().eq('id', m.id));
    assert.equal(ok(await service.from('neighborhood_aliases').select('id').eq('slug', 'ky-semt')).length, 0);
  });

  it('KY-06 bildirim varken geri alma durur', () => {
    assert.throws(() => dosya(readFileSync('supabase/ops/location_places/05_rollback.sql', 'utf8')), /DUR: \d+ eksik mahalle bildirimi/);
    assert.equal(psql(`select count(*) from public.${T} where organization_id = '${O.a.id}'`), '50');
  });

  it('KY-07 uydurma ülke listesi', async () => {
    const satirlar = liste();
    assert.equal(satirlar.length, 971 * 2);
    const b = betikler(satirlar, 'uydurma');
    const oku = (f) => dosya(b[f]);
    const once = oku('02_save_state.sql');
    const on = oku('01_preflight.sql').split('\n').slice(0, 4);
    assert.doesNotMatch(on.join('\n'), /DUR/);
    dosya(b['03_apply.sql']);
    const son = oku('04_postflight.sql');
    assert.doesNotMatch(son, /HATA/);
    const deger = (metin, n) => metin.split('\n').slice(0, n).map((l) => l.split('|').slice(0, 3).join('|'));
    assert.deepEqual(deger(son, 4), deger(once, 4));
    assert.throws(() => dosya(b['03_apply.sql']), /DUR: liste zaten yüklü/);
    assert.throws(() => dosya(readFileSync('supabase/ops/location_places/05_rollback.sql', 'utf8')), /DUR: önce Türkiye geneli liste/);
    // Ofis yeni satırlardan birini kullanır: geri alma onu bırakır, ilanın bağı kopmaz
    const m = ok(await service.from('neighborhoods').select('id').eq('district_id', ilce.id).eq('kind', 'koy').single());
    ok(await service.from('properties').update({ neighborhood_id: m.id }).eq('id', O.a.ilan).select('id'));
    dosya(b['05_rollback.sql']);
    assert.equal(ok(await service.from('properties').select('neighborhood_id').eq('id', O.a.ilan).single()).neighborhood_id, m.id);
    assert.equal(psql('select count(*) from public.neighborhoods'), '97');
    // Elle eklenmiş, listede olmayan kayıt varken durur; yalnız geri almadan kalan satır varken yeniden uygulanır, bağ sürer
    const elle = ok(await service.from('neighborhoods').insert({ district_id: ilce.id, name: 'Elle', slug: 'elle' }).select('id').single());
    assert.throws(() => dosya(b['03_apply.sql']), /DUR: öteki ilçelerde listede olmayan mahalle/);
    ok(await service.from('neighborhoods').delete().eq('id', elle.id));
    dosya(b['03_apply.sql']);
    assert.doesNotMatch(oku('04_postflight.sql'), /HATA/);
    assert.equal(ok(await service.from('properties').select('neighborhood_id').eq('id', O.a.ilan).single()).neighborhood_id, m.id);
    dosya(b['05_rollback.sql']);
    ok(await service.from('properties').update({ neighborhood_id: null }).eq('id', O.a.ilan).select('id'));
    ok(await service.from('neighborhoods').delete().eq('id', m.id));
    assert.deepEqual(oku('01_preflight.sql').split('\n').slice(0, 4), on);
    assert.equal(psql('select count(*) from public.neighborhoods'), '96');
  });
});
