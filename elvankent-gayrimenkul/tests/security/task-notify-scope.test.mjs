// G-6 — Görev bildirimi ve sabah özeti görev görünürlüğüyle aynı kural (supabase/pending/20270322000001_task_notify_scope.sql)
// Müşterisi devredilen ama görevde sorumlu kalan danışman, artık okuyamadığı görev için bildirim satırı ve sabah özeti
// sayısı almaz. Her senaryoda "bildirim / özet sayısı = danışmanın RLS ile okuyabildiği görevler" eşitliği de sınanır.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { crmFixture } from '../support/crm-fixture.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

const fx = crmFixture('tn');
const { service, canRead, rejectedWith } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let prev;
let today;
let yesterday;
const HOUR = 3_600_000;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (iki adımlı doğrulama senaryosu psql ile kurulur)');
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const S = {}; // kapsam → ofis
// Sistem yoluyla atanan geciken + hatırlatmalı görev: atama (tasks_after_write) + iki zamanlı bildirim
const FULL = ['task_assigned', 'task_overdue', 'task_reminder'];

const at0 = (day, hm) => new Date(`${day}T${hm}:00+03:00`).toISOString();
const localDay = async (iso) => (await service.rpc('crm_local_date', { p_at: iso })).data;
/** Görev doğrudan sistem yoluyla eklenir (atama kuralı bu testin konusu değil) */
async function task(o, { assignee, c = null, title = 'gizli-baslik', ...rest }) {
  const row = { organization_id: o.id, title, created_by: o.u.sahip.id, assigned_to: assignee.id, ...rest };
  if (c) Object.assign(row, { customer_id: c.id, lead_id: c.leadId });
  const r = await service.from('tasks').insert(row).select('id').single();
  assert.ifError(r.error);
  return r.data.id;
}
/** Geciken + hatırlatması gelmiş görev: eşitleme iki zamanlı bildirim üretir */
const dueTask = (o, opts) => task(o, { due_at: at0(yesterday, '10:00'), remind_at: new Date(Date.now() - HOUR).toISOString(), ...opts });
const sync = async (client) => {
  const r = await client.rpc('crm_sync_my_notifications');
  assert.ifError(r.error);
  return r.data;
};
/** Kullanıcının kendi okuyabildiği bildirimler (RLS) */
const mine = async (client, taskId) => (await client.from('notifications').select('id, kind, entity_id, read_at').eq('entity_id', taskId)).data ?? [];
/** Sistemin gördüğü satırlar (kullanıcıya ait) */
const stored = async (userId, taskId) => (await service.from('notifications').select('kind').eq('user_id', userId).eq('entity_id', taskId)).data ?? [];
const kinds = (rows) => rows.map((x) => x.kind).sort();

