/**
 * SR: sunumdan gelen randevu isteği bildirimi alan danışmana atanır (supabase/pending/20270614000008_presentation_request_assign.sql).
 * Beklenen sonuçlar ELLE belirlenmiştir. Yalnız yerel veritabanı, sentetik veri.
 *
 *   SR-01  müşterinin danışmanı talebi, randevuyu ve müşteriyi görür; başka danışman ve başka ofis görmez; sahip görür; tek bildirim
 *   SR-02  danışman pasifse sunumu oluşturan (müşteriyi görebiliyorsa); o da yoksa / rolü yetmiyorsa "Atanmadı"
 *   SR-03  tekrar eden (eşzamanlı) istek ikinci talep, atama ya da bildirim açmaz
 *   SR-04  yetki genişlemez: forma başka danışmanın müşterisinin telefonu yazılırsa atama yok; kapsam ayarları
 *   SR-05  tek işlem: bildirim yazılamazsa hiçbir satır kalmaz          SR-06  başkasına atanmış talep değişmez
 *   SR-08  müşterisi elinden alınan danışman eski sunumuyla karta dönemez   SR-09  aynı kişinin sonraki isteği de aynı danışmana gider
 *   SR-07  geri alma eski davranışı döndürür; 03 eski talepleri değiştirmez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('NEXT_PUBLIC_SUPABASE_URL yerel değil');
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil');
const missing = !url || !anonKey || !serviceKey || !dbUrl;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'Yerel Supabase anahtarları ya da DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 22 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};
const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Sr-${randomBytes(8).toString('hex')}-7a`;
const hex = (s) => `\\x${createHash('sha256').update(`${RUN}:${s}`).digest('hex')}`;
const users = [];
const orgs = [];
let seq = 0;
let prev;
let O;
let X;
/** Sentetik telefon: yalnız test ofisinin içinde benzersiz olması yeter */
const phone = () => `0555 ${700 + (seq += 1)} 10 10`;

