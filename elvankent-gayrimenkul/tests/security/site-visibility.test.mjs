/**
 * Site durumu ve herkese açık okuma kapsamı (supabase/pending/20270616000003_site_visibility.sql). Runbook: supabase/ops/site_visibility/README.md
 *
 *   SD-01  ziyaretçi: yayındaki ofisin içeriği okunur, yayında olmayanınki okunmaz (ilan, fotoğraf, özellik, yazı, sayfa, bölge, yönlendirme)
 *   SD-02  ziyaretçinin çağırabildiği fonksiyonlar aynı kapsamdadır (bölge sayıları, fiyat aralığı, benzer ilan, sunum)
 *   SD-03  bilgi sayfası yalnız görünüm ayarlarını alır; yayındaki sitenin yapılandırması tam döner
 *   SD-04  ofisin kendi üyeleri her durumda aynı satırları görür
 *   SD-05  başka ofisin üyesi ziyaretçiyle aynı kapsamdadır
 *   SD-06  süper yönetici ve sunucu her ofisi okur
 *   SD-07  durum değişince kapsam hemen değişir; ayar satırı olmayan ofis yayında sayılır
 *   SD-08  ofis kimliği taşıyan ve ziyaretçinin okuyabildiği HER tablo taranır (yeni tablo eklenirse de)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('sd');
/** yayin: yayında · yakinda: henüz yayında değil · bakim: bakımda */
const DURUM = { yayin: 'active', yakinda: 'draft', bakim: 'maintenance' };
const KAPALI = ['yakinda', 'bakim'];
const O = {};
const TABLOLAR = ['properties', 'posts', 'pages', 'region_pages', 'redirects', 'property_features'];
const CONFIG = { theme: 'rezidans', style: { hero: 'cinematic' }, seo: { title: 'Arama başlığı' }, home: { sections: [] }, footer: { about: 'Tanıtım' } };

