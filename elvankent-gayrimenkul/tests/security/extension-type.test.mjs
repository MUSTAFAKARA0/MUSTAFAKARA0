/**
 * UT · elle dönem uzatmanın türü (supabase/pending/20270618000001_extension_type.sql). Yerel Supabase'e karşı; kendi ofislerini kurar ve siler.
 *
 *   UT-01  tür seçilmeden ya da tanınmayan türle uzatma yapılamaz; hiçbir satır yazılmaz
 *   UT-02  ziyaretçi, ofis sahibi, danışman, sunucu anahtarı ve iki adımlı doğrulamasız süper yönetici reddedilir
 *   UT-03  iki tür satıra ve işlem kaydına yazılır; tutar boş kalır; uzatmayı yapan kişi kayıtta görünür
 *   UT-04  türsüz eski fonksiyon süper yöneticinin oturumuna da kapalı
 *   UT-05  askıdaki ofis: uzatma ve tür yazılmaz, ret kaydı kalır; PX hataları aynen döner
 *   UT-06  kısıt: tanınmayan tür, elle olmayan satır ve tutarı olan ücretsiz satır yazılamaz; istemci türü değiştiremez
 *   UT-07  ofis sahibi yalnız kendi ofisinin türünü okur
 *   UT-08  geçişten önce işlem kaydına yazılmış tür satıra taşınır; çelişen ve türsüz satır boş kalır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const w = makeWorld('uztur');
const FN = 'platform_extend_subscription_typed';
let skip = missing ? 'Supabase anahtarları ve DB_URL tanımlı değil' : false;
let sup;
let supAal1;
const gun = (n) => new Date(Date.now() + n * 864e5).toISOString();
const uzat = (client, org, n, tur, not) => client.rpc(FN, { p_org: org, p_period_end: gun(n), ...(tur === undefined ? {} : { p_type: tur }), ...(not ? { p_note: not } : {}) });
const olaylar = async (org) => ok(await service.from('subscription_payment_events').select('*').eq('organization_id', org).order('created_at'));
const kayitlar = async (org, action) => ok(await service.from('audit_logs').select('actor_id, metadata').eq('organization_id', org).eq('action', action).order('id'));
/** Ofisin bu işle ilgili bütün izleri */
const iz = async (org) => psql(`select json_build_array(
  (select json_agg(t order by t.id) from public.subscriptions t where organization_id = '${org}'), (select count(*) from public.subscription_payment_events where organization_id = '${org}'),
  (select count(*) from public.audit_logs where organization_id = '${org}'), (select count(*) from public.platform_org_notes where organization_id = '${org}'))`);

