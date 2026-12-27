/**
 * IA · isteğe bağlı ilan bilgileri ve satılan / kiralanan ilanın siteden kalkması (supabase/pending/20270620000001_listing_fields.sql).
 * Gerçek (yerel) Supabase'e karşı; kendi geçici ofislerini kurar ve siler. Saatle ilgili sınır (23.59 / 00.00): tests/unit/listing-closed.test.mjs.
 *
 *   IA-01  anonim ve başka ofis okuması: satış gününden sonraki 3. gün görünür, 4. gün ilan, fotoğraf ve özellik satırı yoktur; ofis görür
 *   IA-02  günü yazılmamış eski satış: durumun değiştiği Türkiye günü geçerlidir; o da yoksa görünmez
 *   IA-03  "Satıldı" bugünü yazar (istemci başka gün gönderemez); yeniden yayın ve arşiv siler; yeniden yayınlanan ilan sitededir
 *   IA-04  düzeltme: yetkili yapar, site hemen uyar, her düzeltme eski ve yeni günüyle işlem kaydına düşer; gün silinemez
 *   IA-05  gelecek gün, ilanın oluşturulduğu günden öncesi, yayın yetkisi olmayan, başka ofis ve ziyaretçi reddedilir
 *   IA-06  yeni bilgiler boş başlar, geçersiz değer reddedilir, başka ofis yazamaz; tetikleyici fonksiyonları çağrılamaz
 *   IA-07  sunum bağlantısı ve paylaşılan koleksiyon aynı günü uygular: 4. gün kimlik, not, beğeni ve sayım yok; görüntüleme yazılmaz; panel görür
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { anon, denied, errText, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const w = makeWorld('ia');
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;
let A, B, T;
let seq = 0;

/** Türkiye günü, bugünden `n` gün önce */
const dayAgo = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() - n * 86_400_000));

/** Yayında, fotoğraflı ve özellikli ilan; 30 gün önce oluşturulmuş */
async function listing(org, extra = {}) {
  const p = ok(await service.from('properties').insert({
    organization_id: org, title: `Satış günü sınaması ${++seq}`, description: 'Yalnız yerelde duran sentetik ilan açıklaması; gerçek bir taşınmazı anlatmaz.', listing_type: 'sale', property_type_id: T.type, category: 'konut',
    city_id: T.city, district_id: T.district, price: 1_000_000, slug: '', reference_no: '', status: 'draft', created_at: new Date(Date.now() - 30 * 86_400_000).toISOString(), ...extra,
  }).select('id').single()).id;
  ok(await service.from('media_assets').insert({ organization_id: org, property_id: p, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320], width: 320, height: 200, sort_order: 0, is_cover: true }));
  ok(await service.from('property_features').insert({ organization_id: org, property_id: p, feature_id: T.feature }));
  ok(await service.from('properties').update({ status: 'published' }).eq('id', p));
  return p;
}
const sold = async (org, closedOn, extra) => {
  const p = await listing(org, extra);
  ok(await service.from('properties').update({ status: extra?.listing_type === 'rent' ? 'rented' : 'sold', ...(closedOn ? { closed_on: closedOn } : {}) }).eq('id', p));
  return p;
};
const seen = async (client, p) => {
  const [a, b, c] = await Promise.all([
    client.from('properties').select('id, title, price').eq('id', p), client.from('media_assets').select('id').eq('property_id', p), client.from('property_features').select('feature_id').eq('property_id', p),
  ]);
  return [ok(a).length, ok(b).length, ok(c).length];
};
const row = async (p) => ok(await service.from('properties').select('status, closed_on').eq('id', p).single());
const audits = async (p, action) => ok(await service.from('audit_logs').select('action, metadata').eq('target_id', p).eq('action', action).order('id'));

before(async () => {
  if (skip) return;
  const probe = await service.from('properties').select('closed_on').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: listing_fields geçişi uygulanmamış');
    skip = 'listing_fields (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  A = await w.org('a', { owner: 'owner', agent: 'agent', editor: 'editor' });
  B = await w.org('b', { owner: 'owner' });
  const d = ok(await anon.from('districts').select('id, city_id').limit(1).single());
  T = { type: ok(await anon.from('property_types').select('id').eq('slug', 'daire').single()).id, feature: ok(await anon.from('features').select('id').limit(1).single()).id, city: d.city_id, district: d.id };
});
after(() => (T ? w.stop() : undefined));