async function kur(k) {
  const o = await W.org(k, k === 'yayin' ? { sahip: 'owner', danisman: 'agent' } : { sahip: 'owner', danisman: 'agent', editor: 'editor', izleyen: 'viewer' });
  ok(await service.from('site_configs').upsert({ organization_id: o.id, draft: CONFIG, published: CONFIG, published_version: 1, site_status: DURUM[k] }, { onConflict: 'organization_id' }));
  const tip = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  const ilce = ok(await service.from('districts').select('id, city_id').order('id').limit(1).single());
  const ozellik = ok(await service.from('features').select('id').order('id').limit(1).single());
  const simdi = new Date().toISOString();
  o.ilan = [];
  // Fiyat aralığı en az üç ilanla hesaplanır
  for (let i = 0; i < 3; i++) {
    const { id } = ok(await service.from('properties').insert({ organization_id: o.id, title: `Sınama ilanı ${i}`, description: 'Sınama için yazılmış uydurma ilan açıklaması. '.repeat(6), listing_type: 'sale', property_type_id: tip.id, category: 'konut', city_id: ilce.city_id, district_id: ilce.id, slug: '', reference_no: '', status: 'draft', price: 1_000_000 + i, currency: 'TRY' }).select('id').single());
    ok(await service.from('media_assets').insert({ organization_id: o.id, property_id: id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
    ok(await service.from('property_features').insert({ organization_id: o.id, property_id: id, feature_id: ozellik.id }).select('feature_id'));
    ok(await service.from('properties').update({ status: 'published', published_at: simdi }).eq('id', id).select('id'));
    o.ilan.push(id);
  }
  o.city = ilce.city_id;
  ok(await service.from('region_pages').insert({ organization_id: o.id, slug: 'bolge', name: 'Bölge', city_id: ilce.city_id, district_id: ilce.id, body: 'Uydurma metin. '.repeat(40), status: 'published' }).select('id'));
  ok(await service.from('posts').insert({ organization_id: o.id, slug: 'yazi', title: 'Yazı', excerpt: 'Özet', body: 'Uydurma metin. '.repeat(40), status: 'published', published_at: simdi }).select('id'));
  ok(await service.from('pages').upsert({ organization_id: o.id, key: 'about', title: 'Hakkımızda', body: 'Uydurma metin. '.repeat(40) }, { onConflict: 'organization_id,key' }).select('id'));
  ok(await service.from('redirects').insert({ organization_id: o.id, from_path: '/eski', to_path: '/yeni', status_code: 301 }).select('id'));
  o.sunum = randomBytes(32).toString('base64url');
  const c = ok(await service.from('collections').insert({ organization_id: o.id, title: 'Sunum', token: o.sunum }).select('id').single());
  ok(await service.from('collection_items').insert({ organization_id: o.id, collection_id: c.id, property_id: o.ilan[0] }).select('property_id'));
  O[k] = o;
}
/** İstemcinin gördüğü satır sayıları: { tablo: sayı } */
async function gorunen(client, o) {
  const out = {};
  for (const t of TABLOLAR) out[t] = ok(await client.from(t).select('organization_id').eq('organization_id', o.id)).length;
  out.media_assets = ok(await client.from('media_assets').select('id').in('property_id', o.ilan)).length;
  return out;
}
const HEPSI = { properties: 3, posts: 1, pages: 1, region_pages: 1, redirects: 1, property_features: 3, media_assets: 3 };
const HIC = Object.fromEntries(Object.keys(HEPSI).map((k) => [k, 0]));
const durum = async (o, s) => ok(await service.from('site_configs').update({ site_status: s }).eq('organization_id', o.id).select('site_status'));

before(async () => {
  if (missing) return;
  await W.start();
  for (const k of Object.keys(DURUM)) await kur(k);
});
after(async () => {
  if (!missing) await W.stop();
});
const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('Site durumu ve herkese açık okuma kapsamı (20270616000003)', { concurrency: false }, () => {
  it('SD-01 ziyaretçinin okuduğu tablolar', async () => {
    assert.deepEqual(await gorunen(anon, O.yayin), HEPSI);
    for (const k of KAPALI) assert.deepEqual(await gorunen(anon, O[k]), HIC, k);
    assert.deepEqual(ok(await anon.from('properties').select('id').in('id', O.yakinda.ilan)), [], 'kimlikle');
  });

  it('SD-02 ziyaretçinin çağırdığı fonksiyonlar', async () => {
    const oku = async (o) => ({
      bolge: ok(await anon.rpc('region_listing_counts', { p_org: o.id })).length,
      fiyat: ok(await anon.rpc('region_price_stats', { p_org: o.id, p_city: o.city })).length,
      benzer: ok(await anon.rpc('similar_properties', { p_property_id: o.ilan[0], p_limit: 4 })).length,
      sunum: ok(await anon.rpc('get_public_collection', { p_token: o.sunum })).status,
    });
    assert.deepEqual(await oku(O.yayin), { bolge: 1, fiyat: 1, benzer: 2, sunum: 'ok' });
    for (const k of KAPALI) assert.deepEqual(await oku(O[k]), { bolge: 0, fiyat: 0, benzer: 0, sunum: 'not_found' }, k);
  });

  it('SD-03 site yapılandırması', async () => {
    const oku = async (c, o) => ok(await c.rpc('public_site_config', { p_org: o.id }))[0];
    assert.deepEqual((await oku(anon, O.yayin)).published, CONFIG);
    for (const k of KAPALI) {
      const r = await oku(anon, O[k]);
      assert.deepEqual([r.published, r.site_status, r.published_version], [{ theme: CONFIG.theme, style: CONFIG.style }, DURUM[k], 1], k);
      assert.deepEqual((await oku(O[k].u.sahip.client, O[k])).published, CONFIG, `${k}: kendi üyesi`);
    }
  });

  it('SD-04 ofisin kendi üyeleri', async () => {
    for (const k of Object.keys(DURUM)) for (const [ad, u] of Object.entries(O[k].u)) assert.deepEqual(await gorunen(u.client, O[k]), HEPSI, `${k} · ${ad}`);
  });

  it('SD-05 başka ofisin üyesi', async () => {
    const u = O.yakinda.u.sahip.client;
    assert.deepEqual(await gorunen(u, O.yayin), HEPSI, 'yayındaki site herkese açık');
    assert.deepEqual(await gorunen(u, O.bakim), HIC);
    assert.deepEqual(await gorunen(O.yayin.u.danisman.client, O.yakinda), HIC);
  });

  it('SD-06 süper yönetici ve sunucu', async () => {
    const sa = await W.user('super');
    ok(await service.from('profiles').update({ is_super_admin: true }).eq('id', sa.id));
    await elevateToAal2(sa.client, 'sd');
    for (const k of Object.keys(DURUM)) {
      assert.deepEqual(await gorunen(sa.client, O[k]), HEPSI, `süper yönetici · ${k}`);
      assert.deepEqual(await gorunen(service, O[k]), HEPSI, `sunucu · ${k}`);
      assert.equal(ok(await service.rpc('get_public_collection', { p_token: O[k].sunum })).status, 'ok', `sunucu · sunum · ${k}`);
    }
  });

  it('SD-07 durum değişikliği ve ayar satırı olmayan ofis', async () => {
    for (const s of ['maintenance', 'draft', 'active']) {
      await durum(O.yayin, s);
      assert.deepEqual(await gorunen(anon, O.yayin), s === 'active' ? HEPSI : HIC, s);
    }
    ok(await service.from('site_configs').delete().eq('organization_id', O.yayin.id).select('organization_id'));
    assert.deepEqual(await gorunen(anon, O.yayin), HEPSI, 'ayar satırı yok');
    ok(await service.from('site_configs').upsert({ organization_id: O.yayin.id, draft: CONFIG, published: CONFIG, published_version: 1, site_status: 'active' }, { onConflict: 'organization_id' }).select('organization_id'));
  });

  it('SD-08 ziyaretçinin okuyabildiği her tablo', async () => {
    const tablolar = psql(`select c.relname, has_column_privilege('anon', c.oid, 'organization_id', 'select') from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') and has_any_column_privilege('anon', c.oid, 'select') order by 1`).split('\n').map((l) => l.split('|'));
    // Ofis kimliği ziyaretçiye kapalı olan tek tablo fotoğraflardır; SD-01 onu ilan kimliğiyle sınar
    assert.deepEqual(tablolar.filter(([, okur]) => okur !== 't').map(([t]) => t), ['media_assets']);
    const adlar = tablolar.filter(([, okur]) => okur === 't').map(([t]) => t);
    for (const t of TABLOLAR) assert.ok(adlar.includes(t), t);
    const say = (o) => Object.fromEntries(psql(`begin; set local role anon; ${adlar.map((t) => `select '${t}', count(*) from public.${t} x where x.organization_id = '${o.id}'`).join(' union all ')}; rollback;`).split('\n').map((l) => l.split('|')).map(([t, n]) => [t, Number(n)]));
    const acik = say(O.yayin);
    for (const t of TABLOLAR) assert.ok(acik[t] > 0, `yayındaki ofiste ${t} görünür (denetim gerçekten görüyor)`);
    for (const k of KAPALI) assert.deepEqual(Object.entries(say(O[k])).filter(([, n]) => n > 0), [], k);
  });
});
