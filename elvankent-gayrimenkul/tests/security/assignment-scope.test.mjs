/**
 * Atama yetkisi: görme ≠ devretme (supabase/pending/20270215000001_assignment_scope.sql)
 *
 *   AS-01  "Tümü" kapsamında danışman başkasının müşterisini, talebini, randevusunu devredemez (doğrudan API) — ama görür
 *   AS-02  "Tümü" danışmanı crm_assign_customer ile de devredemez; hiçbir şey değişmez
 *   AS-03  danışman kendi kaydını havuza bırakamaz
 *   AS-04  yeni kayıt: başkasına atanamaz; sorumlusuz açılırsa açan danışmana atanır
 *   AS-05  havuzdan üstlenme korunur: "Tümü" danışmanı sorumlusuz kaydı KENDİNE alabilir, başkasına veremez
 *   AS-06  sahip ve yönetici devreder (doğrudan ve crm_assign_customer); P2-E devir kaydı yazılır
 *   AS-07  own / own_pool değişmedi: danışman devredemez; own_pool'da crm_claim_lead çalışır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; müşteri devri testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `As-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let prev;
let n = 0;
let phoneSeq = 300;

async function makeUser(label) {
  const email = `as-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, sub = { status: 'active' }, scope = 'own') {
  const org = await service
    .from('organizations')
    .insert({ slug: `astest-${RUN}-${label}`, name: `Atama ${label}`, reference_prefix: await freePrefix(service, 'A'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Atama ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 301 ${String(++phoneSeq).slice(-2)} ${String(phoneSeq).slice(-2)}`;
const customer = async (org, assigned) => {
  const r = await service
    .from('customers')
    .insert({ organization_id: org, full_name: `Devir ${++n}`, phone: phone(), assigned_to: assigned })
    .select('id')
    .single();
  assert.ifError(r.error);
  return r.data.id;
};
const lead = async (org, customerId, assigned, extra = {}) => {
  const r = await service
    .from('leads')
    .insert({ organization_id: org, customer_id: customerId, assigned_to: assigned, ...extra })
    .select('id')
    .single();
  assert.ifError(r.error);
  return r.data.id;
};
const appt = async (org, customerId, assigned, extra = {}) => {
  const r = await service
    .from('appointments')
    .insert({ organization_id: org, customer_id: customerId, assigned_to: assigned, scheduled_at: at(3), ...extra })
    .select('id')
    .single();
  assert.ifError(r.error);
  return r.data.id;
};
const owner = async (table, id) => (await service.from(table).select('assigned_to').eq('id', id).single()).data?.assigned_to ?? null;
const assign = (client, c, expected, to) => client.rpc('crm_assign_customer', { p_customer: c, p_expected: expected, p_assignee: to });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const transfers = async (leadId) =>
  ((await service.from('lead_activities').select('metadata').eq('lead_id', leadId).eq('kind', 'system')).data ?? []).filter(
    (x) => x.metadata?.event === 'assignment',
  );
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

const sees = async (client, table, id) => ((await client.from(table).select('id').eq('id', id)).data ?? []).length === 1;

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_manager_org_ids');
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: bekleyen migration (assignment_scope) uygulanmamış');
    skip = 'crm_manager_org_ids bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('AS görme ≠ devretme', () => {
  test('AS-01 Tümü: danışman başkasının kaydını görür ama devredemez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all1', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const c = await customer(o.id, o.u.a.id);
    const l = await lead(o.id, c, o.u.a.id);
    const ap = await appt(o.id, c, o.u.a.id, { status: 'confirmed' });
    assert.ok(await sees(o.u.b.client, 'customers', c), 'Tümü: görür');
    assert.ok(await sees(o.u.b.client, 'leads', l), 'Tümü: talebi görür');
    for (const [table, id] of [
      ['customers', c],
      ['leads', l],
      ['appointments', ap],
    ]) {
      const r = await o.u.b.client.from(table).update({ assigned_to: o.u.b.id }).eq('id', id).select('id');
      assert.ok(rejectedWith(r, 'assignment_forbidden'), `${table}: ${errText(r)}`);
      assert.equal(await owner(table, id), o.u.a.id, `${table} değişmedi`);
    }
  });

  test('AS-02 Tümü: crm_assign_customer ile de devredemez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all2', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const c = await customer(o.id, o.u.a.id);
    const l = await lead(o.id, c, o.u.a.id);
    const r = await assign(o.u.b.client, c, o.u.a.id, o.u.b.id);
    assert.ok(r.error, 'reddedilir');
    assert.match(errText(r), /assignment_forbidden|forbidden/);
    assert.equal(await owner('customers', c), o.u.a.id);
    assert.equal(await owner('leads', l), o.u.a.id);
  });

  test('AS-03 danışman kendi kaydını havuza bırakamaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all3', { owner: 'owner', a: 'agent' }, { status: 'active' }, 'all');
    const c = await customer(o.id, o.u.a.id);
    const r = await o.u.a.client.from('customers').update({ assigned_to: null }).eq('id', c).select('id');
    assert.ok(rejectedWith(r, 'assignment_forbidden'), errText(r));
    assert.equal(await owner('customers', c), o.u.a.id);
  });

  test('AS-04 yeni kayıt başkasına atanamaz; sorumlusuz açılırsa açana atanır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all4', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const bad = await o.u.a.client
      .from('customers')
      .insert({ organization_id: o.id, full_name: 'Atama Yeni', phone: phone(), assigned_to: o.u.b.id })
      .select('id');
    assert.ok(rejectedWith(bad, 'assignment_forbidden'), errText(bad));
    const ok = await o.u.a.client
      .from('customers')
      .insert({ organization_id: o.id, full_name: 'Atama Yeni 2', phone: phone() })
      .select('id, assigned_to')
      .single();
    assert.ifError(ok.error);
    assert.equal(ok.data.assigned_to, o.u.a.id);
  });

  test('AS-05 havuzdan üstlenme korunur: sorumlusuz kaydı kendine alır, başkasına veremez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all5', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const c = await customer(o.id, null);
    const l = await lead(o.id, c, null);
    const other = await o.u.a.client.from('leads').update({ assigned_to: o.u.b.id }).eq('id', l).select('id');
    assert.ok(rejectedWith(other, 'assignment_forbidden'), 'havuzdaki kaydı başkasına veremez');
    const self = await o.u.a.client.from('leads').update({ assigned_to: o.u.a.id }).eq('id', l).select('id');
    assert.ifError(self.error);
    assert.equal(self.data.length, 1);
    assert.equal(await owner('leads', l), o.u.a.id);
    const selfC = await o.u.a.client.from('customers').update({ assigned_to: o.u.a.id }).eq('id', c).select('id');
    assert.ifError(selfC.error);
  });

  test('AS-06 sahip ve yönetici devreder; devir kaydı yazılır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('all6', { owner: 'owner', m: 'admin', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const c = await customer(o.id, o.u.a.id);
    const l = await lead(o.id, c, o.u.a.id);
    const r = await assign(o.u.m.client, c, o.u.a.id, o.u.b.id);
    assert.ifError(r.error);
    assert.equal(await owner('leads', l), o.u.b.id);
    const direct = await o.u.owner.client.from('leads').update({ assigned_to: o.u.a.id }).eq('id', l).select('id');
    assert.ifError(direct.error);
    assert.equal((await transfers(l)).filter((x) => x.metadata.action === 'transfer').length, 2, 'iki devir kaydı');
  });

  test('AS-07 own / own_pool değişmedi', async (t) => {
    if (skip) return t.skip(skip);
    const own = await makeOrg('own7', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'own');
    const c = await customer(own.id, own.u.a.id);
    assert.ok(rejectedWith(await own.u.a.client.from('customers').update({ assigned_to: own.u.b.id }).eq('id', c).select('id'), 'assignment_forbidden'));
    const pool = await makeOrg('pool7', { owner: 'owner', a: 'agent' }, { status: 'active' }, 'own_pool');
    const pc = await customer(pool.id, null);
    const pl = await lead(pool.id, pc, null);
    assert.ifError((await pool.u.a.client.rpc('crm_claim_lead', { p_lead: pl })).error);
    assert.equal(await owner('leads', pl), pool.u.a.id);
  });
});