before(async () => {
  if (skip) return;
  if (psql(`select to_regprocedure('public.${FN}(uuid,timestamptz,text,text)') is null`) === 't') {
    if (process.env.CI) throw new Error('CI: extension_type geçişi uygulanmamış');
    skip = 'extension_type (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  [sup, supAal1] = [await w.user('sup'), await w.user('sup1')];
  ok(await service.from('profiles').update({ is_super_admin: true }).in('id', [sup.id, supAal1.id]));
  await elevateToAal2(sup.client, `uztur-${w.run}`);
});
after(async () => {
  if (!skip) await w.stop();
});

describe('UT elle uzatmanın türü', () => {
  test('UT-01 türsüz ve tanınmayan tür reddedilir; hiçbir satır yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('a', { sahip: 'owner' });
    const once = await iz(o.id);
    for (const tur of [null, '', 'FREE', ' free', 'cash', 'ücretsiz']) {
      const r = await uzat(sup.client, o.id, 60, tur, 'not');
      assert.equal(r.error?.message, 'extension_type_required', String(tur));
      assert.equal(r.error.code, '22023');
    }
    // Parametre hiç gönderilmezse fonksiyon eşleşmez: varsayılan tür yoktur
    assert.equal((await uzat(sup.client, o.id, 60, undefined)).error?.code, 'PGRST202');
    assert.equal(await iz(o.id), once);
  });

  test('UT-02 yetkisizler reddedilir; hiçbir satır yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('b', { sahip: 'owner', danisman: 'agent' });
    const once = await iz(o.id);
    for (const [kim, client] of [['ziyaretçi', anon], ['sunucu anahtarı', service], ['sahip', o.u.sahip.client], ['danışman', o.u.danisman.client], ['aal1 süper yönetici', supAal1.client]])
      for (const tur of ['free', 'bank_transfer', 'cash']) assert.equal((await uzat(client, o.id, 60, tur)).error?.code, '42501', `${kim} ${tur}`);
    assert.equal(await iz(o.id), once);
  });

  test('UT-03 iki tür satırda ve işlem kaydında; tutar boş', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('c', { sahip: 'owner' });
    const a = ok(await uzat(sup.client, o.id, 60, 'free'));
    const b = ok(await uzat(sup.client, o.id, 90, 'bank_transfer', 'dekont geldi'));
    assert.deepEqual([a.result, a.extension_type, b.result, b.extension_type], ['applied', 'free', 'applied', 'bank_transfer']);
    const satirlar = await olaylar(o.id);
    assert.deepEqual(satirlar.map((x) => [x.provider_event_id, x.extension_type, x.amount, x.currency, x.kind, x.applied]), [[a.event_id, 'free', null, null, 'payment_succeeded', true], [b.event_id, 'bank_transfer', null, null, 'payment_succeeded', true]]);
    assert.deepEqual(await kayitlar(o.id, 'subscription.extension_type'), [a, b].map((x) => ({ actor_id: sup.id, metadata: { event_id: x.event_id, extension_type: x.extension_type } })));
    assert.equal((await kayitlar(o.id, 'subscription.extended')).length, 2, 'PX denetimi aynen');
  });

  test('UT-04 türsüz eski fonksiyon oturuma kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('d', { sahip: 'owner' });
    const once = await iz(o.id);
    for (const client of [sup.client, o.u.sahip.client, service, anon]) assert.equal((await client.rpc('platform_extend_subscription', { p_org: o.id, p_period_end: gun(60) })).error?.code, '42501');
    assert.equal(await iz(o.id), once);
  });

  test('UT-05 askıdaki ofis ve PX hataları', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('e', { sahip: 'owner' });
    ok(await uzat(sup.client, o.id, 60, 'free'));
    assert.equal((await uzat(sup.client, o.id, 30, 'free')).error?.message, 'not_forward');
    assert.equal((await uzat(sup.client, o.id, 500, 'free')).error?.message, 'invalid_period_end');
    assert.equal((await uzat(sup.client, randomUUID(), 60, 'free')).error?.message, 'not_found');
    ok(await service.from('organizations').update({ status: 'suspended' }).eq('id', o.id));
    assert.equal(ok(await uzat(sup.client, o.id, 90, 'bank_transfer')).result, 'org_not_active');
    assert.equal((await olaylar(o.id)).length, 1);
    assert.equal((await kayitlar(o.id, 'subscription.extension_type')).length, 1);
    assert.equal((await kayitlar(o.id, 'subscription.extension_rejected')).length, 1);
  });

  test('UT-06 kısıt ve istemci yazımı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('f', { sahip: 'owner' });
    ok(await uzat(sup.client, o.id, 60, 'free'));
    const [satir] = await olaylar(o.id);
    const dene = (sql) => assert.throws(() => psql(`begin; ${sql}; rollback;`), /extension_type_check/, sql);
    dene(`update public.subscription_payment_events set extension_type = 'cash' where id = '${satir.id}'`);
    dene(`update public.subscription_payment_events set amount = 100 where id = '${satir.id}'`);
    dene(`update public.subscription_payment_events set provider = 'deneme' where id = '${satir.id}'`);
    for (const c of [sup.client, o.u.sahip.client]) {
      const r = await c.from('subscription_payment_events').update({ extension_type: 'bank_transfer' }).eq('id', satir.id).select('id');
      assert.ok(r.error || r.data.length === 0);
    }
    assert.deepEqual(await olaylar(o.id), [satir]);
  });

  test('UT-07 kiracı yalıtımı', async (t) => {
    if (skip) return t.skip(skip);
    const [x, y] = [await w.org('g', { sahip: 'owner', danisman: 'agent' }), await w.org('h', { sahip: 'owner' })];
    ok(await uzat(sup.client, x.id, 60, 'bank_transfer'));
    const oku = async (c) => ok(await c.from('subscription_payment_events').select('extension_type').eq('organization_id', x.id));
    assert.deepEqual(await oku(x.u.sahip.client), [{ extension_type: 'bank_transfer' }]);
    assert.deepEqual(await oku(x.u.danisman.client), []);
    assert.deepEqual(await oku(y.u.sahip.client), []);
  });

  test('UT-08 işlem kaydındaki tür satıra taşınır', async (t) => {
    if (skip) return t.skip(skip);
    const [x, y] = [await w.org('k', { sahip: 'owner' }), await w.org('m', { sahip: 'owner' })];
    const kimlik = {};
    for (const [i, ad] of ['ucretsiz', 'havale', 'celisen', 'tursuz', 'baskaOfis', 'bozuk'].entries()) {
      kimlik[ad] = `manual-ext-${randomUUID()}`;
      assert.equal(ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: kimlik[ad], p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: x.id, p_period_end: gun(60 + i) })), 'applied');
    }
    const yaz = async (org, ad, tur) => ok(await service.rpc('write_audit', { p_org: org, p_action: 'subscription.extension_type', p_target_type: 'subscription', p_target_id: null, p_target_label: null, p_metadata: { event_id: kimlik[ad], extension_type: tur } }));
    await yaz(x.id, 'ucretsiz', 'free');
    await yaz(x.id, 'havale', 'bank_transfer');
    await yaz(x.id, 'celisen', 'free');
    await yaz(x.id, 'celisen', 'bank_transfer');
    await yaz(y.id, 'baskaOfis', 'free');
    await yaz(x.id, 'bozuk', 'cash');
    // Geçişin kendi güncelleme ifadesi
    const sql = readFileSync(new URL('../../supabase/pending/20270618000001_extension_type.sql', import.meta.url), 'utf8');
    const tasima = /^update public\.subscription_payment_events e\n[^;]*;/m.exec(sql)[0];
    psql(tasima);
    const tur = Object.fromEntries((await olaylar(x.id)).map((e) => [Object.keys(kimlik).find((k) => kimlik[k] === e.provider_event_id), e.extension_type]));
    assert.deepEqual(tur, { ucretsiz: 'free', havale: 'bank_transfer', celisen: null, tursuz: null, baskaOfis: null, bozuk: null });
  });
});
