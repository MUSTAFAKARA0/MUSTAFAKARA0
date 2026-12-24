/**
 * TQ — Görev okuma politikası (tasks_read): görünürlük sabitlenir (supabase/pending/20270614000010_task_read_fast.sql).
 * Beklenen kümeler politikanın yazılışına bağlı değildir: task_scope (20270308000001) tanımında da hızlı eşdeğerinde de AYNI
 * sonuç beklenir. Politika uygulanmış olsun olmasın çalışır; yalnız performans için yapılan değişikliğin görünürlüğü
 * değiştirmediğini kanıtlar.
 *
 *   TQ-01  kapsam (own / own_pool / all) × rol × görev türü: her kullanıcının gördüğü küme listedekiyle birebir aynı
 *   TQ-02  aynı küme, yazma yolunun kuralıyla (crm_task_visible) satır satır aynı: iki yazılış ayrışamaz
 *   TQ-03  askıdaki üye ve askıdaki ofis hiçbir görevi görmez
 *   TQ-04  iki adımlı doğrulama isteyen ofis: kodsuz sahip / yönetici görmez, kodla görür; danışman etkilenmez
 *   TQ-05  şifre değişikliği bekleyen oturum hiçbir görevi görmez
 *   TQ-06  yazma: doğrudan ekleme / güncelleme / silme herkese kapalı; fonksiyonlar yalnız görünen görevi değiştirir
 *   TQ-07  görev geçmişi (task_events) yalnız görünen görevin kayıtlarını verir; ziyaretçi hiçbirini okuyamaz
 *   TQ-08  birden çok ofiste üye olan kişi her ofiste o ofisteki rolüyle görür; üyeliği olmayan platform yöneticisi görev görmez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { crmFixture } from '../support/crm-fixture.mjs';
import { freshTotp } from './totp.mjs';

const fx = crmFixture('tq');
const { service, save, setStatus, row, rejectedWith } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
let prev;
const S = {}; // kapsam → { o, dis, g: { ad: görev kimliği } }
const ROLES = { sahip: 'owner', yonetici: 'admin', a: 'agent', b: 'agent', editor: 'editor', izleyici: 'viewer', askida: 'agent' };

const must = async (q) => {
  const r = await q;
  assert.ifError(r.error);
  return r.data;
};
const addTask = async (org, title, v) =>
  (await must(service.from('tasks').insert({ organization_id: org, title, ...v }).select('id').single())).id;

/** Her görev türünden bir tane. a: gözlenen danışman, b: başka danışman */
async function seed(o) {
  const { a, b, editor, izleyici, askida, sahip } = o.u;
  const cust = async (owner) => (await fx.customerFor(o.id, owner?.id ?? null)).id;
  const of = (created, assigned, customer) => ({ created_by: created.id, assigned_to: assigned?.id ?? null, customer_id: customer ?? null });
  const g = {};
  const add = async (name, v) => (g[name] = await addTask(o.id, name, v));
  await add('benim', of(sahip, a, await cust(a)));
  await add('devredilen', of(sahip, a, await cust(b)));
  await add('olusturdugum', of(a, b, await cust(a)));
  await add('olusturdugum_devredilen', of(a, b, await cust(b)));
  await add('musterisiz', of(sahip, a));
  await add('bitmis', { ...of(sahip, a), status: 'done' });
  await add('havuz', of(sahip, null));
  await add('havuz_sahipsiz_musteri', of(sahip, null, await cust(null)));
  await add('havuz_b_musterisi', of(sahip, null, await cust(b)));
  await add('sahipsiz_musteri', of(sahip, a, await cust(null)));
  // Müşteri başka danışmanda ama a'nın açık talebi / yaklaşan randevusu ona bağlı: müşteri görünür; kapanan talep bağ kurmaz
  const [open, closed, appt] = [await cust(b), await cust(b), await cust(b)];
  await must(service.from('leads').insert({ organization_id: o.id, customer_id: open, assigned_to: a.id }));
  await must(service.from('leads').insert({ organization_id: o.id, customer_id: closed, assigned_to: a.id, status: 'closed' }));
  await must(
    service.from('appointments').insert({
      organization_id: o.id,
      customer_id: appt,
      assigned_to: a.id,
      status: 'confirmed',
      scheduled_at: new Date(Date.now() + 864e5).toISOString(),
    }),
  );
  await add('acik_talep_bagi', of(sahip, a, open));
  await add('kapali_talep_bagi', of(sahip, a, closed));
  await add('randevu_bagi', of(sahip, a, appt));
  // Silinen ve anonimleştirilen müşteri: görev durur (iptal edilir); görünürlük müşterinin sorumlusuna bakar
  for (const [name, owner] of [['silinmis', a], ['silinmis_b', b]]) {
    const c = await cust(owner);
    await add(name, of(sahip, a, c));
    await must(service.from('customers').update({ deleted_at: new Date().toISOString() }).eq('id', c));
  }
  const anon = await cust(a);
  await add('anonim', of(sahip, a, anon));
  assert.ifError((await sahip.client.rpc('crm_anonymize_customer', { p_customer: anon })).error);
  await add('b_gorevi', of(sahip, b, await cust(b)));
  await add('editorun', of(editor, b));
  await add('izleyicinin', of(izleyici, b));
  await add('askidakinin', of(sahip, askida));
  // Müşteri bağları beklenen durumda kaldı (silme / anonimleştirme bağı koparmaz)
  for (const n of ['silinmis', 'silinmis_b', 'anonim']) assert.ok((await row(g[n])).customer_id, n);
  return g;
}

