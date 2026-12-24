/**
 * "Fiyat düştü" kuralı veritabanında (supabase/pending/20270614000006_price_drop_rule.sql). Kural tablosu: supabase/ops/price_drop_rule/README.md
 *
 *   FDK-01  yayındaki ilanda aynı para biriminde düşüş yazılır (₺ ve dövizli); denetim kaydına gürültü eklenmez
 *   FDK-02  taslaktaki düzeltme ve yayınla aynı anda yapılan değişiklik düşüş değildir; yeni ilanda yayındaki düşüş yazılır
 *   FDK-03  yayından kaldır → fiyatı indir → yeniden yayınla: düşüş yok; fiyat değişmeden yeniden yayınla: var olan düşüş korunur
 *   FDK-04  artış önceki fiyatı siler; önce artırıp eski fiyata dönmek düşüş değildir (yeni ilanda da)
 *   FDK-05  indirimin geri alınması siler; aynı indirimin tekrarı 30 günün en düşüğüyle karşılaştırılır
 *   FDK-06  ₺ → $ geçişi iki adımda kaydedilse de düşüş değildir; birim oturduktan sonraki gerçek düşüş yazılır
 *   FDK-07  satılık → kiralık geçişi (iki adımda) düşüş değildir
 *   FDK-08  otomatik kaydın kısa süreli ara değerleri (eksik / fazla sıfır, boş alan) karşılaştırmaya girmez
 *   FDK-09  yayında değilken geçen süre ve fiyat sayılmaz (satıldı, arşiv, çöp kutusu)
 *   FDK-10  istemci bu alanları ekleyemez, değiştiremez; fiyat dönemleri tablosunu okuyamaz
 *   FDK-11  30 günden eski fiyat karşılaştırılmaz; 24 saat yayında kalmamış fiyattan indirim gösterilmez
 *   FDK-12  ziyaretçi para birimi alanını okuyabilir (site gösterimi buna bağlıdır)
 *   FDK-13  hemen geri alınan yanlış fiyat / para birimi, var olan gerçek düşüşü tarihiyle geri getirir ve geçmişi silmez
 *   FDK-14  uygulama anında yayındaki ilan: ilk 24 saatte düşüş yok; eski fiyat geçmişi yalnız temkinli yönde kullanılır; satırlar değişmez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; fiyat düşüşü testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: fiyat düşüşü testleri için DB_URL gerekli (sessizce atlanmaz)');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Fd-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const FIELDS = 'price, currency, price_previous, price_previous_currency, price_dropped_at';
let org;
let userId;
let owner; // oturum açmış ofis sahibi: panelin kullandığı yol
let prevSettings;
let base;
let n = 0;

const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};

const LOG = 'property_public_prices';
/** Yayındaki ilan: `days` gün önce yayınlanmış, fiyatı o günden beri aynı */
async function listing({ days = 10, status = 'published', ...row } = {}) {
  const at = ago(days);
  const p = ok(
    await service
      .from('properties')
      .insert({
        organization_id: org, reference_no: '', slug: '', title: `Fiyat kuralı sınama ilanı ${RUN} ${++n}`,
        description: 'Fiyat düşüşü kuralını sınamak için oluşturulan sentetik ilan kaydıdır; gerçek değildir.',
        listing_type: 'sale', status, price: 5_000_000, currency: 'TRY', ...base, ...(status === 'published' ? { published_at: at } : {}), ...row,
      })
      .select('id')
      .single(),
  );
  ok(await service.from('media_assets').insert({
    organization_id: org, property_id: p.id, kind: 'property_photo', status: 'ready', legacy_path: '/demo/sinama.webp', is_cover: true,
  }));
  if (status === 'published') await period(p.id, { price: row.price ?? 5_000_000, currency: row.currency ?? 'TRY', started_at: at, run_started_at: at });
  return p.id;
}
/** Yayında görülmüş bir fiyat dönemi ekler (geçmişi zamanla kurmak için; tabloyu yalnız sunucu yazabilir) */
const period = async (id, row) => ok(await service.from(LOG).insert({ property_id: id, listing_type: 'sale', currency: 'TRY', ...row }));
/** Yürürlükteki fiyatın başlangıcını `days` gün geriye taşır; bir önceki dönem de o anda bitmiş olur */
async function age(id, days) {
  const at = ago(days); // iki dönem tam aynı anda biter / başlar
  const [open, before] = ok(await service.from(LOG).select('id').eq('property_id', id).order('id', { ascending: false }).limit(2));
  ok(await service.from(LOG).update({ started_at: at }).eq('id', open.id));
  ok(await service.from(LOG).update({ run_started_at: at }).eq('id', open.id).gt('run_started_at', at));
  ok(await service.from(LOG).update({ dropped_at: at }).eq('id', open.id).not('dropped_at', 'is', null));
  if (before) ok(await service.from(LOG).update({ ended_at: at }).eq('id', before.id));
}
const set = async (id, patch) => {
  const rows = ok(await owner.from('properties').update(patch).eq('id', id).select(FIELDS));
  assert.equal(rows.length, 1, 'ilan güncellendi');
  return rows[0];
};
const assertDrop = (r, previous, currency = 'TRY', days = 0) => {
  assert.equal(Number(r.price_previous), previous, 'önceki fiyat');
  assert.equal(r.price_previous_currency, currency);
  assert.ok(Math.abs(Date.now() - days * DAY - Date.parse(r.price_dropped_at)) < 120_000, `düşüş tarihi ${days} gün önce`);
};
const assertNone = (r, why) =>
  assert.deepEqual([r.price_previous, r.price_previous_currency, r.price_dropped_at], [null, null, null], why);

