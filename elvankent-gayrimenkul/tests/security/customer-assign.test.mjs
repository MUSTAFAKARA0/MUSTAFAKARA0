/**
 * P2-F · Müşteri sorumlusu değişikliği tek işlemde (crm_assign_customer; supabase/pending/20270201000001_customer_assign.sql)
 *
 *   CA-01  sahip devreder: müşteri + açık talepler + bekleyen randevular birlikte geçer; kapalı talep / geçmiş randevu kalır;
 *          her geçen talep için devir kaydı (zz_lead_assignment_log) bir kez yazılır
 *   CA-02  eski sürümle düzenleme: beklenen sorumlu artık geçerli değilse assignment_conflict, hiçbir şey değişmez
 *   CA-03  yarıda hata: randevu adımı başarısız olursa müşteri ve talepler de eski sorumluda kalır (tek işlem)
 *   CA-04  eşzamanlı iki devir: biri uygulanır, diğeri assignment_conflict alır; sonuç tutarlı
 *   CA-05  yetkisiz: danışman (own) devredemez (assignment_forbidden); ofis dışı kullanıcıya atanamaz (assignee_not_member)
 *   CA-06  ofisler arası: başka ofisin müşterisi görünmez ve değişmez; ziyaretçi (anon) çağıramaz
 *   CA-07  kısıtlı abonelik: P2-A kuralı korunur — düzenleme kilidi açıkken de devir izinli (ayrılan danışmanın müşterileri
 *          devredilebilsin); devir yine tek işlemde, üç tablo birlikte. Yeni kayıt açılamaz (kilit içerik düzenlemesini kapatır)
 *   CA-08  havuza alma (sorumlu yok) ve havuzdan atama: talepler yalnız önceki sorumludan taşınır
 *   CA-09  olmayan müşteri customer_not_found; 'all' kapsamında danışman devredemez (görme ≠ devretme), fonksiyon doğrudan
 *          güncellemeyle aynı kuralı uygular
 *   CA-10  silinmiş talep, iptal edilmiş randevu ve havuzdaki (sorumlusuz) talepler taşınmaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (CA-03 hata enjeksiyonu psql ile kurulur)');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : !dbUrl ? 'DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psqlSql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 20 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ca-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let prev;
let n = 0;
let phoneSeq = 300;

async function makeUser(label) {
  const email = `ca-${RUN}-${label}-${++n}@example.test`;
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
    .insert({ slug: `catest-${RUN}-${label}`, name: `Devir ${label}`, reference_prefix: await freePrefix(service, 'D'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Devir ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 300 ${String(++phoneSeq).slice(-2)} ${String(phoneSeq).slice(-2)}`;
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

/** Bir müşteri: a'ya atanmış; açık talep, kapalı talep, bekleyen + tamamlanmış randevu, b'ye atanmış başka talep */
async function fixture(o) {
  const c = await customer(o.id, o.u.a.id);
  return {
    c,
    open: await lead(o.id, c, o.u.a.id),
    closed: await lead(o.id, c, o.u.a.id, { status: 'closed' }),
    other: await lead(o.id, c, o.u.b.id),
    pending: await appt(o.id, c, o.u.a.id, { status: 'confirmed' }),
    done: await appt(o.id, c, o.u.a.id, { status: 'completed', scheduled_at: at(-3) }),
  };
}

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_assign_customer', { p_customer: '00000000-0000-0000-0000-000000000000', p_expected: null, p_assignee: null });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P2-F bekleyen migration (customer_assign) uygulanmamış');
    skip = 'crm_assign_customer bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  if (dbUrl) await psqlSql('drop trigger if exists zz_ca_fault on public.appointments; drop function if exists public._ca_fault();').catch(() => {});
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('CA müşteri sorumlusu tek işlemde', () => {
  test('CA-01 sahip devreder: müşteri, açık talep ve bekleyen randevu birlikte; devir kaydı bir kez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('ok', { owner: 'owner', a: 'agent', b: 'agent', c: 'agent' });
    const f = await fixture(o);
    const r = await assign(o.u.owner.client, f.c, o.u.a.id, o.u.c.id);
    assert.ifError(r.error);
    assert.deepEqual(r.data, { leads: 1, appointments: 1 });
    assert.equal(await owner('customers', f.c), o.u.c.id);
    assert.equal(await owner('leads', f.open), o.u.c.id, 'açık talep geçer');
    assert.equal(await owner('leads', f.closed), o.u.a.id, 'kapalı talep kalır');
    assert.equal(await owner('leads', f.other), o.u.b.id, 'başka danışmanın talebi kalır');
    assert.equal(await owner('appointments', f.pending), o.u.c.id, 'bekleyen randevu geçer');
    assert.equal(await owner('appointments', f.done), o.u.a.id, 'geçmiş randevu kalır');
    const log = await transfers(f.open);
    const tr = log.filter((x) => x.metadata.action === 'transfer');
    assert.equal(tr.length, 1, 'devir kaydı bir kez');
    assert.equal(tr[0].metadata.from, o.u.a.id);
    assert.equal(tr[0].metadata.to, o.u.c.id);
    // Eski sorumlu müşteriyi artık görmez (own kapsamı)
    assert.equal(((await o.u.a.client.from('customers').select('id').eq('id', f.c)).data ?? []).length, 0);
  });

  test('CA-02 eski sürüm: beklenen sorumlu değiştiyse conflict, hiçbir şey değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('stale', { owner: 'owner', a: 'agent', b: 'agent', c: 'agent' });
    const f = await fixture(o);
    const r = await assign(o.u.owner.client, f.c, o.u.b.id, o.u.c.id);
    assert.ok(rejectedWith(r, 'assignment_conflict'), errText(r));
    assert.equal(await owner('customers', f.c), o.u.a.id);
    assert.equal(await owner('leads', f.open), o.u.a.id);
    assert.equal(await owner('appointments', f.pending), o.u.a.id);
  });

  test('CA-03 yarıda hata: randevu adımı başarısızsa müşteri ve talep de geri alınır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('fault', { owner: 'owner', a: 'agent', b: 'agent', c: 'agent' });
    const f = await fixture(o);
    // Yalnız bu test ofisinin randevu güncellemesinde hata (yerel veritabanı; after() kaldırır)
    await psqlSql(`create or replace function public._ca_fault() returns trigger language plpgsql as $$
      begin if new.organization_id = '${o.id}' then raise exception 'ca_fault_injected'; end if; return new; end $$;
      create trigger zz_ca_fault before update on public.appointments for each row execute function public._ca_fault();`);
    try {
      const r = await assign(o.u.owner.client, f.c, o.u.a.id, o.u.c.id);
      assert.ok(rejectedWith(r, 'ca_fault_injected'), errText(r));
    } finally {
      await psqlSql('drop trigger if exists zz_ca_fault on public.appointments; drop function if exists public._ca_fault();');
    }
    assert.equal(await owner('customers', f.c), o.u.a.id, 'müşteri eski sorumluda');
    assert.equal(await owner('leads', f.open), o.u.a.id, 'talep eski sorumluda');
    assert.equal(await owner('appointments', f.pending), o.u.a.id, 'randevu eski sorumluda');
    assert.equal((await transfers(f.open)).filter((x) => x.metadata.action === 'transfer').length, 0, 'geri alınan devrin kaydı kalmaz');
  });

  test('CA-04 eşzamanlı iki devir: biri uygulanır, diğeri conflict', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('race', { owner: 'owner', m: 'admin', a: 'agent', b: 'agent', c: 'agent' });
    const f = await fixture(o);
    const [r1, r2] = await Promise.all([assign(o.u.owner.client, f.c, o.u.a.id, o.u.b.id), assign(o.u.m.client, f.c, o.u.a.id, o.u.c.id)]);
    const ok = [r1, r2].filter((r) => !r.error);
    const conflict = [r1, r2].filter((r) => rejectedWith(r, 'assignment_conflict'));
    assert.equal(ok.length, 1, `biri uygulanır (${errText(r1)} | ${errText(r2)})`);
    assert.equal(conflict.length, 1, 'diğeri conflict');
    const winner = await owner('customers', f.c);
    assert.ok([o.u.b.id, o.u.c.id].includes(winner));
    assert.equal(await owner('leads', f.open), winner, 'talep kazananla aynı');
    assert.equal(await owner('appointments', f.pending), winner, 'randevu kazananla aynı');
  });

  test('CA-05 yetkisiz: danışman devredemez; ofis dışı kullanıcıya atanamaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('forbid', { owner: 'owner', a: 'agent', b: 'agent' });
    const f = await fixture(o);
    const byAgent = await assign(o.u.a.client, f.c, o.u.a.id, o.u.b.id);
    assert.ok(rejectedWith(byAgent, 'assignment_forbidden'), errText(byAgent));
    const stranger = await makeUser('stranger');
    const toStranger = await assign(o.u.owner.client, f.c, o.u.a.id, stranger.id);
    assert.ok(rejectedWith(toStranger, 'assignee_not_member'), errText(toStranger));
    assert.equal(await owner('customers', f.c), o.u.a.id);
    assert.equal(await owner('leads', f.open), o.u.a.id);
  });

  test('CA-06 ofisler arası ve ziyaretçi', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('x1', { owner: 'owner', a: 'agent', b: 'agent' });
    const other = await makeOrg('x2', { owner: 'owner', a: 'agent', b: 'agent' });
    const f = await fixture(o);
    const cross = await assign(other.u.owner.client, f.c, o.u.a.id, other.u.a.id);
    assert.ok(rejectedWith(cross, 'customer_not_found'), errText(cross));
    const visitor = await assign(anon, f.c, o.u.a.id, o.u.b.id);
    assert.ok(visitor.error, 'ziyaretçi çağıramaz');
    assert.equal(await owner('customers', f.c), o.u.a.id);
  });

  test('CA-07 kısıtlı abonelik: devir izinli (P2-A kuralı), yine tek işlemde', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('restr', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active', renewal_at: at(-12) });
    const f = await fixture(o);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      const r = await assign(o.u.owner.client, f.c, o.u.a.id, o.u.b.id);
      assert.ifError(r.error);
      assert.equal(await owner('customers', f.c), o.u.b.id);
      assert.equal(await owner('leads', f.open), o.u.b.id);
      assert.equal(await owner('appointments', f.pending), o.u.b.id);
      // Kilit içerik düzenlemesini kapatmaya devam eder
      const edit = await o.u.owner.client.from('customers').update({ full_name: 'Değişti' }).eq('id', f.c).select('id');
      assert.ok(rejectedWith(edit, 'subscription_restricted'), errText(edit));
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('CA-08 havuza alma ve havuzdan atama', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('pool', { owner: 'owner', a: 'agent', b: 'agent' });
    const f = await fixture(o);
    const toPool = await assign(o.u.owner.client, f.c, o.u.a.id, null);
    assert.ifError(toPool.error);
    assert.equal(await owner('customers', f.c), null);
    assert.equal(await owner('leads', f.open), null, 'açık talep havuza');
    assert.equal(await owner('leads', f.other), o.u.b.id, 'başkasının talebi kalır');
    const fromPool = await assign(o.u.owner.client, f.c, null, o.u.b.id);
    assert.ifError(fromPool.error);
    assert.deepEqual(fromPool.data, { leads: 0, appointments: 0 }, 'havuzdan atamada önceki sorumlu yok: talep taşınmaz');
    assert.equal(await owner('customers', f.c), o.u.b.id);
  });

  test('CA-09 olmayan müşteri; kural doğrudan güncellemeyle aynı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('nf', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active' }, 'all');
    const none = await assign(o.u.owner.client, '00000000-0000-0000-0000-000000000001', null, o.u.a.id);
    assert.ok(rejectedWith(none, 'customer_not_found'), errText(none));
    // Görme ≠ devretme (AS, sahip kararı 13.12.2026): 'all' kapsamında danışman başkasının müşterisini görür ama
    // devredemez; fonksiyon doğrudan güncellemeyle aynı kuralı uygular (ne gevşetir ne sıkılaştırır)
    const f = await fixture(o);
    const direct = await o.u.b.client.from('customers').update({ assigned_to: o.u.b.id }).eq('id', f.c).select('id');
    assert.ok(rejectedWith(direct, 'assignment_forbidden'), errText(direct));
    const viaFn = await assign(o.u.b.client, f.c, o.u.a.id, o.u.b.id);
    assert.ok(rejectedWith(viaFn, 'assignment_forbidden'), errText(viaFn));
    assert.equal(await owner('customers', f.c), o.u.a.id);
  });

  test('CA-10 silinmiş talep, iptal edilmiş randevu ve havuzdaki talep taşınmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('keep', { owner: 'owner', a: 'agent', b: 'agent' });
    const f = await fixture(o);
    const deleted = await lead(o.id, f.c, o.u.a.id, { deleted_at: at(-1) });
    const cancelled = await appt(o.id, f.c, o.u.a.id, { status: 'cancelled' });
    const pooled = await lead(o.id, f.c, null);
    const r = await assign(o.u.owner.client, f.c, o.u.a.id, o.u.b.id);
    assert.ifError(r.error);
    assert.equal(await owner('leads', deleted), o.u.a.id, 'silinmiş talep kalır');
    assert.equal(await owner('appointments', cancelled), o.u.a.id, 'iptal randevu kalır');
    assert.equal(await owner('leads', pooled), null, 'havuzdaki talep havuzda kalır (önceki davranış)');
    assert.equal(await owner('leads', f.open), o.u.b.id);
  });
});