/** Kullanıcının okuyabildiği görev adları (tablo okuması; ofis süzgeci yok: başka ofisin görevi de görünürse yakalanır) */
async function sees(client) {
  const names = new Map(Object.entries(S).flatMap(([scope, s]) => Object.entries(s.g).map(([n, id]) => [id, `${scope}:${n}`])));
  const data = await must(client.from('tasks').select('id'));
  return data.map((t) => names.get(t.id) ?? `beklenmeyen:${t.id}`).sort();
}
const in_ = (scope, names) => names.map((n) => `${scope}:${n}`).sort();

// Silme ve anonimleştirme müşterinin sorumlusunu değiştirmez: görev sorumlusuna görünmeye devam eder
const A_OWN = ['benim', 'olusturdugum', 'musterisiz', 'bitmis', 'acik_talep_bagi', 'randevu_bagi', 'silinmis', 'anonim'];
const B_OWN = ['olusturdugum_devredilen', 'b_gorevi', 'editorun', 'izleyicinin'];
const POOL = ['havuz', 'havuz_sahipsiz_musteri'];
const EXPECT = {
  own: { a: A_OWN, b: B_OWN, izleyici: ['izleyicinin'], askida: ['askidakinin'] },
  own_pool: {
    a: [...A_OWN, ...POOL, 'sahipsiz_musteri'],
    b: [...B_OWN, ...POOL, 'havuz_b_musterisi'],
    izleyici: ['izleyicinin', ...POOL],
    askida: ['askidakinin', ...POOL],
  },
};
const expected = (scope, role) => {
  const all = Object.keys(S[scope].g);
  if (role === 'editor') return []; // talep okuma yetkisi yok: oluşturduğu görevi de görmez
  if (scope === 'all' || role === 'sahip' || role === 'yonetici') return in_(scope, all);
  return in_(scope, EXPECT[scope][role]);
};

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_task_visible', { p_org: null, p_assigned: null, p_created: null, p_customer: null });
  if (probe.error) {
    if (process.env.CI) throw new Error(`CI: görev yetkisi migration'ı (task_scope) uygulanmamış: ${probe.error.message}`);
    skip = "Görev yetkisi migration'ı (task_scope) bu veritabanında uygulanmamış (supabase/pending)";
    return;
  }
  prev = await must(service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single());
  await fx.settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  for (const scope of ['own', 'own_pool', 'all']) {
    const o = await fx.makeOrg(`q-${scope}`, ROLES, scope, 'kurumsal');
    S[scope] = { o, dis: await fx.makeOrg(`q-${scope}-dis`, { sahip: 'owner', d: 'agent' }, 'all'), g: {} };
    S[scope].g = await seed(o);
  }
});

after(async () => {
  if (fx.missing || skip) return;
  if (prev) await fx.settings(prev);
  await fx.cleanup();
});