before(async () => {
  if (skip) return;
  const probe = await service.from('properties').select('price_previous_currency').limit(1);
  if (probe.error && /42703|PGRST204|does not exist/.test(`${probe.error.code} ${probe.error.message}`)) {
    if (process.env.CI) throw new Error('CI: bekleyen migration (price_drop_rule) uygulanmamış');
    skip = 'price_previous_currency bu veritabanında yok (supabase/pending)';
    return;
  }
  assert.ifError(probe.error);
  prevSettings = ok(await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single());
  ok(await service.from('platform_settings').update({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false }).eq('id', true));
  org = ok(await service.from('organizations')
    .insert({ slug: `fdktest-${RUN}`, name: 'Fiyat Kuralı', reference_prefix: await freePrefix(service, 'F'), status: 'active' }).select('id').single()).id;
  ok(await service.from('organization_settings').insert({ organization_id: org, display_name: 'Fiyat Kuralı' }));
  ok(await service.from('subscriptions').insert({ organization_id: org, plan_id: 'profesyonel', status: 'active' }));
  const email = `fdk-${RUN}@example.test`;
  userId = ok(await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true })).user.id;
  ok(await service.from('organization_members').insert({ organization_id: org, user_id: userId, role: 'owner', status: 'active' }));
  owner = createClient(url, anonKey, opts);
  assert.ifError((await owner.auth.signInWithPassword({ email, password: PASSWORD })).error);
  const type = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await service.from('districts').select('id, city_id').limit(1).single());
  base = { property_type_id: type.id, city_id: district.city_id, district_id: district.id };
});

after(async () => {
  if (missing) return;
  if (prevSettings) ok(await service.from('platform_settings').update(prevSettings).eq('id', true));
  if (org) ok(await service.from('organizations').delete().eq('id', org));
  if (userId) await service.auth.admin.deleteUser(userId);
});

const it = (name, fn) => test(name, async (t) => (skip ? t.skip(skip) : fn(t)));

