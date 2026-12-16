// G-1 — Görev görünürlüğü: okuma = yazma (supabase/pending/20270308000001_task_scope.sql)
// Okuma politikası (tasks_read) ile yazma fonksiyonları (crm_save_task, crm_set_task_status) AYNI yardımcıyı kullanır:
// müşteriye erişimi kalkan eski sorumlu / oluşturan görevi okuyamaz, değiştiremez, tamamlayamaz, müşteri bağını koparamaz.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('tv');
const { service, save, setStatus, row, canRead, rejectedWith } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let prev;
const S = {}; // kapsam → { o, dis }

// Yazma fonksiyonu görevi "görüyor" mu: geçersiz sürümle çağrı → görünmüyorsa not_found, görünüyorsa version_conflict
// (görünürlük denetimi sürüm denetiminden öncedir; hiçbir satır değişmez)
const writeSees = async (client, id) => {
  const r = await save(client, { id, version: -1, data: { priority: 'high' } });
  assert.ok(r.error, 'geçersiz sürüm her durumda reddedilir');
  if (rejectedWith(r, 'version_conflict')) return true;
  assert.ok(rejectedWith(r, 'not_found'), `beklenmeyen hata: ${r.error.message}`);
  return false;
};
const statusSees = async (client, id) => {
  const r = await setStatus(client, id, -1, 'done');
  assert.ok(r.error);
  if (rejectedWith(r, 'version_conflict')) return true;
  assert.ok(rejectedWith(r, 'not_found'), `beklenmeyen hata: ${r.error.message}`);
  return false;
};
/** Görev: sahip oluşturur, A'ya atar, A'nın müşterisine bağlar */
async function taskFor(o, { creator = o.u.sahip, assignee = o.u.a, customerOwner = o.u.a, withCustomer = true } = {}) {
  const c = withCustomer ? await fx.customerFor(o.id, customerOwner?.id ?? null) : null;
  const data = { organization_id: o.id, title: 'gizli-baslik', notes: 'gizli-not' };
  if (c) Object.assign(data, { customer_id: c.id, lead_id: c.leadId });
  const s = await save(creator.client, { data });
  assert.ifError(s.error);
  const target = assignee ? assignee.id : null;
  if (target !== creator.id) {
    assert.ifError((await save(o.u.sahip.client, { id: s.data.id, version: s.data.version, data: { assigned_to: target } })).error);
  }
  const t = await row(s.data.id);
  assert.equal(t.assigned_to, target);
  assert.equal(t.created_by, creator.id);
  return { id: t.id, c };
}
const assertUntouched = async (id, beforeRow) => {
  const now = await row(id);
  for (const k of ['version', 'status', 'title', 'notes', 'priority', 'customer_id', 'lead_id', 'assigned_to']) assert.equal(now[k], beforeRow[k], k);
};
/** Dört işlem de reddedilir ve satır değişmez */
async function assertLockedOut(client, id) {
  const b = await row(id);
  assert.equal(await canRead(client, id), false, 'okuma');
  assert.ok(rejectedWith(await save(client, { id, version: b.version, data: { title: 'ele-gecirildi', priority: 'high' } }), 'not_found'), 'içerik güncelleme');
  assert.ok(rejectedWith(await setStatus(client, id, b.version, 'done'), 'not_found'), 'tamamlama');
  assert.ok(rejectedWith(await setStatus(client, id, b.version, 'cancelled'), 'not_found'), 'iptal');
  assert.ok(rejectedWith(await save(client, { id, version: b.version, data: { customer_id: null, lead_id: null } }), 'not_found'), 'müşteri bağını koparma');
  await assertUntouched(id, b);
  assert.equal(await canRead(client, id), false, 'bağ koparma denemesinden sonra da okunamaz');
}

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_task_visible', { p_org: null, p_assigned: null, p_created: null, p_customer: null });
  if (probe.error) {
    if (process.env.CI) throw new Error(`CI: görev yetkisi migration'ı (TS) uygulanmamış: ${probe.error.message}`);
    skip = "Görev yetkisi migration'ı (TS) bu veritabanında uygulanmamış (supabase/pending)";
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await fx.settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  for (const scope of ['own', 'own_pool', 'all']) {
    S[scope] = {
      o: await fx.makeOrg(`v-${scope}`, { sahip: 'owner', yonetici: 'admin', a: 'agent', b: 'agent', c: 'agent', k: 'agent' }, scope),
      dis: await fx.makeOrg(`v-${scope}-dis`, { sahip: 'owner', d: 'agent' }, 'all'),
    };
  }
});

