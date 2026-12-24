// CT · Ofis içeriğinin İngilizcesi (supabase/pending/20270617000001_content_translations.sql). Gerçek (yerel) Supabase; kendi geçici ofislerini kurar ve siler.
//
//   CT-01  Yetkili kullanıcı kendi ofisinin ilan ve içerik çevirisini kaydeder; ofis istemciden değil içerikten bulunur
//   CT-02  Kiracı yalıtımı: başka ofisin içeriğine çeviri yazılamaz, değiştirilemez, silinemez, yayında değilse okunamaz
//   CT-03  Yetki: içerik yetkisi olmayan danışman yazı çevirisi yazamaz; izleyici hiçbir şey yazamaz
//   CT-04  Ziyaretçi yalnız yayındaki içeriğin çevirisini okur; yazan kişi ve özet sütununu okuyamaz, yazamaz
//   CT-05  Yasal sayfanın çevirisi kaydedilmez (sistem yolu dahil); eksik çeviri ve bilinmeyen dil reddedilir
//   CT-06  İçerik silinince çevirisi de silinir; çeviri kaydı ilanın düzenleme sürümünü (updated_at) değiştirmez
//
// CT uygulanmamış veritabanında atlanır; CI'da atlanmaz, hata verir.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('ct');
const { service, errText } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const T = 'content_translations';
const METIN = 'English text long enough to be accepted.';
const anon = fx.missing ? null : createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
let A;
let B;
let tip;
let sehir;

async function icerik(org) {
  const tek = async (q) => { const r = await q.select('id').single(); assert.ifError(r.error); return r.data.id; };
  return {
    ilan: await tek(service.from('properties').insert({ organization_id: org, title: 'Türkçe deneme ilanı', property_type_id: tip.id, category: tip.category, listing_type: 'sale', price: 1 })),
    yazi: await tek(service.from('posts').insert({ organization_id: org, title: 'Türkçe yazı', slug: '', body: 'x'.repeat(220), status: 'published' })),
    taslak: await tek(service.from('posts').insert({ organization_id: org, title: 'Taslak yazı', slug: '', body: 'x'.repeat(220), status: 'draft' })),
    sayfa: await tek(service.from('pages').insert({ organization_id: org, key: 'about', title: 'Hakkımızda', body: 'Türkçe metin, deneme.' })),
    yasal: await tek(service.from('pages').insert({ organization_id: org, key: 'kvkk', title: 'KVKK', body: 'Türkçe metin, deneme.' })),
    bolge: await tek(service.from('region_pages').insert({ organization_id: org, name: 'Deneme', slug: 'deneme', city_id: sehir, status: 'published' })),
  };
}
const yaz = (c, org, sutun, id, fields = { title: 'English title', description: METIN, body: METIN }) =>
  c.from(T).upsert({ organization_id: org, [sutun]: id, locale: 'en', fields }, { onConflict: `${sutun},locale` }).select('id, organization_id');
const satir = async (sutun, id) => (await service.from(T).select('*').eq(sutun, id).maybeSingle()).data;

