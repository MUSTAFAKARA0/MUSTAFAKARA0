/**
 * Panelden Excel / CSV ile ilan alma: GERÇEK uç (src/app/api/admin/ilan-aktar/route.ts) ve gerçek yerel veritabanı oturumu. Oturum
 * bağlamı test ofisinden kurulur; yetkiler veritabanındaki rol tablosundan okunur. Kurallar: tests/unit/ilan-aktar-panel.test.mjs
 */
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { missing, makeWorld, ok, service } from '../support/security-org.mjs';
import { csvYaz, ILAN_BASLIK, ilanSatiri, MUSTERI_BASLIK, musteriSatiri, xlsxYaz } from '../support/xlsx-yaz.mjs';

const W = makeWorld('iap');
const state = (globalThis.__iap = { ctx: null, events: [] });
const HOST = 'ofis.test';
let route, modul, kurallar;
let A, B, K;

/** Uygulamanın oturum bağlamı: yetki ve paket sınırı kullanıcının kendi oturumuyla veritabanından */
async function baglam(ofis, kim, ek = {}) {
  const u = ofis.u[kim];
  const roller = ok(await u.client.from('organization_members').select('role').eq('organization_id', ofis.id).eq('user_id', u.id).single());
  const izin = new Set(ok(await u.client.from('role_permissions').select('permission').eq('role', roller.role)).map((p) => p.permission));
  const plan = ok(await u.client.rpc('org_plan', { p_org: ofis.id }))[0];
  return { supabase: u.client, user: { id: u.id }, org: { id: ofis.id, name: 'Sınama' }, siteOnly: false, plan: { limits: { properties: plan?.max_properties ?? null } }, can: (p) => izin.has(p), ...ek };
}
async function gonder(ctx, govde, alanlar = {}, basliklar = {}) {
  state.ctx = ctx;
  const form = new FormData();
  if (govde) form.set('file', new Blob([govde]), 'ofis-gizli-ad.xlsx');
  for (const [k, v] of Object.entries(alanlar)) form.set(k, v);
  const res = await route.POST(new Request(`http://${HOST}/api/admin/ilan-aktar`, { method: 'POST', body: form, headers: { host: HOST, origin: `http://${HOST}`, ...basliklar } }));
  return { status: res.status, ...(await res.json()) };
}
const onayla = async (ctx, govde, ek = {}) => {
  const { preview } = await gonder(ctx, govde, ek);
  return gonder(ctx, govde, { ...ek, onay: preview.stamp });
};
const ilanlar = async (o) => ok(await service.from('properties').select('*').eq('organization_id', o.id).order('title'));
const say = async (o) => (await ilanlar(o)).length;
const adresler = async (o) => ok(await service.from('property_locations').select('address').eq('organization_id', o.id)).map((x) => x.address).sort();
const kitap = (satirlar, ek = {}) => xlsxYaz({ 'İlanlar': [ILAN_BASLIK, ...satirlar], ...ek });
const satirOf = (r, no) => r.preview.rows.find((x) => x.no === no);

