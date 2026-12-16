// Görev / üyelik güvenlik testleri için ortak kurulum: yalnız YEREL Supabase, yalnız sentetik ofis ve kullanıcılar.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from './org-prefix.mjs';

export function crmFixture(tag) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
    throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; bu testler yalnızca yerel Supabase ile çalışır`);
  }
  const missing = !url || !anonKey || !serviceKey;
  const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const service = missing ? null : createClient(url, serviceKey, opts);
  const run = randomBytes(3).toString('hex');
  const password = `Fx-${randomBytes(8).toString('hex')}-7a`;
  const users = [];
  const orgs = [];
  let n = 0;
  let phoneSeq = 700;

  async function makeUser(label) {
    const email = `${tag}-${run}-${label}-${++n}@example.test`;
    const { data, error } = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.ifError(error);
    users.push(data.user.id);
    const client = createClient(url, anonKey, opts);
    assert.ifError((await client.auth.signInWithPassword({ email, password })).error);
    return { id: data.user.id, client };
  }

  /** roles: { ad: 'owner' | 'admin' | 'agent' | … } → { id, u: { ad: { id, client } } } */
  async function makeOrg(label, roles, scope = 'own', plan = 'profesyonel') {
    const org = await service
      .from('organizations')
      .insert({ slug: `${tag}test-${run}-${label.replaceAll('_', '-')}`, name: `Deneme ${label}`, reference_prefix: await freePrefix(service, 'G'), status: 'active' })
      .select('id')
      .single();
    assert.ifError(org.error);
    orgs.push(org.data.id);
    assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Deneme ${label}` })).error);
    assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
    assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
    const u = {};
    for (const [name, role] of Object.entries(roles)) {
      u[name] = await makeUser(`${label}-${name}`);
      assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
    }
    return { id: org.data.id, u };
  }

  const phone = () => `0555 300 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
  async function customerFor(org, assigned = null) {
    const c = await service
      .from('customers')
      .insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone(), assigned_to: assigned })
      .select('id')
      .single();
    assert.ifError(c.error);
    const l = await service.from('leads').insert({ organization_id: org, customer_id: c.data.id, assigned_to: assigned }).select('id').single();
    assert.ifError(l.error);
    return { id: c.data.id, leadId: l.data.id };
  }
  /** Müşteriyi ve talebini başka danışmana devreder (sistem yolu) */
  async function reassignCustomer(c, to) {
    assert.ifError((await service.from('customers').update({ assigned_to: to }).eq('id', c.id)).error);
    assert.ifError((await service.from('leads').update({ assigned_to: to }).eq('id', c.leadId)).error);
  }

  const save = (client, { id = null, version = null, request = null, data }) =>
    client.rpc('crm_save_task', { p_id: id, p_version: version, p_request: request, p_data: data });
  const setStatus = (client, id, version, status) => client.rpc('crm_set_task_status', { p_id: id, p_version: version, p_status: status });
  const row = async (id) => (await service.from('tasks').select('*').eq('id', id).maybeSingle()).data;
  const canRead = async (client, id) => ((await client.from('tasks').select('id, title').eq('id', id)).data ?? []).length === 1;
  const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
  const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
  const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

  async function cleanup() {
    for (const id of orgs) await service.from('organizations').delete().eq('id', id);
    for (const id of users) await service.auth.admin.deleteUser(id);
  }

  return { missing, service, makeUser, makeOrg, customerFor, reassignCustomer, save, setStatus, row, canRead, errText, rejectedWith, settings, cleanup };
}
