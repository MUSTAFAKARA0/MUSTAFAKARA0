/**
 * "Fiyat düştü" kuralı veritabanında (supabase/pending/20270614000006_price_drop_rule.sql). Kural tablosu: supabase/ops/price_drop_rule/README.md
 *
 *   FDK-01  yayındaki ilanda aynı para biriminde düşüş yazılır (₺ ve dövizli); denetim kaydına gürültü eklenmez
 *   FDK-02  taslaktaki düzeltme ve yayınla aynı anda yapılan değişiklik düşüş değildir
 *   FDK-03  yayından kaldır → fiyatı indir → yeniden yayınla: düşüş yok; fiyat değişmeden yeniden yayınla: var olan düşüş korunur
 *   FDK-04  artış önceki fiyatı siler; önce artırıp eski fiyata dönmek düşüş değildir
 *   FDK-05  indirimin geri alınması siler; aynı indirimin tekrarı 30 günün en düşüğüyle karşılaştırılır
 *   FDK-06  ₺ → $ geçişi iki adımda kaydedilse de düşüş değildir; birim oturduktan sonraki gerçek düşüş yazılır
 *   FDK-07  satılık → kiralık geçişi (iki adımda) düşüş değildir
 *   FDK-08  otomatik kaydın kısa süreli ara değerleri (eksik / fazla sıfır) karşılaştırmaya girmez
 *   FDK-09  satıldı durumundaki değişiklik düşüş değildir ve yayına dönünce görünmez
 *   FDK-10  istemci bu alanları ekleyemez, değiştiremez
 *   FDK-11  30 günden eski fiyat karşılaştırılmaz; geçmişi eksik ilanda (v1'den taşınan) yürürlükteki fiyat kullanılır
 *   FDK-12  ziyaretçi para birimi alanını okuyabilir (site gösterimi buna bağlıdır)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; fiyat düşüşü testleri yalnızca yerel Supabase ile çalışır`);
}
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
  await age(p.id, days);
  return p.id;
}
/** En son fiyat değişikliğini `days` gün geriye taşır (o fiyat o günden beri geçerli sayılır) */
async function age(id, days) {
  const [last] = ok(await service.from('property_price_history').select('id').eq('property_id', id).order('id', { ascending: false }).limit(1));
  ok(await service.from('property_price_history').update({ changed_at: ago(days) }).eq('id', last.id));
}
const set = async (id, patch) => {
  const rows = ok(await owner.from('properties').update(patch).eq('id', id).select(FIELDS));
  assert.equal(rows.length, 1, 'ilan güncellendi');
  return rows[0];
};
const read = async (id) => ok(await service.from('properties').select(FIELDS).eq('id', id).single());
const assertDrop = (r, previous, currency = 'TRY') => {
  assert.equal(Number(r.price_previous), previous, 'önceki fiyat');
  assert.equal(r.price_previous_currency, currency);
  assert.ok(Math.abs(Date.now() - Date.parse(r.price_dropped_at)) < 120_000, 'düşüş tarihi şimdi');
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
    const settled = await listing({ days: 40, price: 100_000, currency: 'USD', price_basis_at: ago(20) });
    assertDrop(await set(settled, { price: 95_000 }), 100_000, 'USD');
  });
  it('FDK-07 satılık → kiralık iki adımda kaydedilse de düşüş değildir', async () => {
    const id = await listing();
    assertNone(await set(id, { listing_type: 'rent' }), 'tür değişti');
    assertNone(await set(id, { price: 25_000 }), 'kira bedeli');
  });
  it('FDK-08 kısa süreli ara değerler karşılaştırmaya girmez', async () => {
    const up = await listing();
    await set(up, { price: 50_000_000 });
    assertNone(await set(up, { price: 5_000_000 }), 'fazla sıfır düzeltildi');
    const down = await listing();
    await set(down, { price: 48 });
    assertDrop(await set(down, { price: 4_800_000 }), 5_000_000);
  });
  it('FDK-09 satıldı durumundaki değişiklik düşüş değildir', async () => {
    const id = await listing();
    await set(id, { status: 'sold' });
    assertNone(await set(id, { price: 4_000_000 }), 'satıldı');
    assertNone(await set(id, { status: 'published' }), 'yayına döndü');
  });
  it('FDK-10 istemci bu alanları yazamaz', async () => {
    const fake = { price_previous: 9_000_000, price_previous_currency: 'TRY', price_dropped_at: ago(0), price_basis_at: ago(90) };
    const id = await listing();
    assertNone(await set(id, fake), 'güncelleme');
    const row = ok(await owner.from('properties').insert({
      organization_id: org, reference_no: '', slug: '', title: `İstemci ilanı ${RUN}`, listing_type: 'sale', status: 'draft', price: 1_000_000, ...base, ...fake,
    }).select(`${FIELDS}, price_basis_at`).single());
    assertNone(row, 'ekleme');
    assert.equal(row.price_basis_at, null);
  });
  it('FDK-11 30 günden eski fiyat karşılaştırılmaz; geçmişi eksik ilanda yürürlükteki fiyat kullanılır', async () => {
    const id = await listing({ days: 90, price: 4_000_000 });
    await set(id, { price: 5_000_000 });
    await age(id, 45);
    assertDrop(await set(id, { price: 4_600_000 }), 5_000_000);
    const old = await listing({ days: 90 });
    ok(await service.from('property_price_history').delete().eq('property_id', old));
    assertDrop(await set(old, { price: 4_600_000 }), 5_000_000);
  });
  it('FDK-12 ziyaretçi yayındaki ilanda para birimi alanını okur', async () => {
    const id = await listing({ price: 100_000, currency: 'EUR' });
    await set(id, { price: 90_000 });
    const anon = createClient(url, anonKey, opts);
    const row = ok(await anon.from('properties').select(FIELDS).eq('id', id).single());
    assertDrop(row, 100_000, 'EUR');
    assert.deepEqual(row, await read(id));
  });
});