const setPref = (client, org, on) => client.rpc('crm_set_morning_digest', { p_org: org, p_enabled: on });
/** Sabah özeti: kullanıcının bugünkü çalıştırması alınır (bir kez), içerik istenildiği kadar yeniden hesaplanabilir */
const runs = new Map();
async function digest(o, user) {
  const key = `${o.id}:${user.id}`;
  if (!runs.has(key)) {
    assert.ifError((await setPref(user.client, o.id, true)).error);
    const c = await service.rpc('digest_claim', { p_now: at0(today, '07:40'), p_limit: 200 });
    assert.ifError(c.error);
    for (const x of c.data ?? []) runs.set(`${x.organization_id}:${x.user_id}`, x.run_id);
    assert.ok(runs.has(key), 'sabah özeti çalıştırması alınamadı');
  }
  const r = await service.rpc('digest_compose', { p_run: runs.get(key) });
  assert.ifError(r.error);
  return { overdue: r.data.overdue_tasks, today: r.data.today_tasks, prio: r.data.priority_tasks };
}
/** Aynı üç sayı, danışmanın kendi oturumuyla (tasks_read politikası) okuyabildiği görevlerden */
async function visibleCounts(o, user) {
  const r = await user.client.from('tasks').select('id, due_at, all_day, priority').eq('organization_id', o.id).eq('assigned_to', user.id).eq('status', 'open');
  assert.ifError(r.error);
  const start = Date.parse(at0(today, '00:00'));
  const end = start + 24 * HOUR;
  const rows = r.data ?? [];
  return {
    overdue: rows.filter((t) => t.due_at && (t.all_day ? Date.parse(t.due_at) < start : Date.parse(t.due_at) < Date.now())).length,
    today: rows.filter((t) => t.due_at && Date.parse(t.due_at) >= start && Date.parse(t.due_at) < end).length,
    prio: rows.filter((t) => t.priority === 'high').length,
  };
}

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_task_visible', { p_org: null, p_assigned: null, p_created: null, p_customer: null });
  const dg = await service.from('digest_runs').select('id').limit(1);
  if (probe.error || dg.error) {
    if (process.env.CI) throw new Error("CI: görev yetkisi (TS) ya da sabah özeti (CD) migration'ı uygulanmamış");
    skip = "Görev yetkisi (TS) ya da sabah özeti (CD) migration'ı bu veritabanında uygulanmamış (supabase/pending)";
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await fx.settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  await avoidIstanbulMidnight(300_000);
  today = await localDay(new Date().toISOString());
  yesterday = await localDay(new Date(Date.now() - 24 * HOUR).toISOString());
  for (const scope of ['own', 'own_pool', 'all']) {
    S[scope] = await fx.makeOrg(`n-${scope}`, { sahip: 'owner', yonetici: 'admin', a: 'agent', b: 'agent', c: 'agent' }, scope);
  }
});

after(async () => {
  if (fx.missing || skip) return;
  if (prev) await fx.settings(prev);
  await fx.cleanup();
});