describe('IA satılan ilanın siteden kalkması', () => {
  test('IA-01 3. günün sonuna kadar görünür; sonra ziyaretçiye ve başka ofise hiçbir satırı yok', async (t) => {
    if (skip) return t.skip(skip);
    for (const [extra, name] of [[{}, 'satıldı'], [{ listing_type: 'rent' }, 'kiralandı']]) {
      const [p0, p3, p4] = [await sold(A.id, dayAgo(0), extra), await sold(A.id, dayAgo(3), extra), await sold(A.id, dayAgo(4), extra)];
      for (const p of [p0, p3]) assert.deepEqual(await seen(anon, p), [1, 1, 1], name);
      for (const c of [anon, B.u.owner.client]) assert.deepEqual(await seen(c, p4), [0, 0, 0], name);
      for (const c of [A.u.owner.client, A.u.agent.client]) assert.deepEqual(await seen(c, p4), [1, 1, 1], `${name}: ofis görür`);
      // Kimlikle benzer ilan istenince de iz yok
      assert.deepEqual(ok(await anon.rpc('similar_properties', { p_property_id: p4, p_limit: 4 })), []);
    }
  });

  test('IA-02 günü yazılmamış eski satışta durumun değiştiği gün; bilinmiyorsa görünmez', async (t) => {
    if (skip) return t.skip(skip);
    const p = await sold(A.id);
    const old = (at) => psql(`begin; set local session_replication_role = replica; update public.properties set closed_on = null, status_changed_at = ${at} where id = '${p}'; commit;`);
    old('now()');
    assert.deepEqual(await seen(anon, p), [1, 1, 1]);
    // Türkiye günü: 3 gün önce 00.10 görünür, 4 gün önce 23.50 görünmez
    old(`(('${dayAgo(3)}'::date + time '00:10') at time zone 'Europe/Istanbul')`);
    assert.deepEqual(await seen(anon, p), [1, 1, 1]);
    old(`(('${dayAgo(4)}'::date + time '23:50') at time zone 'Europe/Istanbul')`);
    assert.deepEqual(await seen(anon, p), [0, 0, 0]);
    old('null');
    assert.deepEqual(await seen(anon, p), [0, 0, 0]);
    // Eski satışta ofis günü yazınca site uyar; kayıtta eski gün de durur
    ok(await A.u.owner.client.from('properties').update({ closed_on: dayAgo(1) }).eq('id', p).select('id'));
    assert.deepEqual(await seen(anon, p), [1, 1, 1]);
  });

  test('IA-03 işaretleme bugünü yazar; yeniden yayın ve arşiv siler', async (t) => {
    if (skip) return t.skip(skip);
    const p = await listing(A.id);
    const db = A.u.owner.client;
    ok(await db.from('properties').update({ status: 'sold', closed_on: dayAgo(9) }).eq('id', p));
    assert.deepEqual(await row(p), { status: 'sold', closed_on: dayAgo(0) }, 'işaretlemede gün seçilemez');
    ok(await db.from('properties').update({ closed_on: dayAgo(9) }).eq('id', p));
    assert.deepEqual(await seen(anon, p), [0, 0, 0]);
    ok(await db.from('properties').update({ status: 'published' }).eq('id', p));
    assert.deepEqual(await row(p), { status: 'published', closed_on: null });
    assert.deepEqual(await seen(anon, p), [1, 1, 1], 'yeniden yayında');
    ok(await db.from('properties').update({ closed_on: dayAgo(1) }).eq('id', p));
    assert.equal((await row(p)).closed_on, null, 'yayındaki ilanda gün tutulmaz');
    ok(await db.from('properties').update({ status: 'sold' }).eq('id', p));
    ok(await db.from('properties').update({ status: 'archived' }).eq('id', p));
    assert.deepEqual(await row(p), { status: 'archived', closed_on: null });
  });

  test('IA-04 düzeltme siteye hemen yansır ve her seferinde kayda düşer', async (t) => {
    if (skip) return t.skip(skip);
    const p = await listing(A.id);
    const db = A.u.owner.client;
    ok(await db.from('properties').update({ status: 'sold' }).eq('id', p));
    ok(await db.from('properties').update({ closed_on: dayAgo(6) }).eq('id', p));
    assert.deepEqual(await seen(anon, p), [0, 0, 0]);
    ok(await db.from('properties').update({ closed_on: dayAgo(2) }).eq('id', p));
    assert.deepEqual(await seen(anon, p), [1, 1, 1]);
    ok(await db.from('properties').update({ closed_on: null }).eq('id', p));
    assert.equal((await row(p)).closed_on, dayAgo(2), 'gün silinemez');
    ok(await db.from('properties').update({ title: 'Başlık değişikliği günü etkilemez' }).eq('id', p));
    assert.deepEqual((await audits(p, 'property.closed_on_changed')).map((a) => a.metadata), [{ from: dayAgo(0), to: dayAgo(6) }, { from: dayAgo(6), to: dayAgo(2) }]);
    assert.equal((await row(p)).status, 'sold', 'ilan panelde durur');
  });

  test('IA-05 geçersiz gün ve yetkisiz düzeltme', async (t) => {
    if (skip) return t.skip(skip);
    const p = await sold(A.id, dayAgo(1));
    const set = (c, day) => c.from('properties').update({ closed_on: day }).eq('id', p).select('id');
    for (const c of [A.u.owner.client, service]) {
      assert.match(errText(await set(c, dayAgo(-1))), /closed_on_future.*gelecekte olamaz/);
      assert.match(errText(await set(c, dayAgo(31))), /closed_on_too_early.*önce olamaz/);
    }
    ok(await set(A.u.owner.client, dayAgo(30)));
    ok(await set(A.u.owner.client, dayAgo(1)));
    assert.match(errText(await set(A.u.editor.client, dayAgo(2))), /publish_forbidden.*42501/);
    for (const c of [B.u.owner.client, anon]) assert.ok(denied(await set(c, dayAgo(2))));
    assert.equal((await row(p)).closed_on, dayAgo(1));
  });

  test('IA-06 yeni bilgiler: boş başlar, sınırlar, başka ofis, kapalı fonksiyonlar', async (t) => {
    if (skip) return t.skip(skip);
    const p = await listing(A.id);
    const cols = 'energy_class, occupancy_permit, has_encumbrance, toilet_count, share_status, share_numerator, share_denominator, crop_info, transit_distance_m';
    assert.deepEqual(Object.values(ok(await anon.from('properties').select(cols).eq('id', p).single())), Array(9).fill(null));
    const full = { energy_class: 'C', occupancy_permit: 'basvuruldu', has_encumbrance: true, toilet_count: 2, share_status: 'hisseli', share_numerator: 120, share_denominator: 999_999_999_999, crop_info: 'Buğday', transit_distance_m: 450 };
    ok(await A.u.agent.client.from('properties').update(full).eq('id', p));
    assert.deepEqual(ok(await anon.from('properties').select(cols).eq('id', p).single()), full);
    for (const bad of [{ energy_class: 'Z' }, { occupancy_permit: 'olur' }, { toilet_count: -1 }, { share_status: 'yarım' }, { share_numerator: 0 }, { share_denominator: 1e12 }, { crop_info: 'x'.repeat(81) }, { transit_distance_m: 100_001 }]) {
      assert.match(errText(await A.u.owner.client.from('properties').update(bad).eq('id', p).select('id')), /23514/, JSON.stringify(bad));
    }
    for (const c of [B.u.owner.client, anon]) assert.ok(denied(await c.from('properties').update({ energy_class: 'A' }).eq('id', p).select('id')));
    for (const fn of ['properties_closed_on', 'properties_closed_on_audit']) for (const c of [anon, A.u.owner.client]) assert.ok((await c.rpc(fn)).error, fn);
  });

  test('IA-07 sunum ve paylaşılan koleksiyon', async (t) => {
    if (skip) return t.skip(skip);
    const sha = (s) => createHash('sha256').update(s).digest('hex');
    const v = `\\x${sha('ia-ziyaretci')}`;
    const kur = async (ilanlar) => {
      const token = randomBytes(32).toString('base64url');
      const c = ok(await service.from('collections').insert({ organization_id: A.id, title: 'Satış günü sunumu', token }).select('id').single()).id;
      for (const [i, p] of ilanlar.entries()) ok(await service.from('collection_items').insert({ organization_id: A.id, collection_id: c, property_id: p, note: `Not ${i}`, sort_order: i }).select('property_id'));
      return { c, token };
    };
    const [acik, gun3, gun4] = [await listing(A.id), await sold(A.id, dayAgo(3)), await listing(A.id)];
    const { c, token } = await kur([acik, gun3, gun4]);
    const get = async (tk = token) => ok(await service.rpc('present_get', { p_token: tk, p_visitor: v }));
    const eski = async (cl, tk = token) => ok(await cl.rpc('get_public_collection', { p_token: tk }));
    // Beğeni ilan yayındayken bırakılır; ilan sonra satılır ve günü dolar
    ok(await service.rpc('present_feedback', { p_token: token, p_visitor: v, p_property: gun4, p_reaction: 'like' }));
    assert.equal((await get()).items[2].reaction, 'like');
    ok(await service.from('properties').update({ status: 'sold' }).eq('id', gun4));
    assert.deepEqual((await get()).items.map((i) => [i.property_id, i.state]), [[acik, 'active'], [gun3, 'sold'], [gun4, 'sold']]);
    ok(await service.from('properties').update({ closed_on: dayAgo(4) }).eq('id', gun4));
    const r = await get();
    assert.deepEqual(r.items, [{ property_id: acik, note: 'Not 0', state: 'active', reaction: null }, { property_id: gun3, note: 'Not 1', state: 'sold', reaction: null }, { property_id: null, note: null, state: 'unavailable', reaction: null }]);
    assert.equal(r.removed, 0);
    for (const cl of [anon, B.u.owner.client, service]) assert.deepEqual((await eski(cl)).items, [{ property_id: acik, note: 'Not 0' }, { property_id: gun3, note: 'Not 1' }]);
    // Görüntüleme, beğeni ve randevu hedefi olamaz
    const olay = async () => ok(await service.from('collection_events').select('id').eq('collection_id', c).eq('property_id', gun4)).length;
    const once = await olay();
    const kapali = { status: 'property_unavailable' };
    assert.deepEqual(ok(await service.rpc('present_view', { p_token: token, p_visitor: v, p_property: gun4 })), kapali);
    assert.deepEqual(ok(await service.rpc('present_feedback', { p_token: token, p_visitor: v, p_property: gun4, p_reaction: 'clear' })), kapali);
    assert.deepEqual(ok(await service.rpc('present_request_appointment', { p_token: token, p_visitor: v, p_request: randomUUID(), p_property: gun4, p_full_name: 'Sınama', p_phone: '0555 000 00 09', p_email: '', p_message: '', p_appointment_at: null, p_kvkk_consent: true, p_contact: `\\x${sha('ia-kisi')}`, p_ip_hash: sha('ia-ip').slice(0, 48), p_user_agent: 'sınama' })), kapali);
    assert.equal(await olay(), once);
    assert.deepEqual(ok(await service.rpc('present_view', { p_token: token, p_visitor: v, p_property: gun3 })), { status: 'ok' });
    // Ofis kendi sunumunu tam görür
    assert.deepEqual(ok(await A.u.owner.client.from('collection_items').select('property_id, note').eq('collection_id', c).order('sort_order')), [{ property_id: acik, note: 'Not 0' }, { property_id: gun3, note: 'Not 1' }, { property_id: gun4, note: 'Not 2' }]);
    // Hepsi kalkmış sunum açılır, ilan vermez; ilan yeniden yayınlanınca geri gelir
    const bos = await kur([gun4]);
    assert.deepEqual([(await get(bos.token)).status, (await get(bos.token)).items.map((i) => i.property_id), (await eski(anon, bos.token)).items], ['ok', [null], []]);
    ok(await service.from('properties').update({ status: 'published' }).eq('id', gun4));
    assert.deepEqual((await get(bos.token)).items.map((i) => [i.property_id, i.note, i.state]), [[gun4, 'Not 0', 'active']]);
  });
});
