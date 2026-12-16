// G-2 — Görev sorumlusu: görme ≠ devretme (supabase/pending/20270308000001_task_scope.sql)
// Sorumluyu serbestçe belirlemek yalnız sahip / yöneticidedir. Danışman yeni görevi yalnız kendine açar; mevcut görevde
// sorumluyu değiştiremez (tek istisna: sorumlusuz görevi kendine almak). "Tümü" görünürlüğü devretme hakkı vermez.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { crmFixture } from '../support/crm-fixture.mjs';

const fx = crmFixture('ta');
const { service, save, row, canRead, rejectedWith } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let prev;
const S = {};

/** Sahibin açıp `assignee`ye (null = sorumlusuz) atadığı müşterisiz görev */
async function taskOf(o, assignee) {
  const s = await save(o.u.sahip.client, { data: { organization_id: o.id, title: 'görev', assigned_to: assignee ? assignee.id : null } });
  assert.ifError(s.error);
  return s.data.id;
}
const assign = async (client, id, to) => save(client, { id, version: (await row(id)).version, data: { assigned_to: to } });
async function assertForbidden(r, id, expectedAssignee) {
  assert.ok(rejectedWith(r, 'forbidden_assignment'), `forbidden_assignment bekleniyordu: ${r.error ? r.error.message : 'KABUL EDİLDİ'}`);
  assert.equal((await row(id)).assigned_to, expectedAssignee, 'sorumlu değişmedi');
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
      o: await fx.makeOrg(`a-${scope}`, { sahip: 'owner', yonetici: 'admin', a: 'agent', b: 'agent', c: 'agent' }, scope),
      dis: await fx.makeOrg(`a-${scope}-dis`, { sahip: 'owner', yonetici: 'admin', d: 'agent' }, 'all'),
    };
  }
});

after(async () => {
  if (fx.missing || skip) return;
  if (prev) await fx.settings(prev);
  await fx.cleanup();
});