describe('G-6 görev bildirimi: görünürlükle aynı kural', { concurrency: false }, () => {
  for (const scope of ['own', 'own_pool']) {
    test(`TN-01 [${scope}] eski sorumlu: müşteri devredilince var olan görev bildirimleri kalkar, yenisi üretilmez`, async (t) => {
      if (skip) return t.skip(skip);
      const o = S[scope];
      const c = await fx.customerFor(o.id, o.u.a.id);
      const id = await dueTask(o, { assignee: o.u.a, c });
      // Devirden önce (olumlu): sorumlu görevi okur; atama ve iki zamanlı bildirimi alır
      const n0 = await sync(o.u.a.client);
      assert.deepEqual(kinds(await mine(o.u.a.client, id)), FULL);
      assert.ok(n0 >= 3);
      await fx.reassignCustomer(c, o.u.b.id);
      assert.equal(await canRead(o.u.a.client, id), false, 'G-1: görev artık okunamaz');
      const n1 = await sync(o.u.a.client);
      assert.deepEqual(await mine(o.u.a.client, id), [], 'danışman görev bildirimini göremez');
      assert.deepEqual(await stored(o.u.a.id, id), [], 'satır veritabanında da kalmaz');
      assert.equal(n1, n0 - 3, 'okunmamış sayı görünmeyen görevi içermez');
      // Yeniden eşitleme bildirimi geri getirmez
      await sync(o.u.a.client);
      assert.deepEqual(await stored(o.u.a.id, id), []);
      // Görev silinmedi, değişmedi
      const row = await fx.row(id);
      assert.equal(row.assigned_to, o.u.a.id);
      assert.equal(row.status, 'open');
    });

    test(`TN-02 [${scope}] başkasının müşterisine bağlı görev danışmana atanmışsa hiçbir görev bildirimi kalmaz`, async (t) => {
      if (skip) return t.skip(skip);
      const o = S[scope];
      const c = await fx.customerFor(o.id, o.u.b.id);
      const id = await dueTask(o, { assignee: o.u.a, c });
      // Atama anında da bildirim üretilmez (TN-16); eşitleme de üretmez
      assert.deepEqual(await stored(o.u.a.id, id), [], 'atama bildirimi üretilmedi');
      assert.equal(await canRead(o.u.a.client, id), false);
      await sync(o.u.a.client);
      assert.deepEqual(await stored(o.u.a.id, id), [], 'eşitlemeden sonra da hiçbir görev bildirimi yok');
    });

    test(`TN-03 [${scope}] erişim geri gelince zamanlı bildirimler yeniden üretilir`, async (t) => {
      if (skip) return t.skip(skip);
      const o = S[scope];
      const c = await fx.customerFor(o.id, o.u.a.id);
      const id = await dueTask(o, { assignee: o.u.a, c });
      await sync(o.u.a.client);
      await fx.reassignCustomer(c, o.u.b.id);
      await sync(o.u.a.client);
      assert.deepEqual(await stored(o.u.a.id, id), []);
      await fx.reassignCustomer(c, o.u.a.id);
      await sync(o.u.a.client);
      // Zamanlı bildirimler yeniden üretilir; bir kerelik atama bildirimi yeniden üretilmez (bilinen, belgelenmiş davranış)
      assert.deepEqual(kinds(await mine(o.u.a.client, id)), ['task_overdue', 'task_reminder']);
    });

    test(`TN-04 [${scope}] görünür görevler etkilenmez: müşterisiz, kendi müşterisi, kendi talebi / randevusu üzerinden bağlı`, async (t) => {
      if (skip) return t.skip(skip);
      const o = S[scope];
      const plain = await dueTask(o, { assignee: o.u.c });
      const own = await dueTask(o, { assignee: o.u.c, c: await fx.customerFor(o.id, o.u.c.id) });
      // Müşteri B'nin; C'nin o müşteride açık talebi var (bağlantı üzerinden görünür)
      const linked = await fx.customerFor(o.id, o.u.b.id);
      assert.ifError((await service.from('leads').insert({ organization_id: o.id, customer_id: linked.id, assigned_to: o.u.c.id })).error);
      const viaLead = await dueTask(o, { assignee: o.u.c, c: linked });
      await sync(o.u.c.client);
      for (const id of [plain, own, viaLead]) {
        assert.equal(await canRead(o.u.c.client, id), true);
        assert.deepEqual(kinds(await mine(o.u.c.client, id)), FULL, id);
      }
    });
  }

  test('TN-05 [own_pool] havuzdaki (sorumlusuz) müşteriye bağlı görev: havuz açıkken bildirim var; [own] havuz kapalıyken yok', async (t) => {
    if (skip) return t.skip(skip);
    for (const [scope, expected] of [
      ['own_pool', FULL],
      ['own', []],
    ]) {
      const o = S[scope];
      const id = await dueTask(o, { assignee: o.u.b, c: await fx.customerFor(o.id, null) });
      await sync(o.u.b.client);
      assert.equal(await canRead(o.u.b.client, id), expected.length > 0, scope);
      assert.deepEqual(kinds(await stored(o.u.b.id, id)), expected, scope);
    }
  });

  test('TN-06 sahip, yönetici ve "Tümü" görünürlüğündeki danışman: başkasının müşterisine bağlı görevde bildirim sürer', async (t) => {
    if (skip) return t.skip(skip);
    for (const [o, who] of [
      [S.own, S.own.u.sahip],
      [S.own, S.own.u.yonetici],
      [S.all, S.all.u.a],
    ]) {
      const c = await fx.customerFor(o.id, o.u.b.id);
      const id = await dueTask(o, { assignee: who, c });
      await sync(who.client);
      await fx.reassignCustomer(c, o.u.c.id);
      await sync(who.client);
      assert.deepEqual(kinds(await mine(who.client, id)), FULL);
    }
  });

  test('TN-07 temizlik yalnız çağıranın görünmeyen GÖREV bildirimlerine dokunur', async (t) => {
    if (skip) return t.skip(skip);
    const o = S.own;
    const c = await fx.customerFor(o.id, o.u.a.id);
    const lost = await dueTask(o, { assignee: o.u.a, c });
    const kept = await dueTask(o, { assignee: o.u.a });
    const others = await dueTask(o, { assignee: o.u.b, c: await fx.customerFor(o.id, o.u.b.id) });
    await sync(o.u.a.client);
    await sync(o.u.b.client);
    // A'ya talep ataması bildirimi (görev bildirimi değil)
    const lead = await fx.customerFor(o.id, null);
    assert.ifError(
      (
        await service
          .from('notifications')
          .insert({ organization_id: o.id, user_id: o.u.a.id, kind: 'lead_assigned', entity_id: lead.leadId, dedupe_key: `lead_assigned:${lead.leadId}:tn07` })
      ).error,
    );
    await fx.reassignCustomer(c, o.u.b.id);
    await sync(o.u.a.client);
    assert.deepEqual(await stored(o.u.a.id, lost), []);
    assert.deepEqual(kinds(await stored(o.u.a.id, kept)), FULL, 'görünür görev bildirimi durur');
    assert.deepEqual(kinds(await stored(o.u.a.id, lead.leadId)), ['lead_assigned'], 'talep bildirimi durur');
    assert.deepEqual(kinds(await stored(o.u.b.id, others)), FULL, 'başka kullanıcının bildirimi durur');
    // B artık müşterinin sahibi ama görevde sorumlu değil: A'nın görevi için B'ye bildirim üretilmez
    await sync(o.u.b.client);
    assert.deepEqual(await stored(o.u.b.id, lost), []);
  });

  test('TN-15 oturum geçici olarak yetkisiz göründüğünde (askıdaki ofis) temizlik hiçbir bildirimi silmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('n-askida', { sahip: 'owner', a: 'agent', b: 'agent' }, 'own');
    const own = await dueTask(o, { assignee: o.u.a, c: await fx.customerFor(o.id, o.u.a.id) });
    const plain = await dueTask(o, { assignee: o.u.a });
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await stored(o.u.a.id, own)), FULL);
    // Ofis askıya alınır: danışmanın okuma kümesi boşalır, müşteri görünürlüğü hesaplanamaz
    assert.ifError((await service.from('organizations').update({ status: 'suspended' }).eq('id', o.id)).error);
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await stored(o.u.a.id, own)), FULL, 'müşteriye bağlı görevin bildirimleri durur');
    assert.deepEqual(kinds(await stored(o.u.a.id, plain)), FULL, 'müşterisiz görevin bildirimleri durur');
    assert.ifError((await service.from('organizations').update({ status: 'active' }).eq('id', o.id)).error);
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await mine(o.u.a.client, own)), FULL, 'ofis yeniden etkin: bildirimler yerinde');
  });

  test('TN-16 görevi göremeyecek danışmana atama: "size görev atandı" bildirimi HİÇ üretilmez (eşitleme beklenmeden)', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool']) {
      const o = S[scope];
      // (a) Sahip panel yoluyla (crm_save_task) B'nin müşterisine bağlı görevi A'ya atar
      const c = await fx.customerFor(o.id, o.u.b.id);
      const s1 = await fx.save(o.u.sahip.client, {
        data: { organization_id: o.id, title: 'gizli-baslik', customer_id: c.id, lead_id: c.leadId, assigned_to: o.u.a.id },
      });
      assert.ifError(s1.error);
      assert.equal(await canRead(o.u.a.client, s1.data.id), false, `${scope}: A görevi okuyamaz`);
      assert.deepEqual(await stored(o.u.a.id, s1.data.id), [], `${scope}: panel yolu — bildirim satırı yok`);
      assert.deepEqual(await mine(o.u.a.client, s1.data.id), [], `${scope}: A doğrudan API ile de satır okuyamaz`);
      // (b) Sistem yolu (doğrudan ekleme)
      const sys = await task(o, { assignee: o.u.a, c });
      assert.deepEqual(await stored(o.u.a.id, sys), [], `${scope}: sistem yolu — bildirim satırı yok`);
      // (c) Sorumlu değişikliği: görev C'den (müşterinin sahibi B değil) A'ya devredilir
      const moved = await task(o, { assignee: o.u.b, c });
      assert.deepEqual(kinds(await stored(o.u.b.id, moved)), ['task_assigned'], `${scope}: müşterinin sahibi B bildirimi alır`);
      assert.ifError((await service.from('tasks').update({ assigned_to: o.u.a.id }).eq('id', moved)).error);
      assert.deepEqual(await stored(o.u.a.id, moved), [], `${scope}: devirde de bildirim yok`);
    }
    // Havuzdaki (sorumlusuz) müşteri: havuz kapalı ofiste danışman göremez → bildirim yok
    const pooled = await task(S.own, { assignee: S.own.u.a, c: await fx.customerFor(S.own.id, null) });
    assert.deepEqual(await stored(S.own.u.a.id, pooled), []);
  });

  test('TN-17 görevi görebilen sorumlu atama bildirimini almaya devam eder (olumlu)', async (t) => {
    if (skip) return t.skip(skip);
    const got = async (uid, id, label) => assert.deepEqual(kinds(await stored(uid, id)), ['task_assigned'], label);
    for (const scope of ['own', 'own_pool']) {
      const o = S[scope];
      await got(o.u.a.id, await task(o, { assignee: o.u.a }), `${scope}: müşterisiz`);
      await got(o.u.a.id, await task(o, { assignee: o.u.a, c: await fx.customerFor(o.id, o.u.a.id) }), `${scope}: kendi müşterisi`);
      const linked = await fx.customerFor(o.id, o.u.b.id);
      assert.ifError((await service.from('leads').insert({ organization_id: o.id, customer_id: linked.id, assigned_to: o.u.a.id })).error);
      await got(o.u.a.id, await task(o, { assignee: o.u.a, c: linked }), `${scope}: açık talebi üzerinden bağlı`);
      // Sahip ve yönetici her görevi görür
      const foreign = await fx.customerFor(o.id, o.u.b.id);
      await got(o.u.yonetici.id, await task(o, { assignee: o.u.yonetici, c: foreign }), `${scope}: yönetici`);
      // Panel yolu: sahip A'ya kendi müşterisine bağlı görev atar
      const own = await fx.customerFor(o.id, o.u.a.id);
      const s1 = await fx.save(o.u.sahip.client, {
        data: { organization_id: o.id, title: 'x', customer_id: own.id, lead_id: own.leadId, assigned_to: o.u.a.id },
      });
      assert.ifError(s1.error);
      await got(o.u.a.id, s1.data.id, `${scope}: panel yolu`);
    }
    await got(
      S.own_pool.u.a.id,
      await task(S.own_pool, { assignee: S.own_pool.u.a, c: await fx.customerFor(S.own_pool.id, null) }),
      'havuz açık: havuzdaki müşteri',
    );
    await got(S.all.u.a.id, await task(S.all, { assignee: S.all.u.a, c: await fx.customerFor(S.all.id, S.all.u.b.id) }), '"Tümü" danışmanı');
    // Kendine atama (panel yolu) eskisi gibi bildirim üretmez
    const self = await fx.save(S.own.u.a.client, { data: { organization_id: S.own.id, title: 'kendime' } });
    assert.ifError(self.error);
    assert.deepEqual(await stored(S.own.u.a.id, self.data.id), []);
  });

  test('TN-18 iki adımlı doğrulaması tamamlanmamış oturum (AAL1): eşitleme hiçbir bildirimi silmez; atama bildirimi yine üretilir', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl) return t.skip('DB_URL tanımlı değil');
    const o = await fx.makeOrg('n-aal1', { sahip: 'owner', a: 'agent', b: 'agent' }, 'own');
    const own = await dueTask(o, { assignee: o.u.a, c: await fx.customerFor(o.id, o.u.a.id) });
    const lostCustomer = await fx.customerFor(o.id, o.u.a.id);
    const lost = await dueTask(o, { assignee: o.u.a, c: lostCustomer });
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await stored(o.u.a.id, own)), FULL);
    // Hesaba doğrulanmış bir doğrulayıcı eklenir; A'nın açık oturumu AAL1'de kalır (kod girilmemiş)
    psql(
      `insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret) values ('${randomUUID()}', '${o.u.a.id}', 'tn18', 'totp', 'verified', now(), now(), 'JBSWY3DPEHPK3PXP');`,
    );
    assert.equal((await o.u.a.client.from('tasks').select('id').eq('organization_id', o.id)).data.length, 0, 'AAL1 oturum görev okuyamaz (ön koşul)');
    await fx.reassignCustomer(lostCustomer, o.u.b.id);
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await stored(o.u.a.id, own)), FULL, 'geçerli bildirimler silinmez');
    assert.deepEqual(kinds(await stored(o.u.a.id, lost)), FULL, 'görünürlük hesaplanamadığı için hiçbir şey silinmez');
    // Atama bildirimi oturuma bağlı değildir: görebileceği göreve atanınca üretilir, göremeyeceğine üretilmez
    const fresh = await task(o, { assignee: o.u.a });
    assert.deepEqual(kinds(await stored(o.u.a.id, fresh)), ['task_assigned']);
    const hidden = await task(o, { assignee: o.u.a, c: await fx.customerFor(o.id, o.u.b.id) });
    assert.deepEqual(await stored(o.u.a.id, hidden), []);
    // Doğrulayıcı kalkınca (oturum yeniden yetkili): yalnız artık görünmeyen görevin bildirimleri silinir
    psql(`delete from auth.mfa_factors where user_id = '${o.u.a.id}';`);
    await sync(o.u.a.client);
    assert.deepEqual(kinds(await stored(o.u.a.id, own)), FULL);
    assert.deepEqual(await stored(o.u.a.id, lost), []);
  });

  test('TN-08 başka ofis: eşitleme başka ofisin görevi için bildirim üretmez, başka ofisin bildirimini silmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = S.own;
    const x = S.own_pool;
    const theirs = await dueTask(x, { assignee: x.u.a });
    await sync(x.u.a.client);
    const before = kinds(await stored(x.u.a.id, theirs));
    await sync(o.u.a.client);
    await sync(o.u.sahip.client);
    assert.deepEqual(await stored(o.u.a.id, theirs), []);
    assert.deepEqual(await stored(o.u.sahip.id, theirs), []);
    assert.deepEqual(kinds(await stored(x.u.a.id, theirs)), before);
  });
});