async function user(org, name, role) {
  const email = `sr-${RUN}-${name}@example.test`;
  const made = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(made.error);
  const { id } = made.data.user;
  users.push(id);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org, user_id: id, role, status: 'active' })).error);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id, client };
}
async function office(label, roles) {
  const org = await service
    .from('organizations')
    .insert({ slug: `srtest-${RUN}-${label}`, name: `SR ${label}`, reference_prefix: await freePrefix(service, 'S'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  const { id } = org.data;
  orgs.push(id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: id, display_name: `SR ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: id, plan_id: 'profesyonel', status: 'active' })).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) u[name] = await user(id, `${label}-${name}`, role);
  return { id, u };
}
const scope = async (agent_scope) => assert.ifError((await service.from('crm_settings').update({ agent_scope }).eq('organization_id', O.id)).error);
const member = async (id, patch) => assert.ifError((await service.from('organization_members').update(patch).eq('organization_id', O.id).eq('user_id', id)).error);
/** Müşteri ve sunum doğrudan yazılır: sunumu kimin oluşturduğu ve müşterinin danışmanı test tarafından seçilir */
async function customer(assigned, tel = phone()) {
  const r = await service.from('customers').insert({ organization_id: O.id, full_name: 'SR Müşteri', phone: tel, assigned_to: assigned }).select('id').single();
  assert.ifError(r.error);
  return { id: r.data.id, phone: tel };
}
async function presentation(creator, customerId = null) {
  const token = randomBytes(32).toString('base64url');
  const r = await service.from('collections').insert({ organization_id: O.id, customer_id: customerId, title: 'SR sunum', token, created_by: creator }).select('id').single();
  assert.ifError(r.error);
  return { id: r.data.id, token };
}
const args = (token, over = {}) => ({
  p_token: token, p_visitor: hex(`v${(seq += 1)}`), p_request: randomUUID(), p_property: null, p_full_name: 'SR Ziyaretçi', p_phone: phone(), p_email: null,
  p_message: 'Sentetik istek', p_appointment_at: new Date(Date.now() + 3 * 86_400_000).toISOString(), p_kvkk_consent: true, p_contact: hex(`c${seq}`),
  p_ip_hash: createHash('sha256').update(`${RUN}:ip:${seq}`).digest('hex'), p_user_agent: 'sr-test', ...over,
});
const request = async (token, over) => {
  const r = await service.rpc('present_request_appointment', args(token, over));
  assert.ifError(r.error);
  return r.data;
};
const leadsOf = async (col) => {
  const r = await service.from('leads').select('id, customer_id, assigned_to').eq('organization_id', O.id).eq('details->>collection_id', col.id);
  assert.ifError(r.error);
  return r.data;
};
const sees = async (who, table, id) => {
  const r = await who.client.from(table).select('id').eq('id', id);
  assert.ifError(r.error);
  return r.data.length === 1;
};
const notes = async (userId) => {
  const r = await service.from('notifications').select('kind, entity_id').eq('user_id', userId);
  assert.ifError(r.error);
  return r.data;
};
/** psql içinden çağrı (tek işlemde kurulan ve sonunda geri alınan senaryolar) */
const callSql = (token, over) => {
  const a = args(token, over);
  const lit = (v) => (v === null ? 'null' : typeof v === 'boolean' ? String(v) : `'${v}'`);
  return `public.present_request_appointment(${Object.entries(a).map(([k, v]) => `${k} => ${lit(v)}`).join(', ')})`;
};

before(async () => {
  if (skip) return;
  const ready = await psql("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'present_request_appointment' and prosrc like '%SR: %'");
  if (ready !== '1') {
    if (process.env.CI) throw new Error('CI: bekleyen migration (presentation_request_assign) uygulanmamış');
    skip = 'presentation_request_assign bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, enforce_subscription_policy').eq('id', true).single()).data;
  assert.ifError((await service.from('platform_settings').update({ enforce_feature_matrix: true, enforce_subscription_policy: false }).eq('id', true)).error);
  O = await office('main', { owner: 'owner', a: 'agent', b: 'agent' });
  X = await office('other', { owner: 'owner' });
  await scope('own');
});
after(async () => {
  if (missing) return;
  if (prev) await service.from('platform_settings').update(prev).eq('id', true);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('SR sunumdan randevu isteğinin ataması', () => {
  test('SR-01 müşterinin danışmanı görür; başka danışman ve başka ofis görmez; sahip görür; tek bildirim', async (t) => {
    if (skip) return t.skip(skip);
    const cu = await customer(O.u.a.id);
    const col = await presentation(O.u.owner.id, cu.id);
    const before = (await notes(O.u.a.id)).length;
    assert.deepEqual(await request(col.token, { p_phone: cu.phone }), { status: 'ok', duplicate: false });
    const [lead, ...rest] = await leadsOf(col);
    assert.equal(rest.length, 0);
    assert.equal(lead.customer_id, cu.id);
    assert.equal(lead.assigned_to, O.u.a.id);
    const appt = await service.from('appointments').select('id').eq('lead_id', lead.id).single();
    assert.ifError(appt.error);
    for (const [table, id] of [['leads', lead.id], ['appointments', appt.data.id], ['customers', cu.id]]) {
      assert.equal(await sees(O.u.a, table, id), true, `danışman: ${table}`);
      assert.equal(await sees(O.u.b, table, id), false, `başka danışman: ${table}`);
      assert.equal(await sees(O.u.owner, table, id), true, `sahip: ${table}`);
      assert.equal(await sees(X.u.owner, table, id), false, `başka ofis: ${table}`);
    }
    const mine = await notes(O.u.a.id);
    assert.equal(mine.length, before + 1, 'tek bildirim');
    assert.deepEqual(mine.filter((n) => n.entity_id === col.id || n.entity_id === lead.id), [{ kind: 'collection_appointment', entity_id: col.id }]);
    assert.deepEqual(await notes(O.u.b.id), []);
    // Atama, talebin geçmişine bir kez ve "sistem" adına yazılır
    assert.equal(await psql(`select string_agg(metadata ->> 'action' || ':' || (metadata ->> 'actor'), ',') from public.lead_activities where lead_id = '${lead.id}' and metadata ->> 'event' = 'assignment'`), 'initial:system');
  });

  test('SR-02 danışman pasifse sunumu oluşturan; uygun kişi yoksa ya da rolü yetmiyorsa "Atanmadı"', async (t) => {
    if (skip) return t.skip(skip);
    const cu = await customer(O.u.b.id);
    const col = await presentation(O.u.a.id, cu.id);
    const byOwner = await presentation(O.u.owner.id, cu.id);
    try {
      await member(O.u.b.id, { status: 'disabled' });
      await request(col.token);
      assert.deepEqual((await leadsOf(col)).map((l) => l.assigned_to), [O.u.a.id], 'yedek: sunumu oluşturan, yeni ziyaretçi');
      await request(byOwner.token, { p_phone: cu.phone });
      assert.deepEqual((await leadsOf(byOwner)).map((l) => l.assigned_to), [O.u.owner.id], 'yedek: sunumu oluşturan müşteriyi görüyor');
      // Oluşturan danışman pasif danışmanın müşterisini bugün göremiyor: atama kartı ona açardı
      assert.equal(await sees(O.u.a, 'customers', cu.id), false);
      await request(col.token, { p_phone: cu.phone });
      assert.deepEqual((await leadsOf(col)).filter((l) => l.customer_id === cu.id).map((l) => l.assigned_to), [null]);
      assert.equal(await sees(O.u.a, 'customers', cu.id), false, 'istekten sonra da göremez');
      const none = await presentation(O.u.a.id, cu.id);
      await member(O.u.a.id, { status: 'disabled' });
      await request(none.token, { p_phone: cu.phone });
      assert.deepEqual((await leadsOf(none)).map((l) => l.assigned_to), [null], 'etkin kişi yok');
      const viewer = await presentation(O.u.a.id);
      await member(O.u.a.id, { status: 'active', role: 'viewer' });
      await request(viewer.token);
      assert.deepEqual((await leadsOf(viewer)).map((l) => l.assigned_to), [null], 'rol talep işleyemez');
    } finally {
      await member(O.u.a.id, { status: 'active', role: 'agent' });
      await member(O.u.b.id, { status: 'active' });
    }
  });

  test('SR-03 tekrar eden (eşzamanlı) istek ikinci talep, atama ya da bildirim açmaz', async (t) => {
    if (skip) return t.skip(skip);
    const col = await presentation(O.u.a.id);
    const same = { p_request: randomUUID(), p_phone: phone(), p_contact: hex('ayni') };
    const res = await Promise.all([1, 2, 3, 4].map(() => request(col.token, same)));
    assert.deepEqual(res.map((r) => [r.status, r.duplicate]).sort(), [['ok', false], ['ok', true], ['ok', true], ['ok', true]]);
    assert.deepEqual(await request(col.token, { ...same, p_request: randomUUID() }), { status: 'already_received' });
    const leads = await leadsOf(col);
    assert.deepEqual(leads.map((l) => l.assigned_to), [O.u.a.id]);
    assert.equal((await notes(O.u.a.id)).filter((n) => n.entity_id === col.id || n.entity_id === leads[0].id).length, 1);
  });

  test('SR-04 yetki genişlemez: danışman, forma yazılan telefonla göremediği müşteriye ulaşamaz', async (t) => {
    if (skip) return t.skip(skip);
    const theirs = await customer(O.u.b.id);
    const pool = await customer(null);
    for (const [who, cu] of [['başka danışmanın müşterisi', theirs], ['sahipsiz mevcut müşteri', pool]]) {
      const col = await presentation(O.u.a.id);
      await request(col.token, { p_phone: cu.phone });
      const [lead] = await leadsOf(col);
      assert.equal(lead.customer_id, cu.id, who);
      assert.equal(lead.assigned_to, null, who);
      assert.equal(await sees(O.u.a, 'leads', lead.id), false, who);
      assert.equal(await sees(O.u.a, 'customers', cu.id), false, who);
      assert.equal(await sees(O.u.owner, 'leads', lead.id), true, who);
    }
    // Kendi müşterisinin sunumunda da başka danışmanın müşterisi açılmaz
    const mixed = await presentation(O.u.a.id, (await customer(O.u.a.id)).id);
    await request(mixed.token, { p_phone: theirs.phone });
    assert.equal((await leadsOf(mixed))[0].assigned_to, null);
    // Yeni ziyaretçi: kart bu istekle açılır, atanır
    const fresh = await presentation(O.u.a.id);
    await request(fresh.token);
    const [lead] = await leadsOf(fresh);
    assert.equal(lead.assigned_to, O.u.a.id);
    assert.equal(await sees(O.u.a, 'customers', lead.customer_id), true);
    assert.equal(await sees(O.u.b, 'customers', lead.customer_id), false);
    // Danışmanın zaten görebildiği kapsamda atanır: ortak havuz yalnız sahipsizi, "tümü" herkesinkini açar
    try {
      for (const [mode, cu, expected] of [['own_pool', pool, O.u.a.id], ['own_pool', theirs, null], ['all', theirs, O.u.a.id]]) {
        await scope(mode);
        const col = await presentation(O.u.a.id);
        await request(col.token, { p_phone: cu.phone });
        assert.equal((await leadsOf(col))[0].assigned_to, expected, `${mode}`);
      }
    } finally {
      await scope('own');
    }
  });

  test('SR-05 tek işlem: atama ya da bildirim yazılamazsa hiçbir satır kalmaz', async (t) => {
    if (skip) return t.skip(skip);
    const col = await presentation(O.u.a.id);
    const tel = phone();
    const count = `(select count(*) from public.leads where details ->> 'collection_id' = '${col.id}') || '/' ||
      (select count(*) from public.collection_appointment_requests where collection_id = '${col.id}') || '/' ||
      (select count(*) from public.collection_events where collection_id = '${col.id}') || '/' ||
      (select count(*) from public.customers where organization_id = '${O.id}' and phone = '${tel}') || '/' ||
      (select appt_requests from public.collections where id = '${col.id}')`;
    for (const [table, when] of [['leads', `update of assigned_to on public.leads for each row when (new.organization_id = '${O.id}')`], ['notifications', `insert on public.notifications for each row when (new.entity_id = '${col.id}')`]]) {
      const out = await psql(`begin;
        create function pg_temp.sr_fail() returns trigger language plpgsql as $f$ begin raise exception 'sr_fail'; end; $f$;
        create trigger zzz_sr_fail before ${when} execute function pg_temp.sr_fail();
        do $d$ begin perform ${callSql(col.token, { p_phone: tel })}; raise exception 'hata bekleniyordu';
        exception when others then if sqlerrm <> 'sr_fail' then raise; end if; end $d$;
        select ${count};
        rollback;`);
      assert.equal(out, '0/0/0/0/0', table);
    }
  });

  test('SR-06 başkasına atanmış talep değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const col = await presentation(O.u.a.id);
    const out = await psql(`begin;
      create function pg_temp.sr_take() returns trigger language plpgsql as $f$ begin new.assigned_to := '${O.u.b.id}'; return new; end; $f$;
      create trigger zzz_sr_take before insert on public.leads for each row when (new.organization_id = '${O.id}') execute function pg_temp.sr_take();
      select ${callSql(col.token)} ->> 'status';
      select assigned_to from public.leads where details ->> 'collection_id' = '${col.id}';
      rollback;`);
    assert.deepEqual(out.split('\n'), ['ok', O.u.b.id]);
  });

  test('SR-08 müşterisi elinden alınan danışman eski sunumuyla karta dönemez', async (t) => {
    if (skip) return t.skip(skip);
    const cu = await customer(O.u.a.id);
    const col = await presentation(O.u.a.id, cu.id);
    assert.equal(await sees(O.u.a, 'customers', cu.id), true);
    assert.ifError((await O.u.owner.client.from('customers').update({ assigned_to: null }).eq('id', cu.id)).error);
    assert.equal(await sees(O.u.a, 'customers', cu.id), false);
    await request(col.token, { p_phone: cu.phone });
    const [lead] = await leadsOf(col);
    assert.equal(lead.customer_id, cu.id);
    assert.equal(lead.assigned_to, null);
    assert.equal(await sees(O.u.a, 'customers', cu.id), false);
    assert.equal(await sees(O.u.owner, 'leads', lead.id), true);
  });

  test('SR-09 aynı kişinin sonraki isteği de aynı danışmana gider; talebi kapanmış müşteri yeniden açılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const tel = phone();
    const [first, second, third] = [await presentation(O.u.a.id), await presentation(O.u.a.id), await presentation(O.u.a.id)];
    await request(first.token, { p_phone: tel });
    await request(second.token, { p_phone: tel });
    const [one] = await leadsOf(first);
    const [two] = await leadsOf(second);
    assert.equal(two.customer_id, one.customer_id);
    assert.deepEqual([one.assigned_to, two.assigned_to], [O.u.a.id, O.u.a.id]);
    // Danışmanın bu müşterideki bütün talepleri kapanınca kartı artık görmez; yeni istek de kartı açmaz
    assert.ifError((await service.from('leads').update({ status: 'cancelled' }).in('id', [one.id, two.id])).error);
    assert.equal(await sees(O.u.a, 'customers', one.customer_id), false);
    await request(third.token, { p_phone: tel });
    assert.deepEqual((await leadsOf(third)).map((l) => l.assigned_to), [null]);
  });

  test('SR-07 geri alma eski davranışı döndürür; yeniden uygulama eski talebi değiştirmez', async (t) => {
    if (skip) return t.skip(skip);
    const file = (f) => readFileSync(new URL(`../../supabase/ops/presentation_request_assign/${f}`, import.meta.url), 'utf8').replace(/^(begin|commit);$/gm, '');
    const [old, fresh] = [await presentation(O.u.a.id), await presentation(O.u.a.id)];
    const who = (col) => `select coalesce(assigned_to::text, 'atanmadı') from public.leads where details ->> 'collection_id' = '${col.id}'`;
    const out = await psql(`begin; ${file('05_rollback.sql')}
      select ${callSql(old.token)} ->> 'status'; ${who(old)};
      ${file('03_apply.sql')}
      select ${callSql(fresh.token)} ->> 'status'; ${who(fresh)}; ${who(old)};
      rollback;`);
    assert.deepEqual(out.split('\n'), ['ok', 'atanmadı', 'ok', O.u.a.id, 'atanmadı']);
  });
});