describe('TQ görev okuma politikası: görünürlük', { concurrency: false }, () => {
  test('TQ-01 kapsam × rol × görev türü: görünen küme birebir', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      for (const role of Object.keys(ROLES)) {
        assert.deepEqual(await sees(S[scope].o.u[role].client), expected(scope, role), `[${scope}] ${role}`);
      }
      for (const who of ['sahip', 'd']) assert.deepEqual(await sees(S[scope].dis.u[who].client), [], `[${scope}] başka ofis: ${who}`);
    }
  });

  test('TQ-02 okuma kümesi, yazma yolunun kuralıyla (crm_task_visible) satır satır aynı', async (t) => {
    if (skip) return t.skip(skip);
    let n = 0;
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o, dis, g } = S[scope];
      const people = { ...o.u, disSahip: dis.u.sahip, disDanisman: dis.u.d };
      for (const [name, who] of Object.entries(people)) {
        if (name === 'editor') continue; // kural yetkiyi ayrıca ister (leads.read); TQ-01 boş küme bekler
        const seen = new Set(await sees(who.client));
        for (const [task, id] of Object.entries(g)) {
          const r = await row(id);
          const rule = await must(
            who.client.rpc('crm_task_visible', { p_org: r.organization_id, p_assigned: r.assigned_to, p_created: r.created_by, p_customer: r.customer_id }),
          );
          assert.equal(seen.has(`${scope}:${task}`), rule, `[${scope}] ${name} · ${task}`);
          n += 1;
        }
      }
    }
    assert.equal(n, 3 * 8 * Object.keys(S.own.g).length);
  });

  test('TQ-03 askıdaki üye ve askıdaki ofis: hiçbir görev görünmez; geri açılınca aynı küme', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o } = S[scope];
      const member = (status) =>
        must(service.from('organization_members').update({ status }).eq('organization_id', o.id).eq('user_id', o.u.askida.id));
      await member('disabled');
      assert.deepEqual(await sees(o.u.askida.client), [], `[${scope}] askıdaki üye`);
      await member('active');
      assert.deepEqual(await sees(o.u.askida.client), expected(scope, 'askida'));
      await must(service.from('organizations').update({ status: 'suspended' }).eq('id', o.id));
      for (const role of ['sahip', 'a']) assert.deepEqual(await sees(o.u[role].client), [], `[${scope}] askıdaki ofis: ${role}`);
      await must(service.from('organizations').update({ status: 'active' }).eq('id', o.id));
      for (const role of ['sahip', 'a']) assert.deepEqual(await sees(o.u[role].client), expected(scope, role));
    }
  });

  test('TQ-04 iki adımlı doğrulama isteyen ofis: kodsuz sahip / yönetici görmez, kodla görür; danışman etkilenmez', async (t) => {
    if (skip) return t.skip(skip);
    const { o } = S.own;
    const require = (v) => must(service.from('organizations').update({ require_admin_mfa: v }).eq('id', o.id));
    await require(true);
    try {
      for (const role of ['sahip', 'yonetici']) assert.deepEqual(await sees(o.u[role].client), [], `kodsuz ${role}`);
      assert.deepEqual(await sees(o.u.a.client), expected('own', 'a'));
      const { client } = o.u.yonetici;
      const f = await must(client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'tq' }));
      const { code } = await freshTotp(f.totp.secret);
      await must(client.auth.mfa.challengeAndVerify({ factorId: f.id, code }));
      assert.deepEqual(await sees(client), expected('own', 'yonetici'), 'kodla yönetici');
    } finally {
      await require(false);
    }
  });

  test('TQ-05 şifre değişikliği bekleyen oturum hiçbir görevi görmez; bayrak kalkınca aynı küme', async (t) => {
    if (skip) return t.skip(skip);
    for (const [scope, role] of [['own', 'a'], ['own_pool', 'a'], ['all', 'a'], ['own', 'sahip']]) {
      const who = S[scope].o.u[role];
      const flag = (v) => must(service.from('profiles').update({ password_change_required: v }).eq('id', who.id));
      await flag(true);
      assert.deepEqual(await sees(who.client), [], `[${scope}] ${role}`);
      await flag(false);
      assert.deepEqual(await sees(who.client), expected(scope, role));
    }
  });

  test('TQ-06 yazma: doğrudan tablo yazması kapalı; fonksiyonlar yalnız görünen görevi değiştirir', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o, dis, g } = S[scope];
      for (const who of [o.u.sahip, o.u.a, o.u.izleyici, dis.u.sahip]) {
        const b = await row(g.benim);
        assert.equal((await who.client.from('tasks').insert({ organization_id: o.id, title: 'dogrudan' })).error?.code, '42501', 'ekleme');
        assert.equal((await who.client.from('tasks').update({ title: 'ele' }).eq('id', b.id)).error?.code, '42501', 'güncelleme');
        assert.equal((await who.client.from('tasks').delete().eq('id', b.id)).error?.code, '42501', 'silme');
        assert.deepEqual(await row(b.id), b);
      }
      const seen = new Set(await sees(o.u.a.client));
      for (const name of ['benim', 'devredilen', 'olusturdugum', 'olusturdugum_devredilen', 'musterisiz', 'havuz_b_musterisi', 'acik_talep_bagi', 'kapali_talep_bagi', 'b_gorevi']) {
        const b = await row(g[name]);
        const visible = seen.has(`${scope}:${name}`);
        const edit = await save(o.u.a.client, { id: b.id, version: b.version, data: { priority: 'high' } });
        if (visible) assert.ifError(edit.error);
        else assert.ok(rejectedWith(edit, 'not_found'), `[${scope}] ${name}: düzenleme`);
        const now = await row(b.id);
        assert.equal(now.priority, visible ? 'high' : b.priority, `[${scope}] ${name}`);
        const done = await setStatus(o.u.a.client, b.id, now.version, 'done');
        if (visible) assert.ifError(done.error);
        else assert.ok(rejectedWith(done, 'not_found'), `[${scope}] ${name}: tamamlama`);
        assert.equal((await row(b.id)).status, visible ? 'done' : b.status);
      }
      // Yeni görev: danışman kendine açar ve hemen görür; başka ofis göremez
      const created = await save(o.u.a.client, { data: { organization_id: o.id, title: 'yeni' } });
      assert.ifError(created.error);
      g.yeni = created.data.id;
      assert.ok((await sees(o.u.a.client)).includes(`${scope}:yeni`));
      assert.deepEqual(await sees(dis.u.sahip.client), []);
    }
  });

  test('TQ-07 görev geçmişi görünen görevi izler; ziyaretçi görev ve geçmiş okuyamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const scope of ['own', 'own_pool', 'all']) {
      const { o, dis, g } = S[scope];
      const all = await must(service.from('task_events').select('id, task_id').eq('organization_id', o.id));
      assert.ok(all.length >= 5, 'geçmiş kaydı var');
      for (const role of ['sahip', 'a', 'b', 'editor', 'izleyici']) {
        const tasks = new Set((await sees(o.u[role].client)).map((n) => g[n.split(':')[1]]));
        const got = (await must(o.u[role].client.from('task_events').select('id'))).map((e) => e.id).sort((x, y) => x - y);
        const want = all.filter((e) => tasks.has(e.task_id)).map((e) => e.id).sort((x, y) => x - y);
        assert.deepEqual(got, want, `[${scope}] ${role}`);
      }
      assert.deepEqual(await must(dis.u.d.client.from('task_events').select('id')), []);
    }
    const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    for (const table of ['tasks', 'task_events']) assert.equal((await anon.from(table).select('id')).error?.code, '42501', table);
  });

  test('TQ-08 birden çok ofiste üye olan kişi ve üyeliği olmayan platform yöneticisi', async (t) => {
    if (skip) return t.skip(skip);
    const cok = await fx.makeUser('cok-ofisli');
    const join = (scope, role) =>
      must(service.from('organization_members').insert({ organization_id: S[scope].o.id, user_id: cok.id, role, status: 'active' }));
    // own: danışman (kendi müşterisi, başkasının müşterisi); own_pool: yönetici; all: editör (talep okuma yetkisi yok)
    await join('own', 'agent');
    await join('own_pool', 'admin');
    await join('all', 'editor');
    const { o, g } = S.own;
    const task = async (customerOwner) =>
      addTask(o.id, 'cok', { created_by: o.u.sahip.id, assigned_to: cok.id, customer_id: (await fx.customerFor(o.id, customerOwner)).id });
    g.cok_benim = await task(cok.id);
    g.cok_b_musterisi = await task(o.u.b.id);
    // Bir ofisteki yöneticilik ötekine taşınmaz: own ofisinde yalnız kendi görevi
    const want = [...in_('own', ['cok_benim']), ...in_('own_pool', Object.keys(S.own_pool.g))].sort();
    assert.deepEqual(await sees(cok.client), want);
    for (const [scope, s] of Object.entries(S)) {
      if (scope === 'all') continue; // editör: yetki ayrıca aranır (TQ-02'deki gibi)
      for (const [name, id] of Object.entries(s.g)) {
        const r = await row(id);
        const rule = await must(
          cok.client.rpc('crm_task_visible', { p_org: r.organization_id, p_assigned: r.assigned_to, p_created: r.created_by, p_customer: r.customer_id }),
        );
        assert.equal(want.includes(`${scope}:${name}`), rule, `çok ofisli [${scope}] ${name}`);
      }
    }
    // Bir ofisteki üyelik askıya alınınca yalnız o ofisin görevleri kapanır
    await must(service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', S.own_pool.o.id).eq('user_id', cok.id));
    assert.deepEqual(await sees(cok.client), in_('own', ['cok_benim']));

    // Platform yetkisi (kodla doğrulanmış oturum) ofis görevlerini açmaz
    const platform = await fx.makeUser('platform');
    await must(service.from('profiles').update({ is_super_admin: true }).eq('id', platform.id));
    const f = await must(platform.client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'tq-platform' }));
    const { code } = await freshTotp(f.totp.secret);
    await must(platform.client.auth.mfa.challengeAndVerify({ factorId: f.id, code }));
    assert.equal(await must(platform.client.rpc('is_super_admin')), true, 'platform yetkisi gerçekten açık');
    assert.deepEqual(await sees(platform.client), []);
    assert.deepEqual(await must(platform.client.from('task_events').select('id')), []);
  });
});
