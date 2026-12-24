/**
 * CRM ve üyelik bütünlüğü (supabase/pending/20270615000003_crm_integrity.sql). Runbook: supabase/ops/crm_integrity/README.md
 *
 *   CB-01  havuz: müşterisi başka etkin üyeye atanmış talep üstlenilemez; talep havuzda kalır, kart açılmaz; sahip atar
 *   CB-02  havuz: kendi / sorumlusuz / zaten görünen / sorumlusu etkin olmayan müşterinin talebi üstlenilir; sahip her talebi üstlenir
 *   CB-03  müşteri, talep, randevu oturumla doğrudan silinemez (sahip dahil); crm_purge_customer çalışır ve deftere yazar
 *   CB-04  onay tarihleri, oluşturma zamanı / kişisi, istemci izi ve seçki sayaçları oturumla değişmez; diğer alanlar değişir
 *   CB-05  oluşturan alanı eklemede her zaman oturum sahibidir (ilan, müşteri, talep, randevu, seçki); sunucu yazımı serbest
 *   CB-06  üyelik satırının ofisi değiştirilemez; rol ve durum değişir
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { denied, errText, makeWorld, missing, ok, service } from '../support/security-org.mjs';

const W = makeWorld('cb');
let A;
let B;
let base;
let seq = 100;
const phone = () => `0555 300 ${String(++seq).padStart(4, '0').slice(0, 2)} ${String(seq).slice(-2)}`;
const token = () => randomBytes(24).toString('base64url');
const soon = () => new Date(Date.now() + 86_400_000).toISOString();
const customer = async (assigned, row = {}) => ok(await service.from('customers').insert({ organization_id: A.id, full_name: 'Sınama Müşteri', phone: phone(), notes: 'gizli not', assigned_to: assigned, ...row }).select('id').single()).id;
const lead = async (customerId, assigned = null, row = {}) => ok(await service.from('leads').insert({ organization_id: A.id, customer_id: customerId, assigned_to: assigned, ...row }).select('id').single()).id;
const sees = async (c, table, id) => ok(await c.from(table).select('id').eq('id', id)).length === 1;
const claim = (u, id) => A.u[u].client.rpc('crm_claim_lead', { p_lead: id });

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner', yonetici: 'admin', d1: 'agent', d2: 'agent', eski: 'agent' });
  B = await W.org('b', { sahip: 'owner', yonetici: 'admin' });
  ok(await service.from('crm_settings').upsert({ organization_id: A.id, agent_scope: 'own_pool' }, { onConflict: 'organization_id' }));
  const type = ok(await service.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await service.from('districts').select('id, city_id').limit(1).single());
  base = { property_type_id: type.id, city_id: district.city_id, district_id: district.id };
});
after(() => W.stop());
const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('CRM ve üyelik bütünlüğü (20270615000003)', { concurrency: false }, () => {
  it('CB-01 başka danışmanın müşterisi havuzdan açılmaz', async () => {
    const c = await customer(A.u.d1.id);
    const l = await lead(c);
    assert.equal(await sees(A.u.d2.client, 'leads', l), true, 'talep havuzda görünür');
    assert.equal(await sees(A.u.d2.client, 'customers', c), false);
    const r = await claim('d2', l);
    assert.match(errText(r), /customer_assigned.*ofis sahibi/);
    assert.equal(ok(await service.from('leads').select('assigned_to').eq('id', l).single()).assigned_to, null, 'talep havuzda kalır');
    assert.equal(await sees(A.u.d2.client, 'customers', c), false, 'kart açılmadı');
    ok(await claim('d1', l)); // müşterinin sorumlusu üstlenir
    const l2 = await lead(c);
    ok(await A.u.sahip.client.from('leads').update({ assigned_to: A.u.d2.id }).eq('id', l2).select('id').single()); // sahip atar
    assert.equal(await sees(A.u.d2.client, 'leads', l2), true);
  });

  it('CB-02 üstlenilebilen talepler', async () => {
    const inactive = await customer(A.u.eski.id);
    ok(await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', A.id).eq('user_id', A.u.eski.id));
    const cases = { sorumlusuz: await customer(null), kendi: await customer(A.u.d2.id), 'etkin olmayan üye': inactive };
    const linked = await customer(A.u.d1.id);
    await lead(linked, A.u.d2.id);
    assert.equal(await sees(A.u.d2.client, 'customers', linked), true, 'kendi açık talebinden zaten görüyor');
    cases['zaten görünen'] = linked;
    for (const [why, c] of Object.entries(cases)) assert.equal(ok(await claim('d2', await lead(c))).assigned_to, A.u.d2.id, why);
    assert.equal(ok(await service.from('customers').select('assigned_to').eq('id', cases.sorumlusuz).single()).assigned_to, A.u.d2.id);
    assert.equal(ok(await claim('sahip', await lead(await customer(A.u.d1.id)))).assigned_to, A.u.sahip.id, 'sahip');
    const race = await lead(await customer(null));
    const res = await Promise.all([claim('d1', race), claim('d2', race)]);
    assert.equal(res.filter((r) => !r.error).length, 1);
    assert.match(res.map(errText).join(' '), /already_claimed/);
  });

  it('CB-03 doğrudan silme yok; kalıcı silme deftere yazar', async () => {
    const c = await customer(A.u.d1.id);
    const l = await lead(c, A.u.d1.id);
    const a = ok(await service.from('appointments').insert({ organization_id: A.id, customer_id: c, scheduled_at: soon(), assigned_to: A.u.d1.id }).select('id').single()).id;
    const all = [['appointments', a], ['leads', l], ['customers', c]];
    for (const u of ['d1', 'yonetici', 'sahip']) {
      for (const [table, id] of all) assert.match(errText(await A.u[u].client.from(table).delete().eq('id', id).select('id')), /permission denied/, `${u}: ${table}`);
    }
    assert.match(errText(await A.u.yonetici.client.rpc('crm_purge_customer', { p_customer: c, p_confirm: 'KALICI SIL' })), /not_found/);
    ok(await A.u.sahip.client.rpc('crm_purge_customer', { p_customer: c, p_confirm: 'KALICI SIL' }));
    assert.equal(ok(await service.from('privacy_erasure_ledger').select('action').eq('subject_id', c)).length, 1);
    for (const [table, id] of all) assert.equal(await sees(service, table, id), false, table);
  });

  it('CB-04 sistem alanları korunur', async () => {
    const old = '2020-01-01T00:00:00+00:00';
    const d1 = A.u.d1.client;
    const CC = 'created_at, created_by, kvkk_consent_at, marketing_consent_at, notes';
    const c = await customer(A.u.d1.id, { kvkk_consent_at: '2026-05-01T10:00:00+00:00', created_by: A.u.sahip.id });
    const cb = ok(await service.from('customers').select(CC).eq('id', c).single());
    ok(await d1.from('customers').update({ created_at: old, created_by: A.u.d1.id, kvkk_consent_at: old, marketing_consent_at: old, notes: 'yeni not' }).eq('id', c).select('id').single());
    assert.deepEqual(ok(await service.from('customers').select(CC).eq('id', c).single()), { ...cb, notes: 'yeni not' });
    const LC = 'created_at, created_by, ip_hash, user_agent, message';
    const l = await lead(c, A.u.d1.id, { ip_hash: 'iz', user_agent: 'tarayıcı' });
    const lb = ok(await service.from('leads').select(LC).eq('id', l).single());
    ok(await d1.from('leads').update({ created_at: old, created_by: A.u.d1.id, ip_hash: 'x', user_agent: null, message: 'm' }).eq('id', l).select('id').single());
    assert.deepEqual(ok(await service.from('leads').select(LC).eq('id', l).single()), { ...lb, message: 'm' });
    const col = ok(await d1.from('collections').insert({ organization_id: A.id, customer_id: c, title: 'Seçki', token: token(), view_count: 50 }).select('id, view_count, created_by').single());
    assert.deepEqual([col.view_count, col.created_by], [0, A.u.d1.id]);
    ok(await d1.from('collections').update({ view_count: 999, last_viewed_at: old, title: 'Yeni ad' }).eq('id', col.id).select('id').single());
    assert.deepEqual(ok(await service.from('collections').select('view_count, last_viewed_at, title').eq('id', col.id).single()), { view_count: 0, last_viewed_at: null, title: 'Yeni ad' });
    ok(await service.from('collections').update({ view_count: 3 }).eq('id', col.id)); // sunucu sayacı işler
    assert.equal(ok(await service.from('collections').select('view_count').eq('id', col.id).single()).view_count, 3);
  });

  it('CB-05 oluşturan alanı', async () => {
    const d1 = A.u.d1.client;
    const forged = { created_by: B.u.sahip.id };
    const c = ok(await d1.from('customers').insert({ organization_id: A.id, full_name: 'Elle', phone: phone(), assigned_to: A.u.d1.id, kvkk_consent_at: '2020-01-01', marketing_consent_at: '2020-01-01', created_at: '2020-01-01', ...forged }).select('id, created_by, created_at, kvkk_consent_at, marketing_consent_at').single());
    assert.deepEqual([c.created_by, c.kvkk_consent_at, c.marketing_consent_at], [A.u.d1.id, null, null]);
    assert.ok(Date.now() - Date.parse(c.created_at) < 60_000);
    const rows = {
      properties: { title: 'Oluşturan sınaması', listing_type: 'sale', category: 'konut', slug: '', reference_no: '', status: 'draft', ...base },
      leads: { customer_id: c.id, assigned_to: A.u.d1.id },
      appointments: { customer_id: c.id, assigned_to: A.u.d1.id, scheduled_at: soon() },
      collections: { customer_id: c.id, title: 'Seçki', token: token() },
    };
    for (const [table, row] of Object.entries(rows)) {
      assert.equal(ok(await d1.from(table).insert({ organization_id: A.id, ...row, ...forged }).select('created_by').single()).created_by, A.u.d1.id, table);
    }
    const s = ok(await service.from('customers').insert({ organization_id: A.id, full_name: 'Sunucu', phone: phone(), kvkk_consent_at: '2026-01-01', ...forged }).select('created_by, kvkk_consent_at').single());
    assert.deepEqual([s.created_by, Boolean(s.kvkk_consent_at)], [B.u.sahip.id, true], 'sunucu yazımı serbest');
  });

  it('CB-06 üyelik satırının ofisi değiştirilemez', async () => {
    const two = await W.user('iki');
    ok(await service.from('organization_members').insert([{ organization_id: A.id, user_id: two.id, role: 'owner', status: 'active' }, { organization_id: B.id, user_id: two.id, role: 'admin', status: 'active' }]));
    const orgOf = async (id) => ok(await service.from('organization_members').select('organization_id').eq('user_id', id).single()).organization_id;
    for (const u of ['sahip', 'yonetici']) {
      const r = await two.client.from('organization_members').update({ organization_id: A.id }).eq('organization_id', B.id).eq('user_id', B.u[u].id).select('user_id');
      assert.equal(await orgOf(B.u[u].id), B.id, `${u} taşındı`);
      assert.ok(denied(r));
    }
    const back = await two.client.from('organization_members').update({ organization_id: B.id }).eq('organization_id', A.id).eq('user_id', A.u.d2.id).select('user_id');
    assert.match(errText(back), /member_organization_immutable/);
    ok(await A.u.sahip.client.from('organization_members').update({ role: 'editor' }).eq('organization_id', A.id).eq('user_id', A.u.d2.id).select('user_id').single());
  });
});