describe('G-2 görev sorumlusu: görme ≠ devretme', { concurrency: false }, () => {
  test('TA-01 [all] danışman başkasının görevini GÖRÜR ama üçüncü kişiye atayamaz, üstüne alamaz, havuza bırakamaz', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.all;
    const id = await taskOf(o, o.u.a);
    assert.equal(await canRead(o.u.c.client, id), true, 'görme hakkı sürer');
    await assertForbidden(await assign(o.u.c.client, id, o.u.b.id), id, o.u.a.id);
    await assertForbidden(await assign(o.u.c.client, id, o.u.c.id), id, o.u.a.id);
    await assertForbidden(await assign(o.u.c.client, id, null), id, o.u.a.id);
    // Atama denemesi içerik değişikliğiyle birlikte gelirse hiçbir alan yazılmaz
    const b = await row(id);
    await assertForbidden(await save(o.u.c.client, { id, version: b.version, data: { title: 'değişti', assigned_to: o.u.b.id } }), id, o.u.a.id);
    assert.equal((await row(id)).title, b.title);
  });

  for (const scope of ['own', 'own_pool', 'all']) {
    test(`TA-02 [${scope}] danışman kendi görevini başkasına devredemez ve havuza bırakamaz`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      const id = await taskOf(o, o.u.a);
      await assertForbidden(await assign(o.u.a.client, id, o.u.b.id), id, o.u.a.id);
      await assertForbidden(await assign(o.u.a.client, id, null), id, o.u.a.id);
    });

    test(`TA-03 [${scope}] danışman yeni görevi yalnız kendine açar`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      for (const to of [o.u.b.id, o.u.sahip.id, null]) {
        const r = await save(o.u.a.client, { data: { organization_id: o.id, title: 'başkasına', assigned_to: to } });
        assert.ok(rejectedWith(r, 'forbidden_assignment'), `hedef ${to}: ${r.error ? r.error.message : 'KABUL EDİLDİ'}`);
      }
      const varsayilan = await save(o.u.a.client, { data: { organization_id: o.id, title: 'kendime' } });
      assert.ifError(varsayilan.error);
      assert.equal((await row(varsayilan.data.id)).assigned_to, o.u.a.id);
      const acik = await save(o.u.a.client, { data: { organization_id: o.id, title: 'kendime-açık', assigned_to: o.u.a.id } });
      assert.ifError(acik.error);
    });

    test(`TA-04 [${scope}] danışman kendi görevinin içeriğini düzenler (sorumlu alanı aynı değerle gönderilse de)`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      const id = await taskOf(o, o.u.a);
      assert.ifError((await save(o.u.a.client, { id, version: (await row(id)).version, data: { title: 'yeni başlık' } })).error);
      assert.ifError((await save(o.u.a.client, { id, version: (await row(id)).version, data: { priority: 'high', assigned_to: o.u.a.id } })).error);
      const t2 = await row(id);
      assert.equal(t2.title, 'yeni başlık');
      assert.equal(t2.assigned_to, o.u.a.id);
    });

    test(`TA-05 [${scope}] sahip ve yönetici: başkasına atar, devreder, sorumlusuz bırakır`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      for (const who of [o.u.sahip, o.u.yonetici]) {
        const s = await save(who.client, { data: { organization_id: o.id, title: 'yönetici görevi', assigned_to: o.u.a.id } });
        assert.ifError(s.error);
        const id = s.data.id;
        assert.ifError((await assign(who.client, id, o.u.b.id)).error);
        assert.equal((await row(id)).assigned_to, o.u.b.id);
        assert.ifError((await assign(who.client, id, null)).error);
        assert.equal((await row(id)).assigned_to, null);
        assert.ifError((await assign(who.client, id, who.id)).error);
      }
      // Devir geçmişe yazılır
      const id = await taskOf(o, o.u.a);
      assert.ifError((await assign(o.u.yonetici.client, id, o.u.b.id)).error);
      const ev = await service.from('task_events').select('action, changes').eq('task_id', id).order('version', { ascending: false }).limit(1);
      assert.ifError(ev.error);
      assert.deepEqual(ev.data[0].changes.assigned_to, [o.u.a.id, o.u.b.id]);
    });
  }

  for (const scope of ['own_pool', 'all']) {
    test(`TA-06 [${scope}] sorumlusuz görevi danışman KENDİNE alabilir; başkasına atayamaz`, async (t) => {
      if (skip) return t.skip(skip);
      const { o } = S[scope];
      const id = await taskOf(o, null);
      await assertForbidden(await assign(o.u.c.client, id, o.u.b.id), id, null);
      assert.ifError((await assign(o.u.c.client, id, o.u.c.id)).error);
      assert.equal((await row(id)).assigned_to, o.u.c.id);
    });
  }

  test('TA-07 [own] görevi oluşturan danışman, yöneticinin başkasına verdiği görevi geri alamaz', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.own;
    const s = await save(o.u.a.client, { data: { organization_id: o.id, title: 'A açtı' } });
    assert.ifError(s.error);
    assert.ifError((await assign(o.u.yonetici.client, s.data.id, o.u.b.id)).error);
    assert.equal(await canRead(o.u.a.client, s.data.id), true, 'oluşturan görmeye devam eder (müşterisiz görev)');
    await assertForbidden(await assign(o.u.a.client, s.data.id, o.u.a.id), s.data.id, o.u.b.id);
  });

  test('TA-08 ofisler arası: başka ofisin yöneticisi sorumluyu değiştiremez; yönetici ofis dışındaki kişiye atayamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'all']) {
      const { o, dis } = S[scope];
      const id = await taskOf(o, o.u.a);
      for (const who of [dis.u.sahip, dis.u.yonetici, dis.u.d]) {
        const r = await assign(who.client, id, who.id);
        assert.ok(rejectedWith(r, 'not_found'), `başka ofis: ${r.error ? r.error.message : 'KABUL EDİLDİ'}`);
      }
      const out = await assign(o.u.yonetici.client, id, dis.u.d.id);
      assert.ok(out.error, 'ofis üyesi olmayan kişiye atanamaz');
      assert.equal((await row(id)).assigned_to, o.u.a.id);
    }
  });

  test('TA-09 rol değişikliği: yöneticiliği alınan kişi artık atayamaz; yönetici yapılan danışman atayabilir', async (t) => {
    if (skip) return t.skip(skip);
    const o = await fx.makeOrg('a-rol', { sahip: 'owner', y: 'admin', a: 'agent', b: 'agent' }, 'all');
    const id = await taskOf(o, o.u.a);
    assert.ifError((await assign(o.u.y.client, id, o.u.b.id)).error);
    assert.ifError((await service.from('organization_members').update({ role: 'agent' }).eq('organization_id', o.id).eq('user_id', o.u.y.id)).error);
    await assertForbidden(await assign(o.u.y.client, id, o.u.a.id), id, o.u.b.id);
    assert.ifError((await service.from('organization_members').update({ role: 'admin' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    assert.ifError((await assign(o.u.a.client, id, o.u.a.id)).error);
  });
});