describe('IAP panelden ilan alma', { skip: missing && 'Yerel Supabase yok' }, () => {
  before(async () => {
    const stubs = {
      '@/platform/auth/session': 'export const getOrgContext = async () => globalThis.__iap.ctx;',
      '@/platform/audit': 'export const logSecurityEvent = async (e) => void globalThis.__iap.events.push(e);',
      'next/cache': 'export const revalidateTag = () => {};',
      'next/server': 'export const NextResponse = Response;',
      'next/headers': 'export const cookies = async () => ({ getAll: () => [] });',
      'next/navigation': 'export const redirect = () => {}; export const notFound = redirect;',
    };
    register('../support/app-module-hooks.mjs', import.meta.url);
    register(
      'data:text/javascript,' +
        encodeURIComponent(`const stubs = ${JSON.stringify(stubs)};
export async function resolve(s, c, n) { return s in stubs ? { url: 'data:text/javascript,' + encodeURIComponent(stubs[s]), shortCircuit: true } : n(s, c); }`),
      import.meta.url,
    );
    route = await import('../../src/app/api/admin/ilan-aktar/route.ts');
    modul = await import('../../src/modules/properties/listing-import.ts');
    kurallar = await import('../../scripts/excel-kurallar.mjs');
    await W.start();
    A = await W.org('a', { sahip: 'owner', danisman: 'agent', editor: 'editor', izleyici: 'viewer' });
    B = await W.org('b', { sahip: 'owner' });
    K = await W.org('k', { sahip: 'owner' }, { plan_id: 'baslangic' });
  });
  after(() => W.stop());
  beforeEach(() => {
    state.events = [];
  });

  it('IAP-01 önizleme hiçbir şey yazmaz; onay taslak yazar; aynı dosya kopya üretmez; öteki ofise dokunulmaz', async () => {
    const ctx = await baglam(A, 'sahip');
    const dosya = kitap(
      [ilanSatiri('P-1', { Mahalle: 'Elvankent' }), ilanSatiri('P-2', { Fiyat: { ham: '<f>1+1</f><v>4500000</v>' } }), ilanSatiri('P-3', { Durum: 'Satıldı' }), ilanSatiri('P-1', { Mahalle: 'Elvankent' })],
      { 'Müşteriler': [MUSTERI_BASLIK, musteriSatiri(1)] },
    );
    const on = await gonder(ctx, dosya);
    assert.equal(on.status, 200, on.error);
    assert.deepEqual(on.preview.counts, { yeni: 1, hata: 1, dosyada: 1, ofiste: 0, sinir: 0, atlandi: 1 });
    assert.match(satirOf(on, 3).messages[0].text, /formül/);
    assert.match(on.preview.notes.join(' '), /Okunmayan sayfalar: Müşteriler/);
    assert.doesNotMatch(JSON.stringify(on), /Kurgusal Kişi|0555/);
    assert.equal(await say(A), 0);
    assert.deepEqual(state.events, []);

    // Hatalı satır varken açıkça seçilmeden onay geçmez
    const red = await gonder(ctx, dosya, { onay: on.preview.stamp });
    assert.equal(red.status, 409);
    assert.match(red.error, /1 hatalı satır var/);
    assert.equal(await say(A), 0);

    const yaz = await gonder(ctx, dosya, { onay: on.preview.stamp, 'hatalilari-atla': '1' });
    assert.deepEqual([yaz.status, yaz.added, yaz.warning], [201, 1, undefined], yaz.error);
    const [p, ...fazla] = await ilanlar(A);
    assert.equal(fazla.length, 0);
    // Harita noktası olmayan adres kaydında gösterimi veritabanı mahalleye indirir
    assert.deepEqual([p.status, p.published_at, p.price, p.created_by, p.location_precision], ['draft', null, 4500000, A.u.sahip.id, 'neighborhood']);
    assert.ok(p.neighborhood_id && p.reference_no && p.slug);
    assert.equal(p.id, kurallar.ilanKimligi(A.id, 'P-1'), 'komut satırıyla aynı kimlik: iki yol birbirinin ilanını tanır');
    assert.deepEqual(await adresler(A), ['Kurgu Sk. No:P-1']);
    assert.deepEqual(ok(await service.from('customers').select('id').eq('organization_id', A.id)), []);
    assert.deepEqual(state.events.map((e) => [e.action, e.orgId, e.metadata]), [['property.imported', A.id, { added: 1, format: 'xlsx' }]]);
    assert.doesNotMatch(JSON.stringify(state.events), /gizli-ad|Kurgu/);

    const iki = await gonder(ctx, dosya);
    assert.deepEqual([iki.preview.counts.yeni, iki.preview.counts.ofiste], [0, 1]);
    assert.equal((await gonder(ctx, dosya, { onay: iki.preview.stamp, 'hatalilari-atla': '1' })).status, 409);
    // Düzenlenip çöpe atılan ilan da yeniden yazılmaz
    ok(await A.u.sahip.client.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', p.id).select('id'));
    assert.match(satirOf(await gonder(ctx, dosya), 2).messages[0].text, /çöp kutusunda\); yeniden almak için .*kalıcı olarak silmeli/);
    assert.equal(await say(A), 1);
    assert.equal(await say(B), 0);

    const bCtx = await baglam(B, 'sahip');
    assert.equal((await gonder(bCtx, dosya)).preview.counts.yeni, 1, 'başka ofisin ilanı bu ofiste var sayılmaz');
    assert.equal((await gonder(bCtx, dosya, { onay: iki.preview.stamp })).status, 409, 'başka ofisin damgası geçmez');
    assert.equal(await say(B), 0);
  });

  it('IAP-02 rol: danışman ve editör ekler, izleyici ekleyemez; veritabanı da reddeder', async () => {
    for (const [i, kim] of ['danisman', 'editor'].entries()) {
      const r = await onayla(await baglam(A, kim), kitap([ilanSatiri(`R-${i}`)]));
      assert.deepEqual([r.status, r.added], [201, 1], `${kim}: ${r.error}`);
    }
    const once = await say(A);
    const izleyici = await baglam(A, 'izleyici');
    const r = await gonder(izleyici, kitap([ilanSatiri('R-9')]));
    assert.equal(r.status, 403);
    assert.deepEqual(state.events.at(-1).metadata, { permission: 'properties.create', area: 'listing_import' });
    state.ctx = izleyici;
    assert.equal((await route.GET()).status, 403);
    // Uygulama denetimi atlanmış olsa bile: yetkisiz rol ve üyesi olunmayan ofis
    for (const ctx of [izleyici, { ...(await baglam(B, 'sahip')), org: { id: A.id, name: 'x' } }]) {
      const { records } = await modul.planListingImport(ctx, kitap([ilanSatiri('R-9')]), { skipNeighborhood: false });
      await assert.rejects(modul.writeListingImport(ctx, records), /yetkiniz yok/);
    }
    assert.equal(await say(A), once);
  });

  it('IAP-03 oturum, kaynak, boyut ve bozuk dosya', async () => {
    const ctx = await baglam(A, 'sahip');
    const once = await say(A);
    const bir = kitap([ilanSatiri('S-1')]);
    assert.equal((await gonder(null, bir)).status, 401);
    assert.equal((await gonder(ctx, bir, {}, { origin: 'http://baska.test' })).status, 403);
    assert.equal((await gonder(ctx, null)).status, 400);
    assert.equal((await gonder(ctx, Buffer.alloc((4 << 20) + 1, 97))).status, 413);
    assert.equal((await gonder(ctx, bir, {}, { 'content-length': String(9 << 20) })).status, 413);
    for (const [govde, neden] of [
      [bir.subarray(0, bir.length - 200), /geçerli bir \.xlsx değil/],
      [Buffer.from('d0cf11e0a1b11ae1', 'hex'), /\.xls\) ya da şifreli/],
      [xlsxYaz({ 'Müşteriler': [MUSTERI_BASLIK, musteriSatiri(2)] }), /"İlanlar" adlı sayfa yok/],
      [Buffer.from('a;b\n1;2\n'), /eksik sütun/],
      [kitap(Array.from({ length: 501 }, (_, i) => ilanSatiri(`X-${i}`))), /en fazla 500/],
    ]) {
      const r = await gonder(ctx, govde, { onay: 'x' });
      assert.equal(r.status, 400, String(neden));
      assert.match(r.error, neden);
    }
    assert.equal(await say(A), once);
  });

  it('IAP-04 onayda sunucu yeniden denetler: değişen dosya, sahte damga ve arada değişen kayıt yazdırmaz', async () => {
    const ctx = await baglam(A, 'sahip');
    const once = await say(A);
    const ilk = kitap([ilanSatiri('T-1')]);
    const { preview } = await gonder(ctx, ilk);
    const baska = await gonder(ctx, kitap([ilanSatiri('T-1', { Fiyat: 9900000 })]), { onay: preview.stamp });
    assert.equal(baska.status, 409);
    assert.ok(baska.preview, 'yeni önizleme döner');
    assert.equal((await gonder(ctx, ilk, { onay: '' })).status, 409);
    assert.equal((await gonder(ctx, ilk, { onay: preview.stamp, mahallesiz: '1' })).status, 409);
    assert.equal(await say(A), once);
  });

  it('IAP-05 aynı anda iki onay tek kopya yazar', async () => {
    const ctx = await baglam(A, 'sahip');
    const once = await say(A);
    const { records } = await modul.planListingImport(ctx, kitap([ilanSatiri('U-1'), ilanSatiri('U-2')]), { skipNeighborhood: false });
    const r = await Promise.all([modul.writeListingImport(ctx, records), modul.writeListingImport(ctx, records)]);
    assert.equal(r[0].added + r[1].added, 2);
    for (const x of r) assert.equal(x.warning, x.added === 2 ? undefined : `${2 - x.added} ilan aynı anda gelen başka bir onayla zaten eklenmişti.`);
    assert.equal(await say(A), once + 2);
  });

  it('IAP-06 paket sınırı: önizleme söyler, onay geçmez, veritabanı da topluca reddeder', async () => {
    const ctx = await baglam(K, 'sahip');
    const sinir = ctx.plan.limits.properties;
    assert.ok(sinir > 0 && sinir < 500);
    const dolu = kitap(Array.from({ length: sinir + 1 }, (_, i) => ilanSatiri(`V-${i}`)));
    const on = await gonder(ctx, dolu);
    assert.deepEqual([on.preview.counts.yeni, on.preview.counts.sinir], [sinir, 1]);
    assert.match(on.preview.blocked[0], /1 ilana yer yok/);
    assert.equal((await gonder(ctx, dolu, { onay: on.preview.stamp })).status, 409);
    assert.equal(await say(K), 0);
    // Sınır bilgisi yanlış olsa bile (ör. paket arada düşürüldü) hiçbir satır kalmaz
    const sinirsiz = { ...ctx, plan: { limits: { properties: null } } };
    const r = await onayla(sinirsiz, dolu);
    assert.equal(r.status, 400);
    assert.match(r.error, /ilan limitine ulaşıldı/);
    assert.equal(await say(K), 0);
    const tam = await onayla(ctx, kitap(Array.from({ length: sinir }, (_, i) => ilanSatiri(`V-${i}`))));
    assert.deepEqual([tam.status, tam.added], [201, sinir], tam.error);
    assert.equal(new Set((await ilanlar(K)).map((p) => p.reference_no)).size, sinir);
  });

  it('IAP-07 kip: açık adres hatadır, adressiz ilan alınır; şablonda adres sütunu yok', async () => {
    const ctx = await baglam(B, 'sahip', { siteOnly: true });
    const on = await gonder(ctx, kitap([ilanSatiri('Y-1'), ilanSatiri('Y-2', { 'Açık Adres (gizli)': null })]));
    assert.deepEqual([on.preview.counts.yeni, on.preview.counts.hata], [1, 1]);
    assert.match(satirOf(on, 2).messages[0].text, /açık adres notu kaydedilmez/);
    ok(await service.from('org_feature_grants').insert({ organization_id: B.id, feature_key: 'org.site_only', enabled: true, reason: 'sınama' }).select('organization_id'));
    const r = await onayla(ctx, kitap([ilanSatiri('Y-2', { 'Açık Adres (gizli)': null })]));
    assert.deepEqual([r.status, r.added], [201, 1], r.error);
    assert.deepEqual(await adresler(B), []);
    assert.equal((await ilanlar(B))[0].location_precision, 'approximate', 'ofisin varsayılan konum gösterimi');
    state.ctx = ctx;
    assert.doesNotMatch(await (await route.GET()).text(), /Adres/);
  });

  it('IAP-08 şablon indirilip yüklenebilir; Türkçe Windows CSV; tanınmayan sütunun değeri taşınmaz; benzer ilan uyarısı', async () => {
    const ctx = await baglam(A, 'sahip');
    state.ctx = ctx;
    const sablon = Buffer.from(await (await route.GET()).arrayBuffer());
    const bos = await gonder(ctx, sablon);
    assert.deepEqual([bos.status, bos.preview.counts.atlandi, bos.preview.rows.length], [200, 1, 1], bos.error);

    const metin = csvYaz([[...ILAN_BASLIK, 'Mal Sahibi'], [...ilanSatiri('Z-1', { Başlık: 'Işıklı köşe daire şehir içinde' }), 'Gizli Kişi'], [...ilanSatiri('Z-2', { Başlık: 'Işıklı köşe daire şehir içinde' }), 'Gizli Kişi']]).toString('utf8').replace(/^\ufeff/, '');
    const govde = Buffer.from([...metin].map((c) => ({ ğ: 0xf0, Ğ: 0xd0, ı: 0xfd, İ: 0xdd, ş: 0xfe, Ş: 0xde })[c] ?? c.charCodeAt(0)));
    const on = await gonder(ctx, govde);
    assert.equal(on.preview.format, 'csv');
    assert.equal(satirOf(on, 2).title, 'Işıklı köşe daire şehir içinde');
    assert.match(on.preview.notes.join(' '), /1254[\s\S]*Mal Sahibi/);
    assert.doesNotMatch(JSON.stringify(on), /Gizli Kişi/);
    assert.ok(satirOf(on, 3).messages.some((m) => m.warning && /2\. satırla aynı başlık ve fiyat/.test(m.text)));
    assert.equal((await gonder(ctx, govde, { onay: on.preview.stamp })).added, 2);
    const benzer = await gonder(ctx, kitap([ilanSatiri('Z-3', { Başlık: 'IŞIKLI köşe daire şehir içinde' })]));
    assert.ok(satirOf(benzer, 2).messages.some((m) => m.warning && /panelde aynı başlık ve fiyatla/.test(m.text)));
    const kayit = (await ilanlar(A)).filter((p) => p.title.startsWith('Işıklı'));
    assert.equal(kayit.length, 2);
    assert.doesNotMatch(JSON.stringify(kayit), /Gizli Kişi/);
  });

  it('IAP-11 telefon ya da e-posta geçen başlık alınmaz: gerçek işlem kaydında da görünmez', async () => {
    const H = await W.org('h', { sahip: 'owner' });
    const ctx = await baglam(H, 'sahip');
    const dosya = kitap([ilanSatiri('L-1', { Başlık: 'Sahibi Kurgu Kisi 0555 000 00 01 daire' }), ilanSatiri('L-2'), ilanSatiri('L-3', { Başlık: 'Kurgu daire kisi@example.test' })]);
    const on = await gonder(ctx, dosya);
    assert.deepEqual([on.preview.counts.yeni, on.preview.counts.hata], [1, 2]);
    const r = await gonder(ctx, dosya, { onay: on.preview.stamp, 'hatalilari-atla': '1' });
    assert.deepEqual([r.status, r.added], [201, 1], r.error);
    const kayitlar = ok(await service.from('audit_logs').select('action, target_label, metadata').eq('organization_id', H.id));
    assert.match(kayitlar.find((k) => k.action === 'property.created').target_label, / · Kurgusal satılık daire L-2$/, 'ilan başına olağan kayıt başlığı taşır');
    assert.doesNotMatch(JSON.stringify(kayitlar), /0555|Kurgu Kisi|kisi@|Kurgu Sk/);
  });

  it('IAP-09 en büyük dosya, bütün başlıklar aynıyken de tek seferde yazılır', async () => {
    const G = await W.org('g', { sahip: 'owner' }, { plan_id: 'kurumsal' });
    const ctx = await baglam(G, 'sahip');
    const r = await onayla(ctx, kitap(Array.from({ length: 500 }, (_, i) => ilanSatiri(`B-${i}`, { Mahalle: 'Elvankent', Başlık: 'Aynı başlıklı kurgusal daire' }))));
    assert.deepEqual([r.status, r.added], [201, 500], r.error);
    assert.equal((await adresler(G)).length, 500);
  });

  it('IAP-10 kimliği başka bir kayıtta duran satır sessizce kaybolmaz: satır numarası söylenir; hiçbiri yazılamadıysa hata döner', async () => {
    const ctx = await baglam(A, 'sahip');
    const [once, bOnce] = [await say(A), await say(B)];
    ok(
      await service
        .from('properties')
        .insert({ id: kurallar.ilanKimligi(A.id, 'C-1'), organization_id: B.id, title: 'Öteki ofisin ilanı', listing_type: 'sale', category: 'konut', property_type_id: ok(await service.from('property_types').select('id').eq('slug', 'daire').single()).id, slug: '', reference_no: '', status: 'draft' })
        .select('id'),
    );
    const r = await onayla(ctx, kitap([ilanSatiri('C-1'), ilanSatiri('C-2')]));
    assert.deepEqual([r.status, r.added], [201, 1], r.error);
    assert.match(r.warning, /eklenemedi: 2\. .*portföy numarasını değiştir/);
    assert.equal(await say(A), once + 1);
    assert.ok(!(await adresler(B)).some((x) => /C-1/.test(x ?? '')));
    state.events = [];
    const tek = await onayla(ctx, kitap([ilanSatiri('C-1'), ilanSatiri('C-2')]));
    assert.equal(tek.status, 400);
    assert.match(tek.error, /eklenemedi: 2\./);
    assert.deepEqual(state.events, [], 'eklenmeyen ilan için işlem kaydı yok');
    // Önerilen yol çalışır
    const yeni = await onayla(ctx, kitap([ilanSatiri('C-1A', { Başlık: 'Kurgusal satılık daire C-1' })]));
    assert.deepEqual([yeni.status, yeni.added, yeni.warning], [201, 1, undefined], yeni.error);
    assert.equal(await say(B), bOnce + 1);
    assert.equal((await ilanlar(B)).filter((p) => p.title === 'Öteki ofisin ilanı').length, 1);
  });
});
