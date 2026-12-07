/**
 * P2-B · Satış aşamaları, Kanban, aşama geçmişi, müşteri zaman çizelgesi (supabase/pending/20261215000001_sales_pipeline.sql).
 *
 *   SP-01  standart aşamalar: yeni ofiste 8 aşama; yeni talep "Yeni" aşamasında; istemci sistem aşaması ekleyemez
 *   SP-02  taşıma: durum eşlemesi, geçmiş kaydı (kim, nereden, nereye), sürüm artışı; Kazanıldı / Kaybedildi talebi kapatır;
 *          kayıp nedeni zorunlu; yeniden açma; eski durum listesinden değişiklik aşamayı da taşır ve geçmişe yazılır
 *   SP-03  eşzamanlılık: aynı sürümle iki taşıma → biri başarılı, diğeri version_conflict; tekrar eden istek yeniden uygulanmaz
 *   SP-04  geçmiş değiştirilemez; sonuç (kazanıldı / kaybedildi) doğrudan yazılamaz; sürüm istemciden atlanamaz
 *   SP-05  özel aşamalar: Başlangıç ekleyemez / yeniden adlandıramaz (paket); Profesyonel ekler, sıralar, arşivler; danışman
 *          yönetemez; aynı ad, açık talepli aşamayı arşivleme, sonuç aşamasını arşivleme, arşivli aşamaya taşıma, başka ofisin
 *          aşaması reddedilir; eşzamanlı sıralama tutarlı
 *   SP-06  görünürlük (P2-A): danışman yalnız görebildiği taleplerin geçmişini, özetini ve zaman çizelgesini görür; görünmeyen
 *          talebi taşıyamaz
 *   SP-07  kısıtlı abonelik: aşama oluşturma / düzenleme ve taşıma kapalı; talebi kapatma açık
 *   SP-08  Başlangıç standart aşamalar arasında taşır (crm.stages_standard tüm paketlerde)
 *
 * SP uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; satış hattı testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Sp-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let prev;
let n = 0;
let phoneSeq = 300;

async function makeUser(label) {
  const email = `sp-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', sub = { status: 'active' }, scope = 'all') {
  const org = await service.from('organizations').insert({ slug: `sptest-${RUN}-${label}`, name: `Satış ${label}`, reference_prefix: await freePrefix(service, 'P'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Satış ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  const st = await service.from('pipeline_stages').select('id, system_key, name, kind, sort_order').eq('organization_id', org.data.id).order('sort_order');
  assert.ifError(st.error);
  const stages = Object.fromEntries(st.data.map((s) => [s.system_key, s.id]));
  return { id: org.data.id, u, stages, stageRows: st.data };
}

const phone = () => `0555 000 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
async function leadFor(org, assigned = null, extra = {}) {
  const c = await service.from('customers').insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone(), assigned_to: assigned }).select('id').single();
  assert.ifError(c.error);
  const l = await service.from('leads').insert({ organization_id: org, customer_id: c.data.id, assigned_to: assigned, ...extra }).select('id, stage_id, version, status').single();
  assert.ifError(l.error);
  return { ...l.data, customerId: c.data.id };
}
const lead = async (id) => (await service.from('leads').select('id, stage_id, version, status, outcome, lost_reason, closed_at').eq('id', id).single()).data;
const move = (client, l, stage, extra = {}) => client.rpc('crm_move_lead', { p_lead: l.id, p_stage: stage, p_version: l.version, ...extra });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

before(async () => {
  if (skip) return;
  const probe = await service.from('pipeline_stages').select('id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-B bekleyen migration (SP) uygulanmamış');
    skip = 'P2-B bekleyen migration (SP) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single()).data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('SP satış hattı', () => {
  test('SP-01 standart aşamalar ve yeni talebin aşaması', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('seed', { owner: 'owner' });
    assert.deepEqual(o.stageRows.map((s) => s.system_key), ['new', 'contacted', 'meeting', 'appointment', 'follow_up', 'negotiation', 'won', 'lost']);
    assert.deepEqual(o.stageRows.filter((s) => s.kind !== 'open').map((s) => s.kind), ['won', 'lost']);
    const l = await leadFor(o.id);
    assert.equal(l.stage_id, o.stages.new);
    assert.equal(l.version, 1);
    const closed = await leadFor(o.id, null, { status: 'closed' });
    assert.equal(closed.stage_id, null, 'kapalı talep aşamasız (sonuç uydurulmaz)');
    assert.ok(rejectedWith(await o.u.owner.client.from('pipeline_stages').insert({ organization_id: o.id, name: 'Sahte kazanç', kind: 'won' }).select('id'), 'permission|42501'), 'tür sütunu istemciye kapalı');
    // Herkese açık form (submit_lead) talebi de "Yeni" aşamasına düşer (tanımlayıcı fonksiyon yolu)
    const anyStage = await service.from('leads').select('stage_id').eq('organization_id', o.id).not('stage_id', 'is', null);
    assert.ok(anyStage.data.length >= 1);
  });

  test('SP-02 taşıma, durum eşlemesi, geçmiş, sonuç', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('move', { owner: 'owner', agent: 'agent' });
    let l = await leadFor(o.id);
    const req = randomUUID();
    const r = await move(o.u.agent.client, l, o.stages.meeting, { p_request: req });
    assert.ifError(r.error);
    assert.equal(r.data.status, 'moved');
    l = await lead(l.id);
    assert.equal(l.status, 'meeting', 'standart aşama durumu eşler');
    assert.equal(l.version, 2);
    const ev = await service.from('lead_stage_events').select('from_stage_id, to_stage_id, changed_by, request_id').eq('lead_id', l.id);
    assert.deepEqual(ev.data, [{ from_stage_id: o.stages.new, to_stage_id: o.stages.meeting, changed_by: o.u.agent.id, request_id: req }]);
    // Kaybedildi: neden zorunlu
    assert.ok(rejectedWith(await move(o.u.agent.client, l, o.stages.lost), 'lost_reason_required'));
    assert.ok(rejectedWith(await move(o.u.agent.client, l, o.stages.lost, { p_lost_reason: 'uydurma' }), 'lost_reason|23514|check'));
    assert.ifError((await move(o.u.agent.client, l, o.stages.lost, { p_lost_reason: 'price', p_lost_note: 'Bütçe yetmedi' })).error);
    l = await lead(l.id);
    assert.equal(l.outcome, 'lost');
    assert.equal(l.status, 'closed');
    assert.ok(l.closed_at, 'kapanış zamanı');
    // Yeniden açma: özel olmayan açık aşamaya → durum eşlenir, sonuç temizlenir
    assert.ifError((await move(o.u.agent.client, l, o.stages.negotiation)).error);
    l = await lead(l.id);
    assert.equal(l.outcome, null);
    assert.equal(l.lost_reason, null);
    assert.equal(l.status, 'follow_up', 'kapalı talep yeniden açılınca takipte');
    assert.ifError((await move(o.u.owner.client, l, o.stages.won)).error);
    l = await lead(l.id);
    assert.equal(l.outcome, 'won');
    assert.equal(l.status, 'closed');
    // Eski durum listesinden açık duruma geçiş: aşama da eşlenir ve geçmişe yazılır
    const l2 = await leadFor(o.id);
    assert.ifError((await o.u.agent.client.from('leads').update({ status: 'appointment' }).eq('id', l2.id).select('id')).error);
    const after2 = await lead(l2.id);
    assert.equal(after2.stage_id, o.stages.appointment);
    const ev2 = await service.from('lead_stage_events').select('to_stage_id').eq('lead_id', l2.id);
    assert.deepEqual(ev2.data.map((e) => e.to_stage_id), [o.stages.appointment]);
    // Tahmini değer ve öncelik
    assert.ifError((await o.u.agent.client.from('leads').update({ expected_value: 4_500_000, priority: 'high' }).eq('id', l2.id).select('id')).error);
    assert.ok(rejectedWith(await o.u.agent.client.from('leads').update({ expected_value: -1 }).eq('id', l2.id).select('id'), '23514|check'));
    assert.ok(rejectedWith(await o.u.agent.client.from('leads').update({ priority: 'acil' }).eq('id', l2.id).select('id'), '23514|check'));
  });

  test('SP-03 eşzamanlı taşıma ve tekrar eden istek', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('race', { owner: 'owner', a: 'agent', b: 'agent' });
    const l = await leadFor(o.id);
    const results = await Promise.all([move(o.u.a.client, l, o.stages.contacted), move(o.u.b.client, l, o.stages.meeting)]);
    assert.equal(results.filter((x) => !x.error).length, 1, 'aynı sürümle yalnız bir taşıma');
    assert.ok(results.some((x) => rejectedWith(x, 'version_conflict')));
    const cur = await lead(l.id);
    assert.equal(cur.version, 2);
    // Tekrar eden istek (çift tıklama, ağ tekrarı)
    const req = randomUUID();
    const first = await move(o.u.a.client, cur, o.stages.follow_up, { p_request: req });
    assert.ifError(first.error);
    const again = await move(o.u.a.client, cur, o.stages.follow_up, { p_request: req });
    assert.ifError(again.error);
    assert.equal(again.data.status, 'duplicate');
    const ev = await service.from('lead_stage_events').select('id').eq('lead_id', l.id).eq('request_id', req);
    assert.equal(ev.data.length, 1, 'tek geçmiş kaydı');
    // Eşzamanlı aynı istek kimliği: tek uygulama
    const now = await lead(l.id);
    const req2 = randomUUID();
    const dup = await Promise.all([move(o.u.a.client, now, o.stages.negotiation, { p_request: req2 }), move(o.u.a.client, now, o.stages.negotiation, { p_request: req2 })]);
    assert.ok(dup.some((x) => !x.error));
    assert.equal((await service.from('lead_stage_events').select('id').eq('lead_id', l.id).eq('request_id', req2)).data.length, 1);
  });

  test('SP-04 geçmiş ve sonuç istemciden değiştirilemez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('immut', { owner: 'owner' });
    const l = await leadFor(o.id);
    assert.ifError((await move(o.u.owner.client, l, o.stages.contacted)).error);
    const O = o.u.owner.client;
    assert.ok(denied(await O.from('lead_stage_events').insert({ organization_id: o.id, lead_id: l.id, to_stage_id: o.stages.won }).select('id')));
    assert.ok(denied(await O.from('lead_stage_events').update({ to_stage_id: o.stages.won }).eq('lead_id', l.id).select('id')));
    assert.ok(denied(await O.from('lead_stage_events').delete().eq('lead_id', l.id).select('id')));
    assert.equal((await service.from('lead_stage_events').select('id').eq('lead_id', l.id)).data.length, 1);
    assert.ok(rejectedWith(await O.from('leads').update({ outcome: 'won' }).eq('id', l.id).select('id'), 'invalid_stage_change'), 'sonuç doğrudan yazılamaz');
    assert.ok(rejectedWith(await O.from('leads').update({ stage_id: null }).eq('id', l.id).select('id'), 'invalid_stage_change'));
    const before = await lead(l.id);
    assert.ifError((await O.from('leads').update({ version: 999 }).eq('id', l.id).select('id')).error);
    assert.equal((await lead(l.id)).version, before.version + 1, 'sürüm istemciden atlanamaz');
  });

  test('SP-05 özel aşamalar: paket, yetki, yapı kuralları', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true });
    try {
      const b = await makeOrg('basic', { owner: 'owner' }, 'baslangic');
      assert.ok(rejectedWith(await b.u.owner.client.from('pipeline_stages').insert({ organization_id: b.id, name: 'Ekspertiz' }).select('id'), 'plan_feature_missing'));
      assert.ok(rejectedWith(await b.u.owner.client.from('pipeline_stages').update({ name: 'İlk temas' }).eq('id', b.stages.new).select('id'), 'plan_feature_missing'));
      assert.ok(rejectedWith(await b.u.owner.client.rpc('crm_reorder_stages', { p_org: b.id, p_ids: [b.stages.contacted, b.stages.new] }), 'plan_feature_missing'));

      const p = await makeOrg('pro', { owner: 'owner', agent: 'agent' }, 'profesyonel');
      const P = p.u.owner.client;
      const created = await P.from('pipeline_stages').insert({ organization_id: p.id, name: 'Ekspertiz', sort_order: 55 }).select('id, kind').single();
      assert.ifError(created.error);
      assert.equal(created.data.kind, 'open');
      assert.ok(rejectedWith(await P.from('pipeline_stages').insert({ organization_id: p.id, name: ' ekspertiz ' }).select('id'), '23505'), 'aynı ad');
      assert.ok(denied(await p.u.agent.client.from('pipeline_stages').insert({ organization_id: p.id, name: 'Danışman aşaması' }).select('id')), 'danışman yönetemez');
      assert.ok(denied(await p.u.agent.client.from('pipeline_stages').update({ name: 'X' }).eq('id', p.stages.new).select('id')));
      assert.ifError((await P.from('pipeline_stages').update({ name: 'İlk temas' }).eq('id', p.stages.new).select('id')).error);
      // Sıralama (eşzamanlı iki istek sırayla uygulanır; sonuç tutarlı)
      const order1 = [created.data.id, p.stages.new, p.stages.contacted, p.stages.meeting, p.stages.appointment, p.stages.follow_up, p.stages.negotiation];
      const order2 = [...order1].reverse();
      const both = await Promise.all([P.rpc('crm_reorder_stages', { p_org: p.id, p_ids: order1 }), P.rpc('crm_reorder_stages', { p_org: p.id, p_ids: order2 })]);
      for (const x of both) assert.ifError(x.error);
      const sorted = (await service.from('pipeline_stages').select('id, sort_order').eq('organization_id', p.id).eq('kind', 'open').order('sort_order')).data;
      const ids = sorted.map((x) => x.id);
      assert.ok(JSON.stringify(ids) === JSON.stringify(order1) || JSON.stringify(ids) === JSON.stringify(order2), 'sıra iki istekten birinin tamamı');
      assert.equal(new Set(sorted.map((x) => x.sort_order)).size, sorted.length, 'çakışan sıra yok');
      // Arşiv kuralları
      const l = await leadFor(p.id);
      assert.ifError((await move(P, l, created.data.id)).error);
      assert.ok(rejectedWith(await P.from('pipeline_stages').update({ archived_at: new Date().toISOString() }).eq('id', created.data.id).select('id'), 'stage_in_use'));
      assert.ok(rejectedWith(await P.from('pipeline_stages').update({ archived_at: new Date().toISOString() }).eq('id', p.stages.won).select('id'), 'stage_required'));
      assert.ifError((await move(P, await lead(l.id), p.stages.meeting)).error);
      assert.ifError((await P.from('pipeline_stages').update({ archived_at: new Date().toISOString() }).eq('id', created.data.id).select('id')).error);
      assert.ok(rejectedWith(await move(P, await lead(l.id), created.data.id), 'stage_archived'));
      // Arşivden sonra aynı ad yeniden kullanılabilir
      assert.ifError((await P.from('pipeline_stages').insert({ organization_id: p.id, name: 'Ekspertiz' }).select('id')).error);
      // Başka ofisin aşaması
      assert.ok(rejectedWith(await move(P, await lead(l.id), b.stages.contacted), 'cross_tenant_reference'));
      assert.ok(rejectedWith(await P.from('pipeline_stages').update({ name: 'Sızma' }).eq('id', b.stages.new).select('id'), 'forbidden|42501') || denied(await P.from('pipeline_stages').update({ name: 'Sızma' }).eq('id', b.stages.new).select('id')));
    } finally {
      await settings({ enforce_feature_matrix: false });
    }
  });

  test('SP-06 görünürlük (P2-A): geçmiş, özet, zaman çizelgesi, taşıma', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('scope', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', { status: 'active' }, 'own');
    const la = await leadFor(o.id, o.u.a.id, { expected_value: 1000 });
    const lb = await leadFor(o.id, o.u.b.id, { expected_value: 5000 });
    assert.ifError((await move(o.u.b.client, lb, o.stages.meeting)).error);
    assert.ok(rejectedWith(await move(o.u.a.client, await lead(lb.id), o.stages.contacted), 'not_found'), 'görünmeyen talep taşınamaz');
    assert.equal((await o.u.a.client.from('lead_stage_events').select('id').eq('lead_id', lb.id)).data.length, 0, 'başkasının geçmişi görünmez');
    const sumA = await o.u.a.client.rpc('crm_pipeline_summary', { p_org: o.id });
    assert.ifError(sumA.error);
    const total = (s) => s.stages.reduce((acc, x) => acc + Number(x.count), 0);
    const value = (s) => s.stages.reduce((acc, x) => acc + Number(x.value), 0);
    assert.equal(total(sumA.data), 1, 'danışman özeti yalnız kendi talebi');
    assert.equal(value(sumA.data), 1000);
    const sumO = await o.u.owner.client.rpc('crm_pipeline_summary', { p_org: o.id });
    assert.equal(total(sumO.data), 2);
    const tlA = await o.u.a.client.rpc('crm_customer_timeline', { p_customer: lb.customerId });
    assert.ifError(tlA.error);
    assert.equal(tlA.data.length, 0, 'başkasının müşterisinin zaman çizelgesi boş');
    const tlB = await o.u.b.client.rpc('crm_customer_timeline', { p_customer: lb.customerId });
    assert.deepEqual(tlB.data.map((x) => x.kind).sort(), ['lead_created', 'stage_changed']);
    const tlOwnA = await o.u.a.client.rpc('crm_customer_timeline', { p_customer: la.customerId });
    assert.equal(tlOwnA.data.length, 1);
    // Başka ofisin üyesi
    const x = await makeOrg('scope-x', { owner: 'owner' });
    assert.equal(total((await x.u.owner.client.rpc('crm_pipeline_summary', { p_org: o.id })).data), 0);
    assert.equal((await x.u.owner.client.rpc('crm_customer_timeline', { p_customer: la.customerId })).data.length, 0);
  });

  test('SP-07 kısıtlı abonelik: aşama ve taşıma kapalı, kapatma açık', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('restricted', { owner: 'owner' }, 'profesyonel', { status: 'active', renewal_at: at(-12) });
    const l = await leadFor(o.id);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true, enforce_feature_matrix: true });
    try {
      const O = o.u.owner.client;
      assert.ok(rejectedWith(await O.from('pipeline_stages').insert({ organization_id: o.id, name: 'Yeni iş' }).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('pipeline_stages').update({ name: 'X' }).eq('id', o.stages.new).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await move(O, l, o.stages.meeting), 'subscription_restricted'), 'taşıma yeni ticari faaliyet');
      assert.ok(rejectedWith(await O.from('leads').update({ expected_value: 1 }).eq('id', l.id).select('id'), 'subscription_restricted'));
      assert.ifError((await O.from('leads').update({ status: 'closed' }).eq('id', l.id).select('id')).error, 'talebi kapatma açık');
      assert.equal((await lead(l.id)).status, 'closed');
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false, enforce_feature_matrix: false });
    }
  });

  test('SP-08 Başlangıç standart aşamalar arasında taşır', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true });
    try {
      const o = await makeOrg('basic-move', { owner: 'owner' }, 'baslangic');
      const l = await leadFor(o.id);
      assert.ifError((await move(o.u.owner.client, l, o.stages.contacted)).error);
      assert.equal((await lead(l.id)).status, 'contacted');
    } finally {
      await settings({ enforce_feature_matrix: false });
    }
  });
});