describe('G-6 sabah özeti: görev sayıları görünürlükle aynı kural', { concurrency: false }, () => {
  for (const scope of ['own', 'own_pool']) {
    test(`TN-09 [${scope}] müşteri devredilince üç görev sayısı da düşer; sayılar danışmanın okuyabildiği görevlerle aynıdır`, async (t) => {
      if (skip) return t.skip(skip);
      const o = await fx.makeOrg(`d-${scope}`, { sahip: 'owner', a: 'agent', b: 'agent' }, scope);
      const c = await fx.customerFor(o.id, o.u.a.id);
      // Görünür kalacaklar: müşterisiz geciken; kendi müşterisine bağlı bugünkü (öncelikli)
      await task(o, { assignee: o.u.a, due_at: at0(yesterday, '10:00') });
      await task(o, { assignee: o.u.a, c: await fx.customerFor(o.id, o.u.a.id), due_at: at0(today, '09:00'), all_day: true, priority: 'high' });
      // Devredilecek müşteriye bağlı üç görev: geciken, bugünkü, öncelikli
      await task(o, { assignee: o.u.a, c, due_at: at0(yesterday, '11:00') });
      await task(o, { assignee: o.u.a, c, due_at: at0(today, '12:00'), all_day: true });
      await task(o, { assignee: o.u.a, c, priority: 'high' });
      const d0 = await digest(o, o.u.a);
      assert.deepEqual(d0, { overdue: 2, today: 2, prio: 2 }, 'devirden önce hepsi sayılır');
      assert.deepEqual(d0, await visibleCounts(o, o.u.a));
      await fx.reassignCustomer(c, o.u.b.id);
      const d1 = await digest(o, o.u.a);
      assert.deepEqual(d1, { overdue: 1, today: 1, prio: 1 }, 'devredilen müşterinin görevleri sayılmaz');
      assert.deepEqual(d1, await visibleCounts(o, o.u.a), 'özet = okuyabildiği görevler');
      // Yeni sahibi B görevde sorumlu değil: B'nin özeti değişmez
      assert.deepEqual(await digest(o, o.u.b), { overdue: 0, today: 0, prio: 0 });
    });
  }

  test('TN-10 bağlantı ve havuz: açık talep / etkin randevu üzerinden bağlı müşteri sayılır; kapalı talep sayılmaz; havuz yalnız açıkken', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool']) {
      const o = await fx.makeOrg(`l-${scope}`, { sahip: 'owner', a: 'agent', b: 'agent' }, scope);
      const lead = await fx.customerFor(o.id, o.u.b.id);
      assert.ifError((await service.from('leads').insert({ organization_id: o.id, customer_id: lead.id, assigned_to: o.u.a.id })).error);
      const appt = await fx.customerFor(o.id, o.u.b.id);
      assert.ifError(
        (
          await service
            .from('appointments')
            .insert({ organization_id: o.id, customer_id: appt.id, assigned_to: o.u.a.id, scheduled_at: at0(today, '15:00'), status: 'confirmed' })
        ).error,
      );
      const closed = await fx.customerFor(o.id, o.u.b.id);
      assert.ifError((await service.from('leads').insert({ organization_id: o.id, customer_id: closed.id, assigned_to: o.u.a.id, status: 'closed' })).error);
      const pool = await fx.customerFor(o.id, null);
      for (const c of [lead, appt, closed, pool]) await task(o, { assignee: o.u.a, c, priority: 'high' });
      const d = await digest(o, o.u.a);
      assert.equal(d.prio, scope === 'own_pool' ? 3 : 2, scope);
      assert.deepEqual(d, await visibleCounts(o, o.u.a), scope);
    }
  });

  test('TN-11 sahip, yönetici ve "Tümü" danışmanı: başkasının müşterisine bağlı görevler sayılmaya devam eder', async (t) => {
    if (skip) return t.skip(skip);
    for (const [scope, role] of [
      ['own', 'sahip'],
      ['own', 'yonetici'],
      ['all', 'a'],
    ]) {
      const o = await fx.makeOrg(`m-${scope}-${role}`, { sahip: 'owner', yonetici: 'admin', a: 'agent', b: 'agent' }, scope);
      const who = o.u[role];
      await task(o, { assignee: who, c: await fx.customerFor(o.id, o.u.b.id), due_at: at0(yesterday, '10:00'), priority: 'high' });
      const d = await digest(o, who);
      assert.deepEqual(d, { overdue: 1, today: 0, prio: 1 }, `${scope}/${role}`);
      assert.deepEqual(d, await visibleCounts(o, who), `${scope}/${role}`);
    }
  });

  test('TN-12 başka ofisin müşterisi: görev başka ofisin müşterisine işaret etse bile sayılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('x-own', { sahip: 'owner', a: 'agent' }, 'own');
    const x = await fx.makeOrg('x-dis', { sahip: 'owner', d: 'agent' }, 'own');
    // Aynı kullanıcı iki ofiste üye: dış ofiste müşterinin sahibi
    assert.ifError((await service.from('organization_members').insert({ organization_id: x.id, user_id: o.u.a.id, role: 'agent', status: 'active' })).error);
    const foreign = await fx.customerFor(x.id, o.u.a.id);
    const r = await service.rpc('digest_task_visible', { p_org: o.id, p_customer: foreign.id, p_user: o.u.a.id, p_all: false, p_pool: true });
    // Yardımcı istemciye kapalıdır (aşağıda TN-13); kural doğrudan veritabanı sahibinin bağlantısıyla sınanamadığı için
    // davranış özet üzerinden doğrulanır: başka ofisin müşterisine bağlı görev eklenemez (tasks_guard) ya da sayılmaz.
    assert.ok(r.error, 'yardımcı service_role ile de çağrılamaz');
    const ins = await service
      .from('tasks')
      .insert({ organization_id: o.id, title: 'x', created_by: o.u.sahip.id, assigned_to: o.u.a.id, customer_id: foreign.id, priority: 'high' });
    const d = await digest(o, o.u.a);
    assert.equal(d.prio, 0, ins.error ? 'görev eklenemedi (tasks_guard)' : 'başka ofisin müşterisi sayılmaz');
  });

  test('TN-13 yardımcı fonksiyon istemciye kapalı; sabah özeti fonksiyonu yalnız sunucuda', async (t) => {
    if (skip) return t.skip(skip);
    const o = S.own;
    const args = { p_org: o.id, p_customer: null, p_user: o.u.a.id, p_all: true, p_pool: true };
    for (const client of [o.u.a.client, o.u.sahip.client, service]) {
      const r = await client.rpc('digest_task_visible', args);
      assert.ok(r.error, 'digest_task_visible çağrılamaz');
      assert.ok(rejectedWith(r, 'permission denied|42501|PGRST202|not find'), fx.errText(r));
    }
    const c = await o.u.a.client.rpc('digest_compose', { p_run: 1 });
    assert.ok(c.error, 'digest_compose istemciye kapalı');
  });
  test('TN-14 crm_visible_customer_ids = crm_customer_visible (küme hâli tekil kuralla aynı sonucu verir); ziyaretçiye kapalı', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      const o = S[scope];
      const all = (await service.from('customers').select('id').eq('organization_id', o.id)).data.map((c) => c.id);
      // Başka ofisin müşterileri de sorulur: hiçbiri dönmemeli
      const foreign = (await service.from('customers').select('id').neq('organization_id', o.id).limit(20)).data.map((c) => c.id);
      assert.ok(all.length >= 1, `${scope}: karşılaştırılacak müşteri var`);
      for (const who of [o.u.a, o.u.b, o.u.c, o.u.sahip, o.u.yonetici]) {
        const set = await who.client.rpc('crm_visible_customer_ids', { p_ids: [...all, ...foreign] });
        assert.ifError(set.error);
        const single = [];
        for (const id of all) if ((await who.client.rpc('crm_customer_visible', { p_customer: id })).data === true) single.push(id);
        assert.deepEqual([...set.data].sort(), single.sort(), `${scope}: küme = tekil`);
        // RLS ile okunabilen müşterilerle de aynı
        const rls = (await who.client.from('customers').select('id').eq('organization_id', o.id)).data.map((c) => c.id);
        assert.deepEqual([...set.data].sort(), rls.sort(), `${scope}: küme = okunabilen müşteriler`);
      }
    }
    const anon = (await import('@supabase/supabase-js')).createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      auth: { persistSession: false },
    });
    assert.ok((await anon.rpc('crm_visible_customer_ids', { p_ids: [] })).error, 'ziyaretçi çalıştıramaz');
  });
});
