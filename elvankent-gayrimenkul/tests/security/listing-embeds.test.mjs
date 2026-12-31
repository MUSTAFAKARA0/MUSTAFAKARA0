/**
 * İlanın videosu ve sanal turu (supabase/pending/20270624000001_listing_embeds.sql). Yalnız YEREL Supabase; kendi geçici ofislerini kurar ve siler.
 *
 *   IV-01  boş başlar; ofis yazar ve siler; panel dışından da ham adres, başka site ve kod yazılamaz
 *   IV-02  başka ofis ve ziyaretçi değiştiremez; taslaktaki bağlantıyı göremez, yayındakini okur
 *   IV-03  danışman ve düzenleyici ilanı düzenleme yetkisiyle yazar; salt okur kullanıcı yazamaz
 *   IV-04  işlem kaydında alan adı durur, bağlantı durmaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, denied, errText, makeWorld, missing, ok, service } from '../support/security-org.mjs';

const w = makeWorld('iv');
const COLS = 'video_ref, tour_ref';
const VIDEO = 'youtube:aB3_-xYz012';
const TOUR = 'matterport:SxQL3iGyoDo';
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;
let A, B, T;

const listing = async (org, extra = {}) =>
  ok(await service.from('properties').insert({
    organization_id: org, title: 'Video sınaması ilanı', description: 'Yalnız yerelde duran sentetik ilan açıklaması; gerçek bir taşınmazı anlatmaz.', listing_type: 'sale', property_type_id: T.type, category: 'konut',
    city_id: T.city, district_id: T.district, price: 1_000_000, slug: '', reference_no: '', status: 'draft', ...extra,
  }).select('id').single()).id;
const row = async (id) => ok(await service.from('properties').select(COLS).eq('id', id).single());

before(async () => {
  if (skip) return;
  if ((await service.from('properties').select('tour_ref').limit(1)).error) {
    if (process.env.CI) throw new Error('CI: listing_embeds geçişi uygulanmamış');
    skip = 'listing_embeds (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  A = await w.org('a', { owner: 'owner', agent: 'agent', editor: 'editor', viewer: 'viewer' });
  B = await w.org('b', { owner: 'owner' });
  const d = ok(await anon.from('districts').select('id, city_id').limit(1).single());
  T = { type: ok(await anon.from('property_types').select('id').eq('slug', 'daire').single()).id, city: d.city_id, district: d.id };
});
after(() => (T ? w.stop() : undefined));

describe('IV ilan videosu ve sanal turu', () => {
  test('IV-01 boş başlar, yalnız izinli kimlik yazılır, silinir', async (t) => {
    if (skip) return t.skip(skip);
    const db = A.u.owner.client;
    const id = await listing(A.id);
    assert.deepEqual(await row(id), { video_ref: null, tour_ref: null });
    for (const video_ref of [VIDEO, 'vimeo:76979871', 'vimeo:76979871:8272103f6e']) assert.deepEqual(ok(await db.from('properties').update({ video_ref }).eq('id', id).select('video_ref')), [{ video_ref }]);
    ok(await db.from('properties').update({ tour_ref: TOUR }).eq('id', id));
    for (const [col, values] of Object.entries({
      video_ref: ['', 'https://www.youtube.com/watch?v=aB3_-xYz012', 'youtube:kisa', `${VIDEO}"><script>`, `${VIDEO}\n`, `x${VIDEO}`, 'dailymotion:aB3_-xYz012', TOUR, 'javascript:alert(1)', 'vimeo:1:GIZLI1'],
      tour_ref: ['https://my.matterport.com/show/?m=SxQL3iGyoDo', 'matterport:SxQL3iGyoD', `${TOUR}&x=1`, VIDEO],
    })) for (const v of values) assert.match(errText(await db.from('properties').update({ [col]: v }).eq('id', id)), /23514/, `${col}: ${v}`);
    assert.deepEqual(await row(id), { video_ref: 'vimeo:76979871:8272103f6e', tour_ref: TOUR });
    ok(await db.from('properties').update({ video_ref: null, tour_ref: null }).eq('id', id));
    assert.deepEqual(await row(id), { video_ref: null, tour_ref: null });
  });

  test('IV-02 başka ofis ve ziyaretçi değiştiremez; taslak görünmez, yayındaki okunur', async (t) => {
    if (skip) return t.skip(skip);
    const id = await listing(A.id, { video_ref: VIDEO, tour_ref: TOUR });
    const read = async (c) => ok(await c.from('properties').select(COLS).eq('id', id));
    for (const c of [anon, B.u.owner.client]) assert.deepEqual(await read(c), [], 'taslak');
    ok(await service.from('media_assets').insert({ organization_id: A.id, property_id: id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320], width: 320, height: 200, sort_order: 0, is_cover: true }));
    ok(await service.from('properties').update({ status: 'published' }).eq('id', id));
    assert.deepEqual(await read(anon), [{ video_ref: VIDEO, tour_ref: TOUR }]);
    for (const c of [anon, B.u.owner.client]) assert.ok(denied(await c.from('properties').update({ video_ref: null, tour_ref: null }).eq('id', id).select('id')));
    assert.deepEqual(await row(id), { video_ref: VIDEO, tour_ref: TOUR });
    ok(await service.from('properties').update({ status: 'archived' }).eq('id', id));
    assert.deepEqual(await read(anon), [], 'yayından kalkınca');
  });

  test('IV-03 yetki ilan düzenleme yetkisidir', async (t) => {
    if (skip) return t.skip(skip);
    for (const role of ['agent', 'editor', 'viewer']) {
      const id = await listing(A.id, { created_by: A.u[role].id });
      const res = await A.u[role].client.from('properties').update({ video_ref: VIDEO }).eq('id', id).select('id');
      // Beklenen, aynı kullanıcının başlığı düzenleyebilmesiyle aynıdır
      const title = await A.u[role].client.from('properties').update({ title: 'Video sınaması ilanı 2' }).eq('id', id).select('id');
      assert.equal(denied(res), denied(title), role);
      assert.equal((await row(id)).video_ref, denied(title) ? null : VIDEO, role);
      if (role === 'agent') assert.equal(denied(res), false, 'danışman yazar');
      if (role === 'viewer') assert.equal(denied(res), true, 'salt okur yazamaz');
    }
  });

  test('IV-04 işlem kaydında yalnız alan adı', async (t) => {
    if (skip) return t.skip(skip);
    const id = await listing(A.id);
    ok(await A.u.owner.client.from('properties').update({ video_ref: VIDEO }).eq('id', id));
    const logs = ok(await service.from('audit_logs').select('metadata').eq('target_id', id));
    assert.ok(logs.some((l) => JSON.stringify(l.metadata).includes('"video_ref"')), 'değişen alan');
    assert.ok(!JSON.stringify(logs).includes('aB3_-xYz012'), 'bağlantı kayda yazılmaz');
  });
});