describe('Fiyat düşüşü kuralı (20270614000006)', () => {
  it('FDK-01 yayındaki gerçek düşüş yazılır (₺ ve dövizli); denetim kaydında yalnız fiyat değişikliği görünür', async () => {
    const tl = await listing();
    assertDrop(await set(tl, { price: 4_500_000 }), 5_000_000);
    const usd = await listing({ price: 100_000, currency: 'USD' });
    assertDrop(await set(usd, { price: 95_000 }), 100_000, 'USD');
    const audit = ok(await service.from('audit_logs').select('action').eq('target_type', 'property').eq('target_id', tl).neq('action', 'property.created'));
    assert.deepEqual(audit.map((a) => a.action), ['property.price_changed'], 'property.updated gürültüsü yok');
  });
  it('FDK-02 taslaktaki düzeltme ve yayınla aynı anda değişiklik düşüş değildir', async () => {
    const id = await listing({ status: 'draft', price: 45_000_000_000 });
    assertNone(await set(id, { price: 4_500_000 }), 'taslak');
    assertNone(await set(id, { status: 'published' }), 'ilk yayın');
    assertDrop(await set(id, { price: 4_250_000 }), 4_500_000); // yeni yayınlanan ilanda gerçek düşüş; taslaktaki 45 milyar değil
    const both = await listing({ status: 'draft' });
    assertNone(await set(both, { status: 'published', price: 4_000_000 }), 'yayınla aynı anda');
  });
  it('FDK-03 yayından kaldırıp indirme düşüş değildir; değişmeden yeniden yayınlama var olan düşüşü korur', async () => {
    const id = await listing();
    await set(id, { status: 'draft' });
    assertNone(await set(id, { price: 4_500_000 }), 'yayında değil');
    assertNone(await set(id, { status: 'published' }), 'yeniden yayın');
    const kept = await listing();
    const dropped = await set(kept, { price: 4_700_000 });
    await set(kept, { status: 'draft' });
    assert.deepEqual(await set(kept, { status: 'published' }), dropped, 'tarih yenilenmez');
    await set(kept, { status: 'draft' });
    assertNone(await set(kept, { price: 4_600_000 }), 'yayında olmayan değişiklik eskisini siler');
  });
  it('FDK-04 artış siler; önce artırıp eski fiyata dönmek düşüş değildir', async () => {
    const id = await listing();
    await set(id, { price: 4_500_000 });
    await age(id, 2);
    assertNone(await set(id, { price: 4_800_000 }), 'artış');
    const pump = await listing();
    assertNone(await set(pump, { price: 6_000_000 }), 'artış');
    await age(pump, 3);
    assertNone(await set(pump, { price: 5_000_000 }), 'eski fiyata dönüş');
    assertDrop(await set(pump, { price: 4_900_000 }), 5_000_000); // yapay 6 milyon değil, gerçek önceki fiyat
    const fresh = await listing({ days: 45 / 24 }); // 20 saat 5 milyon, 25 saat 6 milyon
    await set(fresh, { price: 6_000_000 });
    await age(fresh, 25 / 24);
    assertNone(await set(fresh, { price: 5_000_000 }), '24 saatten kısa kalan ilk fiyat da sayılır');
  });
  it('FDK-05 indirimin geri alınması siler; aynı indirimin tekrarı yeni düşüş değildir', async () => {
    const id = await listing();
    await set(id, { price: 4_500_000 });
    await age(id, 3);
    assertNone(await set(id, { price: 5_000_000 }), 'geri alındı');
    await age(id, 1.5);
    assertNone(await set(id, { price: 4_500_000 }), 'tekrar');
  });
  it('FDK-06 ₺ → $ iki adımda kaydedilse de düşüş değildir; birim oturduktan sonraki düşüş yazılır', async () => {
    const id = await listing({ price: 4_250_000 });
    await set(id, { price: 4_200_000 });
    assertNone(await set(id, { currency: 'USD' }), 'birim değişti');
    assertNone(await set(id, { price: 100_000 }), 'ikinci adım');
    assertNone(await set(id, { price: 95_000 }), 'birim yeni değişti');
    await age(id, 2);
    assertDrop(await set(id, { price: 90_000 }), 95_000, 'USD');
    await age(id, 1);
    assertNone(await set(id, { currency: 'TRY', price: 4_100_000 }), 'günler sonra eski birime dönüş de birim değişimidir');
  });
  it('FDK-07 satılık → kiralık iki adımda kaydedilse de düşüş değildir', async () => {
    const id = await listing();
    assertNone(await set(id, { listing_type: 'rent' }), 'tür değişti');
    assertNone(await set(id, { price: 25_000 }), 'kira bedeli');
    await age(id, 2);
    assertDrop(await set(id, { price: 24_000 }), 25_000);
  });
  it('FDK-08 kısa süreli ara değerler ve boş alan karşılaştırmaya girmez', async () => {
    const up = await listing();
    await set(up, { price: 50_000_000 });
    assertNone(await set(up, { price: 5_000_000 }), 'fazla sıfır düzeltildi');
    const down = await listing();
    await set(down, { price: 48 });
    assertDrop(await set(down, { price: 4_800_000 }), 5_000_000);
    const empty = await listing();
    assertNone(await set(empty, { price: null }), 'alan boşaltıldı');
    assertNone(await set(empty, { price: 6_000_000 }), 'artış');
    await age(empty, 25 / 24);
    assertNone(await set(empty, { price: 5_000_000 }), 'boş ara kayıt gerçek geçmişi gizlemez');
  });
  it('FDK-08b boş ve 0 fiyat ("Fiyat için arayın") ne düşüştür ne karşılaştırma fiyatı', async () => {
    const zero = await listing();
    assertNone(await set(zero, { price: 0 }), '0 yazıldı');
    await age(zero, 1);
    await set(zero, { price: 5_000_000 });
    await age(zero, 0.5);
    assertDrop(await set(zero, { price: 4_500_000 }), 5_000_000);
    const empty = await listing({ days: 40 });
    await set(empty, { price: null });
    await age(empty, 31);
    await set(empty, { price: 48_000_000 });
    await age(empty, 2 / 24);
    assertNone(await set(empty, { price: 4_800_000 }), 'boş geçen süre 24 saat ölçüsüne girmez');
  });
  it('FDK-09 yayında değilken geçen süre ve fiyat sayılmaz', async () => {
    const id = await listing();
    await set(id, { status: 'sold' });
    assertNone(await set(id, { price: 4_000_000 }), 'satıldı');
    assertNone(await set(id, { status: 'published' }), 'yayına döndü');
    // Bir yıl önce yayınlanmış; arşivde 10 milyona çıkarılıp yeniden yayınlanan ilan birkaç dakika sonra 6 milyona iner
    const old = await listing({ days: 365 });
    await set(old, { status: 'archived' });
    ok(await service.from(LOG).update({ ended_at: ago(31) }).eq('property_id', old));
    await set(old, { price: 10_000_000 });
    await set(old, { status: 'published' });
    assertNone(await set(old, { price: 6_000_000 }), 'birkaç dakika görülen fiyat');
    // Yayından kaldırılmışken indirilip (ya da yanlış yazılıp) yayına dönen fiyatın düzeltilmesi de düşüş değildir
    for (const offline of [4_400_000, 45_000_000]) {
      const back = await listing();
      await set(back, { status: 'archived' });
      await set(back, { price: offline });
      await set(back, { status: 'published' });
      assertNone(await set(back, { price: 4_500_000 }), `yayın dışında ${offline}`);
    }
    // Yazım hatası yayından kaldırılarak düzeltilirse de iz bırakmaz
    const fixed = await listing();
    await set(fixed, { price: 450 });
    await set(fixed, { status: 'archived' });
    await set(fixed, { price: 5_000_000 });
    await set(fixed, { status: 'published' });
    await age(fixed, 2);
    assertDrop(await set(fixed, { price: 4_500_000 }), 5_000_000);
    const bin = await listing();
    await set(bin, { deleted_at: new Date().toISOString() });
    const open = async () => ok(await service.from(LOG).select('id').eq('property_id', bin).is('ended_at', null)).length;
    assert.equal(await open(), 0, 'çöp kutusunda dönem kapanır');
    await set(bin, { deleted_at: null });
    assert.equal(await open(), 1, 'geri yüklenince açılır');
  });
  it('FDK-10 istemci bu alanları yazamaz; dönem tablosunu okuyamaz', async () => {
    const fake = { price_previous: 9_000_000, price_previous_currency: 'TRY', price_dropped_at: ago(0) };
    const id = await listing();
    assertNone(await set(id, fake), 'güncelleme');
    assertNone(ok(await owner.from('properties').insert({
      organization_id: org, reference_no: '', slug: '', title: `İstemci ilanı ${RUN}`, listing_type: 'sale', status: 'draft', price: 1_000_000, ...base, ...fake,
    }).select(FIELDS).single()), 'ekleme');
    for (const c of [owner, createClient(url, anonKey, opts)]) {
      assert.equal((await c.from(LOG).select('id').limit(1)).error?.code, '42501');
      assert.equal((await c.from(LOG).insert({ property_id: id, price: 9_000_000, currency: 'TRY', listing_type: 'sale' })).error?.code, '42501');
    }
  });
  it('FDK-11 30 günden eski fiyat karşılaştırılmaz; 24 saat yayında kalmamış fiyattan indirim gösterilmez', async () => {
    const id = await listing({ days: 90, price: 4_000_000 });
    await set(id, { price: 5_000_000 });
    await age(id, 45);
    assertDrop(await set(id, { price: 4_600_000 }), 5_000_000);
    const imported = await listing({ days: 90 });
    ok(await service.from(LOG).delete().eq('property_id', imported));
    assertNone(await set(imported, { price: 4_600_000 }), 'ne zamandır bu fiyatta olduğu bilinmiyor');
    await age(imported, 2);
    assertDrop(await set(imported, { price: 4_400_000 }), 4_600_000);
  });
  it('FDK-12 ziyaretçi yayındaki ilanda para birimi alanını okur', async () => {
    const id = await listing({ price: 100_000, currency: 'EUR' });
    await set(id, { price: 90_000 });
    const row = ok(await createClient(url, anonKey, opts).from('properties').select(FIELDS).eq('id', id).single());
    assertDrop(row, 100_000, 'EUR');
  });
  it('FDK-13 hemen geri alınan yanlış değer, gerçek düşüşü tarihiyle geri getirir ve geçmişi silmez', async () => {
    const id = await listing();
    await set(id, { price: 4_500_000 });
    await age(id, 3); // ilan satırındaki tarih sunucu tarafında geri alınamaz; dönem satırındaki geri yüklenir
    for (const slip of [{ price: 45_000_000 }, { price: null }, { price: 450 }, { currency: 'USD' }, { listing_type: 'rent' }]) {
      await set(id, slip);
      assertDrop(await set(id, { price: 4_500_000, currency: 'TRY', listing_type: 'sale' }), 5_000_000, 'TRY', 3);
    }
    const pump = await listing({ days: 200 });
    await set(pump, { currency: 'USD' });
    await set(pump, { currency: 'TRY' });
    await set(pump, { price: 6_000_000 });
    await age(pump, 25 / 24);
    assertNone(await set(pump, { price: 5_000_000 }), 'birim yanlışlığı aylarca süren fiyatı unutturmaz');
    const near = await listing();
    await set(near, { price: 4_510_000 });
    assertDrop(await set(near, { price: 4_500_000 }), 5_000_000); // birkaç saniye görülen 4.510.000 önceki fiyat olmaz
    const split = await listing({ days: 23 / 24 }); // 23 saat + yazım hatası + 23 saat: aynı fiyat kesintisiz sayılır
    ok(await service.from(LOG).update({ source: 'seed' }).eq('property_id', split));
    await set(split, { price: 50_000_000 });
    await set(split, { price: 5_000_000 });
    const held = ago(46 / 24); // iki tarih tek andan: aradaki 1 ms, fiyatı kesintisiz dönemin dışında bırakır
    ok(await service.from(LOG).update({ started_at: held, run_started_at: held }).eq('property_id', split));
    assertDrop(await set(split, { price: 4_500_000 }), 5_000_000);
  });
  it('FDK-14 uygulama anında yayındaki ilanlar temkinli başlar; ilan satırları değişmez', async () => {
    const id = await listing({ days: 60 });
    const pump = await listing({ days: 60 });
    await set(pump, { price: null }); // boş ara kayıt fiyat geçmişine yazılmaz
    await set(pump, { price: 6_000_000 });
    const badge = await listing({ days: 60 }); // uygulama öncesinden gelen düşüş, sonraki yazım hatasında kaybolmaz
    await set(badge, { price: 4_500_000 });
    const cleared = await listing({ days: 60 }); // uygulama anında fiyatı boş
    await set(cleared, { price: null });
    const foreign = await listing({ days: 60 }); // uygulama anında başka para biriminde
    await set(foreign, { currency: 'USD', price: 120_000 });
    const archived = await listing({ days: 60 });
    await set(archived, { status: 'archived' });
    // Kural hiç yokmuş gibi: kayıtlar silinir, bekleyen dosya yeniden çalışır; işlem geri alınır
    const pending = readFileSync(new URL('../../supabase/pending/20270614000006_price_drop_rule.sql', import.meta.url), 'utf8');
    const out = execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
      input: `begin;
        delete from public.property_public_prices where property_id in ('${id}', '${pump}', '${badge}', '${archived}', '${cleared}', '${foreign}');
        update public.property_price_history set changed_at = now() - interval '60 days' where property_id in ('${pump}', '${cleared}', '${foreign}') and new_price = 5000000 and currency = 'TRY';
        set local session_replication_role = replica;
        update public.properties set price_previous_currency = null where id = '${badge}'; -- eski kuralla yazılmış düşüş
        set local session_replication_role = origin;
        create temp table onceki on commit drop as select p.* from public.properties p where p.id in ('${id}', '${pump}', '${badge}', '${archived}', '${cleared}', '${foreign}');
        ${pending}
        select 'ayni', count(*) from public.properties p join onceki o on o.id = p.id where to_jsonb(p) = to_jsonb(o);
        select 'donem', source, price::int, ended_at is null from public.property_public_prices where property_id = '${pump}';
        update public.properties set price = 4500000 where id = '${id}';
        select 'ilk', price_previous from public.properties where id = '${id}';
        update public.property_public_prices set started_at = now() - interval '2 days', run_started_at = now() - interval '2 days' where property_id = '${pump}' and source = 'seed';
        update public.properties set price = 5000000 where id = '${pump}';
        select 'eskiye', price_previous from public.properties where id = '${pump}';
        update public.properties set price = 4800000 where id = '${pump}';
        select 'altina', price_previous::int from public.properties where id = '${pump}';
        update public.properties set price = 45000000 where id = '${badge}';
        update public.properties set price = 4500000 where id = '${badge}';
        select 'eski', p.price_previous::int, p.price_dropped_at = o.price_dropped_at from public.properties p join onceki o using (id) where id = '${badge}';
        update public.properties set price = 4400000 where id = '${badge}';
        select 'daha', p.price_previous from public.properties p where id = '${badge}';
        update public.properties set price = 6000000 where id = '${archived}';
        update public.properties set status = 'published' where id = '${archived}';
        update public.property_public_prices set started_at = now() - interval '25 hours', run_started_at = now() - interval '25 hours' where property_id = '${archived}' and ended_at is null;
        update public.properties set price = 5000000 where id = '${archived}';
        select 'arsiv', price_previous from public.properties where id = '${archived}';
        update public.properties set price = 6000000, currency = 'TRY' where id in ('${cleared}', '${foreign}');
        update public.property_public_prices set started_at = now() - interval '25 hours', run_started_at = now() - interval '25 hours'
         where property_id in ('${cleared}', '${foreign}') and ended_at is null;
        update public.properties set price = 5000000 where id in ('${cleared}', '${foreign}');
        select 'bos-doviz', count(price_previous) from public.properties where id in ('${cleared}', '${foreign}');
        rollback;`,
    }).trim().split('\n');
    // Dönemlerin ekleniş (id) sırası kuralın parçası değil: zamanı started_at / ended_at taşır, fonksiyon sıraya bakmaz. Küme olarak
    // karşılaştırılır; eksik, fazla, yinelenen ya da farklı değerli satır yine düşürür.
    const isPeriod = (line) => line.startsWith('donem|');
    assert.deepEqual(out.filter(isPeriod).sort(), ['donem|history|5000000|f', 'donem|history|6000000|f', 'donem|seed|6000000|t']);
    assert.deepEqual(out.filter((line) => !isPeriod(line)), ['ayni|6', 'ilk|', 'eskiye|', 'altina|5000000', 'eski|5000000|t', 'daha|', 'arsiv|', 'bos-doviz|0']);
  });
});