after(async () => {
  if (fx.missing || skip) return;
  if (prev) await fx.settings(prev);
  await fx.cleanup();
});

describe('G-1 görev görünürlüğü: okuma = yazma', { concurrency: false }, () => {
  for (const scope of ['own', 'own_pool']) {
    test(`TV-01 [${scope}] eski sorumlu: müşteri devredilince okuyamaz, değiştiremez, tamamlayamaz, bağı koparamaz`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      const g = await taskFor(o);
      // Devirden önce sorumlu her şeyi yapabilir (olumlu)
      assert.equal(await canRead(o.u.a.client, g.id), true);
      const v0 = (await row(g.id)).version;
      assert.ifError((await save(o.u.a.client, { id: g.id, version: v0, data: { priority: 'high' } })).error);
      await fx.reassignCustomer(g.c, o.u.b.id);
      await assertLockedOut(o.u.a.client, g.id);
    });

    test(`TV-02 [${scope}] görevi oluşturan (sorumlu değil): müşteri devredilince dört işlem de reddedilir`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      const g = await taskFor(o, { creator: o.u.k, customerOwner: o.u.k });
      assert.equal(await canRead(o.u.k.client, g.id), true, 'devirden önce oluşturan görür');
      await fx.reassignCustomer(g.c, o.u.b.id);
      await assertLockedOut(o.u.k.client, g.id);
    });

    test(`TV-03 [${scope}] sahip ve yönetici etkilenmez: devirden sonra okur, düzenler, bağı koparır`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      for (const who of [o.u.sahip, o.u.yonetici]) {
        const g = await taskFor(o);
        await fx.reassignCustomer(g.c, o.u.b.id);
        assert.equal(await canRead(who.client, g.id), true);
        let v = (await row(g.id)).version;
        assert.ifError((await save(who.client, { id: g.id, version: v, data: { priority: 'high' } })).error);
        v = (await row(g.id)).version;
        assert.ifError((await save(who.client, { id: g.id, version: v, data: { customer_id: null, lead_id: null } })).error);
        v = (await row(g.id)).version;
        assert.ifError((await setStatus(who.client, g.id, v, 'done')).error);
      }
    });
  }

  test('TV-04 [own] sorumlusuz görev (havuz kapalı): ilgisiz danışman okuyamaz VE yazamaz (koşul NULL iken de reddedilir)', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.own;
    const g = await taskFor(o, { assignee: null, withCustomer: false });
    await assertLockedOut(o.u.c.client, g.id);
    // Oluşturan (sahip) ve yönetici görür
    assert.equal(await canRead(o.u.yonetici.client, g.id), true);
  });

  test('TV-05 [own_pool] sorumlusuz görev: havuzdaki danışman okur ve tamamlar; görünmeyen müşteriye bağlıysa okuyamaz ve yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.own_pool;
    const serbest = await taskFor(o, { assignee: null, withCustomer: false });
    assert.equal(await canRead(o.u.c.client, serbest.id), true);
    assert.ifError((await setStatus(o.u.c.client, serbest.id, (await row(serbest.id)).version, 'done')).error);
    const bagli = await taskFor(o, { assignee: null, customerOwner: o.u.b });
    await assertLockedOut(o.u.c.client, bagli.id);
  });

  test('TV-06 [all] "Tümü" görünürlüğü: eski sorumlu görmeye ve içeriği düzenlemeye devam eder (okuma = yazma, iki yönde)', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.all;
    const g = await taskFor(o);
    await fx.reassignCustomer(g.c, o.u.b.id);
    assert.equal(await canRead(o.u.a.client, g.id), true);
    assert.ifError((await save(o.u.a.client, { id: g.id, version: (await row(g.id)).version, data: { priority: 'high' } })).error);
    assert.equal(await canRead(o.u.c.client, g.id), true, 'ilgisiz danışman da görür');
  });

  test('TV-07 ofisler arası: başka ofisin sahibi ve danışmanı hiçbir kapsamda okuyamaz ve yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o, dis } = S[scope];
      const g = await taskFor(o);
      for (const who of [dis.u.sahip, dis.u.d]) await assertLockedOut(who.client, g.id);
      // Kendi ofisinde görev açarken başka ofisin müşterisine bağlayamaz
      const r = await save(dis.u.sahip.client, { data: { organization_id: dis.id, title: 'x', customer_id: g.c.id } });
      assert.ok(r.error, 'başka ofisin müşterisine bağ kurulamaz');
    }
  });

  test('TV-08 tutarlılık taraması: her kapsam × rol × görev için tablo okuması, crm_save_task ve crm_set_task_status aynı kararı verir', async (t) => {
    if (skip) return t.skip(skip);
    let n = 0;
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o, dis } = S[scope];
      const devredilen = await taskFor(o);
      await fx.reassignCustomer(devredilen.c, o.u.b.id);
      const olusturanin = await taskFor(o, { creator: o.u.k, customerOwner: o.u.k });
      await fx.reassignCustomer(olusturanin.c, o.u.b.id);
      const tasks = [
        (await taskFor(o)).id, // A'nın görevi, A'nın müşterisi
        devredilen.id, // A'nın görevi, müşteri B'ye devredildi
        olusturanin.id, // K oluşturdu, A'da, müşteri B'ye devredildi
        (await taskFor(o, { withCustomer: false })).id, // A'nın müşterisiz görevi
        (await taskFor(o, { assignee: null, withCustomer: false })).id, // sorumlusuz, müşterisiz
        (await taskFor(o, { assignee: null, customerOwner: o.u.b })).id, // sorumlusuz, B'nin müşterisi
        (await taskFor(o, { assignee: o.u.b, customerOwner: o.u.b })).id, // B'nin görevi
      ];
      const roles = { sahip: o.u.sahip, yonetici: o.u.yonetici, a: o.u.a, b: o.u.b, c: o.u.c, k: o.u.k, disSahip: dis.u.sahip, disDanisman: dis.u.d };
      for (const [name, who] of Object.entries(roles)) {
        for (const [i, id] of tasks.entries()) {
          const read = await canRead(who.client, id);
          assert.equal(await writeSees(who.client, id), read, `[${scope}] ${name} görev#${i}: crm_save_task ≠ okuma (${read})`);
          assert.equal(await statusSees(who.client, id), read, `[${scope}] ${name} görev#${i}: crm_set_task_status ≠ okuma (${read})`);
          n += 1;
        }
      }
    }
    assert.equal(n, 3 * 8 * 7);
  });

  test('TV-09 yardımcı: ziyaretçi çalıştıramaz; oturum açmış kullanıcı için NULL dönmez', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.own;
    const r = await o.u.c.client.rpc('crm_task_visible', { p_org: o.id, p_assigned: null, p_created: null, p_customer: null });
    assert.ifError(r.error);
    assert.equal(r.data, false);
    const { createClient } = await import('@supabase/supabase-js');
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const a = await anon.rpc('crm_task_visible', { p_org: o.id, p_assigned: null, p_created: null, p_customer: null });
    assert.ok(a.error, 'ziyaretçi çalıştıramaz');
  });
});