before(async () => {
  if (skip) return;
  const var_ = await service.from(T).select('id').limit(1);
  if (var_.error) {
    if (process.env.CI) throw new Error('CI: CT bekleyen migration (content_translations) uygulanmamış');
    skip = 'CT bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  tip = (await service.from('property_types').select('id, category').limit(1).single()).data;
  sehir = (await service.from('cities').select('id').limit(1).single()).data.id;
  A = await fx.makeOrg('a', { owner: 'owner', agent: 'agent', viewer: 'viewer' });
  B = await fx.makeOrg('b', { owner: 'owner' });
  A.i = await icerik(A.id);
  B.i = await icerik(B.id);
});
after(async () => {
  if (!fx.missing) await fx.cleanup();
});

describe('CT ofis içeriğinin İngilizcesi', { concurrency: false }, () => {
  test('CT-01 yetkili kaydeder; ofis kimliği içerikten bulunur', async (t) => {
    if (skip) return t.skip(skip);
    const c = A.u.owner.client;
    for (const [s, id] of [['property_id', A.i.ilan], ['post_id', A.i.yazi], ['page_id', A.i.sayfa], ['region_page_id', A.i.bolge]]) {
      // İstemci başka ofisin kimliğini gönderse de satır içeriğin kendi ofisine yazılır
      const r = await yaz(c, B.id, s, id);
      assert.ifError(r.error);
      assert.equal(r.data[0].organization_id, A.id, s);
    }
    const r = await yaz(c, A.id, 'property_id', A.i.ilan, { title: 'Second title', description: METIN });
    assert.ifError(r.error);
    const k = await satir('property_id', A.i.ilan);
    assert.deepEqual([k.fields.title, k.updated_by], ['Second title', A.u.owner.id]);
  });

  test('CT-02 kiracı yalıtımı', async (t) => {
    if (skip) return t.skip(skip);
    const c = A.u.owner.client;
    for (const [s, id] of [['property_id', B.i.ilan], ['post_id', B.i.yazi], ['page_id', B.i.sayfa], ['region_page_id', B.i.bolge]]) {
      assert.match(errText(await yaz(c, A.id, s, id)), /42501/, s);
      assert.equal(await satir(s, id), null, s);
    }
    assert.ifError((await yaz(B.u.owner.client, B.id, 'property_id', B.i.ilan)).error);
    assert.deepEqual((await c.from(T).select('id').eq('property_id', B.i.ilan)).data, [], 'yayında olmayan ilanın çevirisi okunamaz');
    await c.from(T).update({ fields: { title: 'Hacked', description: METIN } }).eq('property_id', B.i.ilan);
    await c.from(T).delete().eq('property_id', B.i.ilan);
    assert.equal((await satir('property_id', B.i.ilan)).fields.title, 'English title');
    // Kendi satırını başka ofisin içeriğine taşıyamaz
    assert.match(errText(await c.from(T).update({ property_id: null, post_id: B.i.yazi }).eq('property_id', A.i.ilan).select('id')), /42501/);
    assert.ok(await satir('property_id', A.i.ilan));
  });

  test('CT-03 yetkisi olmayan rol yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    const { data: izin } = await service.from('role_permissions').select('role, permission').in('role', ['agent', 'viewer']).in('permission', ['content.manage', 'properties.update']);
    const var_ = (r, p) => izin.some((x) => x.role === r && x.permission === p);
    for (const [ad, rol] of [['agent', 'agent'], ['viewer', 'viewer']])
      for (const [s, id, p] of [['post_id', A.i.taslak, 'content.manage'], ['property_id', A.i.ilan, 'properties.update']]) {
        const r = await yaz(A.u[ad].client, A.id, s, id);
        if (var_(rol, p)) assert.ifError(r.error);
        else assert.match(errText(r), /42501/, `${rol} ${p}`);
      }
    assert.ok(!var_('viewer', 'content.manage') && !var_('viewer', 'properties.update'), 'izleyici gerçekten reddedildi');
  });

  test('CT-04 ziyaretçi yalnız yayındakini okur, yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    assert.ifError((await yaz(A.u.owner.client, A.id, 'post_id', A.i.taslak)).error);
    const oku = async (s, id) => (await anon.from(T).select('fields').eq(s, id)).data?.length;
    assert.deepEqual([await oku('post_id', A.i.yazi), await oku('post_id', A.i.taslak), await oku('property_id', A.i.ilan), await oku('region_page_id', A.i.bolge)], [1, 0, 0, 1]);
    for (const s of ['updated_by', 'source_hash', '*']) assert.match(errText(await anon.from(T).select(s).limit(1)), /42501/, s);
    for (const r of [await anon.from(T).insert({ organization_id: A.id, post_id: A.i.yazi, fields: { title: 'x', body: METIN } }), await anon.from(T).delete().eq('post_id', A.i.yazi), await anon.from(T).update({ fields: {} }).eq('post_id', A.i.yazi)]) assert.match(errText(r), /42501/);
  });

  test('CT-05 yasal sayfa, eksik çeviri, bilinmeyen dil ve iki içerikli satır reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    for (const c of [A.u.owner.client, service]) assert.match(errText(await yaz(c, A.id, 'page_id', A.i.yasal)), /legal_page_not_translatable/);
    const c = A.u.owner.client;
    assert.match(errText(await yaz(c, A.id, 'property_id', A.i.ilan, { title: 'Only title' })), /content_translations_complete/);
    assert.match(errText(await yaz(c, A.id, 'region_page_id', A.i.bolge, {})), /content_translations_complete/);
    assert.match(errText(await yaz(c, A.id, 'post_id', A.i.yazi, ['x'])), /23514/);
    const ek = { organization_id: A.id, fields: { title: 'English title', description: METIN } };
    assert.match(errText(await c.from(T).insert({ ...ek, property_id: A.i.ilan, locale: 'de' })), /content_translations_locale/);
    assert.match(errText(await c.from(T).insert({ ...ek, property_id: A.i.ilan, post_id: A.i.yazi })), /content_translations_one_parent/);
    assert.match(errText(await c.from(T).insert(ek)), /42501/);
  });

  test('CT-06 içerikle birlikte silinir; ilanın düzenleme sürümü değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const surum = async () => (await service.from('properties').select('updated_at').eq('id', A.i.ilan).single()).data.updated_at;
    const once = await surum();
    assert.ifError((await yaz(A.u.owner.client, A.id, 'property_id', A.i.ilan)).error);
    assert.equal(await surum(), once);
    assert.ifError((await service.from('posts').delete().eq('id', A.i.yazi)).error);
    assert.equal(await satir('post_id', A.i.yazi), null);
  });
});
