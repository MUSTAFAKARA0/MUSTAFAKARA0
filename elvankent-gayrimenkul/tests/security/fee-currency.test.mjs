/**
 * Aidat ve depozitonun para birimi (supabase/pending/20270623000001_fee_currency.sql). Yalnız YEREL Supabase; kendi geçici ofislerini kurar ve siler.
 *
 *   PB-01  ₺ başlar, ilanın fiyat para biriminden bağımsızdır; ofis değiştirir, ziyaretçi okur, geçersiz değer reddedilir
 *   PB-02  başka ofis ve ziyaretçi değiştiremez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, denied, errText, makeWorld, missing, ok, service } from '../support/security-org.mjs';

const w = makeWorld('pb');
const COLS = 'currency, dues_currency, deposit_currency';
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;
let A, B, id;

before(async () => {
  if (skip) return;
  if ((await service.from('properties').select('deposit_currency').limit(1)).error) {
    if (process.env.CI) throw new Error('CI: fee_currency geçişi uygulanmamış');
    skip = 'fee_currency (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  A = await w.org('a', { owner: 'owner', agent: 'agent' });
  B = await w.org('b', { owner: 'owner' });
  const d = ok(await anon.from('districts').select('id, city_id').limit(1).single());
  const type = ok(await anon.from('property_types').select('id').eq('slug', 'daire').single()).id;
  id = ok(await service.from('properties').insert({
    organization_id: A.id, title: 'Para birimi sınaması ilanı', description: 'Yalnız yerelde duran sentetik ilan açıklaması; gerçek bir taşınmazı anlatmaz.', listing_type: 'rent', property_type_id: type, category: 'konut',
    city_id: d.city_id, district_id: d.id, price: 1500, currency: 'USD', dues: 2000, deposit: 3000, slug: '', reference_no: '', status: 'draft',
  }).select('id').single()).id;
  ok(await service.from('media_assets').insert({ organization_id: A.id, property_id: id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320], width: 320, height: 200, sort_order: 0, is_cover: true }));
  ok(await service.from('properties').update({ status: 'published' }).eq('id', id));
});
after(() => (id ? w.stop() : undefined));

const row = async (c = anon) => ok(await c.from('properties').select(COLS).eq('id', id).single());

describe('aidat ve depozitonun para birimi', () => {
  test('PB-01 ₺ başlar; ofis ayrı ayrı seçer, geçersiz değer reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(await row(), { currency: 'USD', dues_currency: 'TRY', deposit_currency: 'TRY' });
    ok(await A.u.agent.client.from('properties').update({ deposit_currency: 'USD' }).eq('id', id));
    assert.deepEqual(await row(), { currency: 'USD', dues_currency: 'TRY', deposit_currency: 'USD' });
    ok(await A.u.owner.client.from('properties').update({ currency: 'TRY', dues_currency: 'EUR' }).eq('id', id));
    assert.deepEqual(await row(), { currency: 'TRY', dues_currency: 'EUR', deposit_currency: 'USD' });
    for (const [value, code] of [['XYZ', /22P02/], [null, /23502/]]) {
      for (const col of ['dues_currency', 'deposit_currency']) assert.match(errText(await A.u.owner.client.from('properties').update({ [col]: value }).eq('id', id).select('id')), code, `${col} ${value}`);
    }
  });

  test('PB-02 başka ofis ve ziyaretçi değiştiremez', async (t) => {
    if (skip) return t.skip(skip);
    const once = await row();
    for (const c of [B.u.owner.client, anon]) assert.ok(denied(await c.from('properties').update({ deposit_currency: 'TRY', dues_currency: 'TRY' }).eq('id', id).select('id')));
    assert.deepEqual(await row(), once);
  });
});
