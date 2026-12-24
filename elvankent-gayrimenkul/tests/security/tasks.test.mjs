/**
 * P2-C1 · Görevler ve uygulama içi bildirimler — veritabanı güvenlik ve bütünlük testleri (yalnız yerel Supabase, sentetik veri).
 *
 *   TK-01  oluştur / düzenle / tamamla / yeniden aç; geçmiş yalnız yapısal değer (başlık ve not metni geçmişe yazılmaz); sürüm
 *   TK-02  doğrulama: boş başlık, bilinmeyen alan, geçersiz tarih, tüm gün (yerel gün başına sabitlenir), talep–müşteri uyuşmazlığı
 *   TK-03  kiracı izolasyonu: başka ofisin müşterisi / talebi / ilanı / randevusu / üyesi; doğrudan tablo yazımı yok; anon okuyamaz
 *   TK-04  P2-A görünürlüğü ('own'): danışman yalnız kendi / kendi oluşturduğu görevi görür; başkasına atayamaz; rol değişince
 *          erişim hemen değişir; üyelikten çıkan göremez
 *   TK-05  paket: Başlangıç görev okuyamaz / yazamaz (API dahil); Profesyonel ve Kurumsal açık; süresi biten paket okur, yazamaz
 *   TK-06  abonelik: kısıtlıda yeni görev, düzenleme ve yeniden açma kapalı; tamamlama ve iptal açık
 *   TK-07  eşzamanlılık ve tekrar: aynı istek kimliği tek kayıt; eski sürümle güncelleme ve durum değişikliği reddedilir
 *   TK-08  bildirim: atama bildirimi (kendine atamada yok), hatırlatma / bugün / gecikme tekil; okundu yalnız kendi; başkasının
 *          bildirimi görünmez; paket kapalıysa görev bildirimi görünmez; görev silinince bildirim silinir
 *   TK-09  saat dilimi: Europe/Istanbul gün sınırı (UTC 21:30 = yerel 00:30 ertesi gün); tüm gün görev gün boyunca gecikmiş sayılmaz
 *   TK-10  devir (P2-A crm_transfer_ownership), birleştirme, anonimleştirme, kalıcı silme
 *   TK-11  inceleme düzeltmeleri: müşteri erişimi kalkan danışman görev metnini göremez; silinen müşterinin açık görevi iptal;
 *          kısıtlı ofiste görev bağlı talep silinebilir; gecikme bildirimi görev başına bir kez (son tarih damgası); talep ataması
 *          bildirimi saatte bir; aynı istek kimliği farklı kullanıcıda çakışmaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; görev testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Tk-${randomBytes(8).toString('hex')}-7a`;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms) => new Date(Date.now() + ms).toISOString();
const users = [];
const orgs = [];
let prev;
let n = 0;
let phoneSeq = 600;

async function makeUser(label) {
  const email = `tk-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', sub = { status: 'active' }, scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `tktest-${RUN}-${label}`, name: `Görev ${label}`, reference_prefix: await freePrefix(service, 'G'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Görev ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 200 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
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

const save = (client, { id = null, version = null, request = null, data }) =>
  client.rpc('crm_save_task', { p_id: id, p_version: version, p_request: request, p_data: data });
const setStatus = (client, id, version, status) => client.rpc('crm_set_task_status', { p_id: id, p_version: version, p_status: status });
const row = async (id) => (await service.from('tasks').select('*').eq('id', id).maybeSingle()).data;
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const visibleIds = async (client, orgId) => ((await client.from('tasks').select('id').eq('organization_id', orgId)).data ?? []).map((r) => r.id);

before(async () => {
  if (skip) return;
  const probe = await service.from('tasks').select('id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-C1 bekleyen migration (CT) uygulanmamış');
    skip = 'P2-C1 bekleyen migration (CT) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  // Görev modülü merkezi paket matrisine bağlıdır (eski kipte hiçbir pakette yok)
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('TK görevler ve bildirimler', () => {
  test('TK-01 yaşam döngüsü ve geçmiş', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('life', { owner: 'owner', a: 'agent' });
    const c = await customerFor(o.id);
    const O = o.u.owner.client;
    const s = await save(O, {
      data: {
        organization_id: o.id,
        title: "  Ayşe Hanım'ı ara  ",
        notes: 'Gizli not',
        customer_id: c.id,
        lead_id: c.leadId,
        due_at: at(DAY),
        priority: 'high',
        assigned_to: o.u.a.id,
      },
    });
    assert.ifError(s.error);
    assert.equal(s.data.status, 'created');
    let r = await row(s.data.id);
    assert.equal(r.title, "Ayşe Hanım'ı ara", 'başlık kırpılır');
    assert.equal(r.version, 1);
    assert.equal(r.created_by, o.u.owner.id);
    const u = await save(O, { id: s.data.id, version: 1, data: { priority: 'low', notes: 'Yeni not' } });
    assert.ifError(u.error);
    assert.equal(u.data.version, 2);
    const done = await setStatus(o.u.a.client, s.data.id, 2, 'done');
    assert.ifError(done.error, 'sorumlu tamamlar');
    r = await row(s.data.id);
    assert.equal(r.status, 'done');
    assert.equal(r.completed_by, o.u.a.id);
    assert.ok(r.completed_at);
    assert.ok(rejectedWith(await save(O, { id: s.data.id, version: r.version, data: { priority: 'high' } }), 'invalid_task'), 'kapalı görev düzenlenmez');
    const re = await setStatus(o.u.a.client, s.data.id, r.version, 'open');
    assert.ifError(re.error, 'yeniden aç');
    r = await row(s.data.id);
    assert.equal(r.completed_at, null);
    const evs = (await service.from('task_events').select('action, changes, version').eq('task_id', s.data.id).order('version')).data;
    assert.deepEqual(
      evs.map((e) => e.action),
      ['created', 'updated', 'completed', 'reopened'],
    );
    const blob = JSON.stringify(evs);
    assert.ok(!blob.includes('Ayşe') && !blob.includes('Gizli') && !blob.includes('Yeni not'), 'geçmişte serbest metin yok');
    assert.equal(evs[1].changes.notes, true);
    // Okuyan sorumlu geçmişi görür
    assert.equal((await o.u.a.client.from('task_events').select('id').eq('task_id', s.data.id)).data.length, 4);
  });

  test('TK-02 doğrulama', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('valid', { owner: 'owner' });
    const c = await customerFor(o.id);
    const c2 = await customerFor(o.id);
    const O = o.u.owner.client;
    const bad = async (data, re = 'invalid_task', label = JSON.stringify(data)) =>
      assert.ok(rejectedWith(await save(O, { data: { organization_id: o.id, title: 'Görev', ...data } }), re), label);
    await bad({ title: '   ' });
    await bad({ title: 'x'.repeat(121) });
    await bad({ notes: 'x'.repeat(2001) });
    await bad({ bilinmeyen: 1 });
    await bad({ due_at: 'yarın' });
    await bad({ due_at: '1990-01-01T00:00:00Z' });
    await bad({ due_at: at(6 * 365 * DAY) });
    await bad({ priority: 'acil' });
    await bad({ all_day: true }, 'invalid_task', 'tüm gün son tarihsiz');
    await bad({ due_at: at(DAY), remind_at: at(5 * DAY) }, 'invalid_task', 'hatırlatma son tarihten çok sonra');
    await bad({ customer_id: c2.id, lead_id: c.leadId }, 'cross_tenant', 'talep başka müşterinin');
    // Talepten müşteri türetilir; tüm gün yerel gün başına sabitlenir
    const s = await save(O, { data: { organization_id: o.id, title: 'Tüm gün', lead_id: c.leadId, all_day: true, due_at: '2030-03-10T20:30:00Z' } });
    assert.ifError(s.error);
    const r = await row(s.data.id);
    assert.equal(r.customer_id, c.id, 'talepten müşteri');
    // UTC 20:30 = yerel 23:30 (10 Mart) → yerel gün başı 10 Mart 00:00 = UTC 9 Mart 21:00
    assert.equal(new Date(r.due_at).toISOString(), '2030-03-09T21:00:00.000Z');
  });

  test('TK-03 kiracı izolasyonu ve doğrudan yazım', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('iso-a', { owner: 'owner' });
    const b = await makeOrg('iso-b', { owner: 'owner' });
    const cb = await customerFor(b.id);
    const pb = await service.from('properties').select('id').eq('organization_id', b.id).limit(1).maybeSingle();
    const A = a.u.owner.client;
    assert.ok(rejectedWith(await save(A, { data: { organization_id: b.id, title: 'x' } }), 'not_found'), 'başka ofiste görev açılamaz');
    assert.ok(
      rejectedWith(await save(A, { data: { organization_id: a.id, title: 'x', customer_id: cb.id } }), 'not_found|cross_tenant'),
      'başka ofisin müşterisi',
    );
    assert.ok(
      rejectedWith(await save(A, { data: { organization_id: a.id, title: 'x', lead_id: cb.leadId } }), 'not_found|cross_tenant'),
      'başka ofisin talebi',
    );
    assert.ok(
      rejectedWith(await save(A, { data: { organization_id: a.id, title: 'x', assigned_to: b.u.owner.id } }), 'assignee_not_member'),
      'başka ofisin üyesi',
    );
    if (pb.data) assert.ok(rejectedWith(await save(A, { data: { organization_id: a.id, title: 'x', property_id: pb.data.id } }), 'not_found|cross_tenant'));
    const own = await save(A, { data: { organization_id: a.id, title: 'Ofis A görevi' } });
    assert.ifError(own.error);
    const B = b.u.owner.client;
    assert.equal((await B.from('tasks').select('id').eq('id', own.data.id)).data.length, 0, 'başka ofis okuyamaz');
    assert.ok(rejectedWith(await save(B, { id: own.data.id, version: 1, data: { title: 'y' } }), 'not_found'));
    assert.ok(rejectedWith(await setStatus(B, own.data.id, 1, 'done'), 'not_found'));
    assert.ok(denied(await A.from('tasks').insert({ organization_id: a.id, title: 'doğrudan' }).select('id')), 'doğrudan ekleme yok');
    assert.ok(denied(await A.from('tasks').update({ title: 'doğrudan' }).eq('id', own.data.id).select('id')), 'doğrudan güncelleme yok');
    assert.ok(denied(await A.from('tasks').delete().eq('id', own.data.id).select('id')), 'doğrudan silme yok');
    assert.ok(denied(await A.from('task_events').insert({ organization_id: a.id, task_id: own.data.id, version: 9, action: 'created' }).select('id')));
    assert.ok(
      denied(
        await A.from('notifications')
          .insert({ organization_id: a.id, user_id: a.u.owner.id, kind: 'task_due', entity_id: own.data.id, dedupe_key: 'x' })
          .select('id'),
      ),
    );
    assert.equal((await anon.from('tasks').select('id').eq('id', own.data.id)).data?.length ?? 0, 0, 'ziyaretçi anahtarı okuyamaz');
    assert.ok(denied(await anon.rpc('crm_save_task', { p_id: null, p_version: null, p_request: null, p_data: { organization_id: a.id, title: 'x' } })));
  });

  test("TK-04 P2-A görünürlüğü ('own') ve rol değişikliği", async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('scope', { owner: 'owner', a: 'agent', b: 'agent', v: 'viewer' }, 'profesyonel', { status: 'active' }, 'own');
    const ca = await customerFor(o.id, o.u.a.id);
    const cb = await customerFor(o.id, o.u.b.id);
    const O = o.u.owner.client;
    const A = o.u.a.client;
    const tb = await save(O, { data: { organization_id: o.id, title: 'B nin işi', assigned_to: o.u.b.id } });
    const ta = await save(A, { data: { organization_id: o.id, title: 'A nın kendi işi', customer_id: ca.id } });
    assert.ifError(tb.error);
    assert.ifError(ta.error);
    assert.equal(ta.data.status, 'created');
    assert.equal((await row(ta.data.id)).assigned_to, o.u.a.id, 'varsayılan sorumlu oluşturan');
    assert.deepEqual(await visibleIds(A, o.id), [ta.data.id], 'danışman yalnız kendi görevini görür');
    assert.ok(
      rejectedWith(await save(A, { data: { organization_id: o.id, title: 'x', assigned_to: o.u.b.id } }), 'forbidden_assignment'),
      'başkasına atayamaz',
    );
    assert.ok(rejectedWith(await save(A, { data: { organization_id: o.id, title: 'x', assigned_to: null } }), 'forbidden_assignment'), 'sahipsiz bırakamaz');
    assert.ok(rejectedWith(await save(A, { data: { organization_id: o.id, title: 'x', customer_id: cb.id } }), 'not_found'), 'göremediği müşteriye bağlayamaz');
    assert.ok(rejectedWith(await save(A, { id: tb.data.id, version: 1, data: { title: 'y' } }), 'not_found'), 'başkasının görevini düzenleyemez');
    assert.ok(rejectedWith(await setStatus(A, tb.data.id, 1, 'done'), 'not_found'));
    assert.ok(rejectedWith(await save(A, { id: ta.data.id, version: 1, data: { assigned_to: o.u.b.id } }), 'forbidden_assignment'), 'devredemez');
    // Sahibin oluşturup A'ya atadığı görev: A görür ve tamamlar ama başkasına devredemez
    const tx = await save(O, { data: { organization_id: o.id, title: 'Sahipten A ya', assigned_to: o.u.a.id } });
    assert.ok((await visibleIds(A, o.id)).includes(tx.data.id));
    // İzleyici: görüntüler (all değil; kendisine atanan yok) ama yazamaz
    assert.ok(rejectedWith(await save(o.u.v.client, { data: { organization_id: o.id, title: 'x' } }), 'not_found'), 'izleyici oluşturamaz');
    // Rol yükseltme: anında tüm görevler; düşürme: anında yalnız kendi
    assert.ifError((await service.from('organization_members').update({ role: 'admin' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    assert.equal((await visibleIds(A, o.id)).length, 3, 'yönetici hepsini görür');
    assert.ifError((await service.from('organization_members').update({ role: 'agent' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    assert.equal((await visibleIds(A, o.id)).length, 2, 'danışmana dönünce yalnız kendi');
    // Üyelikten çıkan: hiçbir görevi göremez, düzenleyemez
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    assert.equal((await visibleIds(A, o.id)).length, 0, 'pasif üye göremez');
    assert.ok(rejectedWith(await setStatus(A, ta.data.id, 1, 'done'), 'not_found'));
    // Pasif üyeye yeni atama yapılamaz
    assert.ok(rejectedWith(await save(O, { data: { organization_id: o.id, title: 'x', assigned_to: o.u.a.id } }), 'assignee_not_member'));
  });

  test('TK-05 paket: Başlangıç okuyamaz / yazamaz, süresi biten okur', async (t) => {
    if (skip) return t.skip(skip);
    for (const plan of ['profesyonel', 'kurumsal']) {
      const o = await makeOrg(`plan-${plan}`, { owner: 'owner' }, plan);
      assert.ifError((await save(o.u.owner.client, { data: { organization_id: o.id, title: 'Paket görevi' } })).error, `${plan}: açık`);
    }
    const s = await makeOrg('plan-start', { owner: 'owner' }, 'baslangic');
    const S = s.u.owner.client;
    assert.ok(rejectedWith(await save(S, { data: { organization_id: s.id, title: 'x' } }), 'plan_feature_missing'), 'Başlangıç görev açamaz');
    // Sunucunun açtığı bir görev bile Başlangıç kullanıcısına API'den sızmaz
    // (paket koruması sunucu eklemesini de reddeder; sızıntı denemesi için bir an kapatılıp hemen açılır)
    assert.ok(rejectedWith(await service.from('tasks').insert({ organization_id: s.id, title: 'x' }).select('id'), 'plan_feature_missing'), 'aa1');
    await settings({ enforce_feature_matrix: false });
    const leaked = await service.from('tasks').insert({ organization_id: s.id, title: 'Sızmamalı', assigned_to: s.u.owner.id }).select('id').single();
    await settings({ enforce_feature_matrix: true });
    assert.ifError(leaked.error);
    assert.equal((await S.from('tasks').select('id').eq('organization_id', s.id)).data.length, 0, 'Başlangıç görev okuyamaz');
    assert.equal((await S.from('task_events').select('id').eq('organization_id', s.id)).data.length, 0);
    assert.ok(rejectedWith(await setStatus(S, leaked.data.id, 1, 'done'), 'not_found'), 'Başlangıç durum değiştiremez');
    assert.equal((await S.rpc('crm_sync_my_notifications')).data, 0);
    // Süresi biten Profesyonel: okur, yeni görev açamaz
    const ex = await makeOrg('plan-expired', { owner: 'owner' }, 'profesyonel');
    const keep = await save(ex.u.owner.client, { data: { organization_id: ex.id, title: 'Eski görev' } });
    assert.ifError(keep.error);
    assert.ifError((await service.from('subscriptions').update({ status: 'expired' }).eq('organization_id', ex.id)).error);
    assert.equal((await visibleIds(ex.u.owner.client, ex.id)).length, 1, 'süresi biten paket okur');
    assert.ok(rejectedWith(await save(ex.u.owner.client, { data: { organization_id: ex.id, title: 'x' } }), 'plan_feature_missing'));
    assert.ifError((await setStatus(ex.u.owner.client, keep.data.id, 1, 'done')).error, 'kapatma açık');
  });

  test('TK-06 abonelik kısıtı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('restricted', { owner: 'owner' }, 'profesyonel', { status: 'active', renewal_at: at(-12 * DAY) });
    const O = o.u.owner.client;
    const t1 = await save(O, { data: { organization_id: o.id, title: 'Kısıt öncesi 1' } });
    const t2 = await save(O, { data: { organization_id: o.id, title: 'Kısıt öncesi 2' } });
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      assert.ok(rejectedWith(await save(O, { data: { organization_id: o.id, title: 'x' } }), 'subscription_restricted'), 'yeni görev yok');
      assert.ok(rejectedWith(await save(O, { id: t1.data.id, version: 1, data: { title: 'değişti' } }), 'subscription_restricted'), 'düzenleme yok');
      const d = await setStatus(O, t1.data.id, 1, 'done');
      assert.ifError(d.error, 'tamamlama açık');
      assert.ifError((await setStatus(O, t2.data.id, 1, 'cancelled')).error, 'iptal açık');
      assert.ok(rejectedWith(await setStatus(O, t1.data.id, d.data.version, 'open'), 'subscription_restricted'), 'yeniden açma kapalı');
      assert.equal((await visibleIds(O, o.id)).length, 2, 'görüntüleme açık');
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('TK-07 tekrar ve eşzamanlılık', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('race', { owner: 'owner', a: 'admin' });
    const O = o.u.owner.client;
    const req = randomUUID();
    const both = await Promise.all([1, 2, 3].map(() => save(O, { request: req, data: { organization_id: o.id, title: 'Çift tıklama' } })));
    assert.ok(
      both.every((r) => !r.error),
      errText(both.find((r) => r.error) ?? {}),
    );
    assert.equal(new Set(both.map((r) => r.data.id)).size, 1, 'aynı istek tek kayıt');
    assert.equal((await visibleIds(O, o.id)).length, 1);
    assert.equal(both.filter((r) => r.data.status === 'duplicate').length, 2);
    const id = both[0].data.id;
    const upd = await Promise.all([save(O, { id, version: 1, data: { priority: 'high' } }), save(o.u.a.client, { id, version: 1, data: { priority: 'low' } })]);
    assert.equal(upd.filter((r) => !r.error).length, 1, 'aynı sürümle tek güncelleme');
    assert.ok(upd.some((r) => rejectedWith(r, 'version_conflict')));
    assert.ok(rejectedWith(await setStatus(O, id, 1, 'done'), 'version_conflict'), 'eski sürümle durum');
    assert.ok(rejectedWith(await setStatus(O, id, null, 'done'), 'version_conflict'), 'sürümsüz durum');
    assert.ok(rejectedWith(await save(O, { id, version: null, data: { title: 'x' } }), 'version_conflict'), 'sürümsüz düzenleme');
    const st = await Promise.all([setStatus(O, id, 2, 'done'), setStatus(o.u.a.client, id, 2, 'cancelled')]);
    assert.equal(st.filter((r) => !r.error).length, 1, 'eşzamanlı durum değişikliğinde tek kazanan');
    // Başka kullanıcının istek kimliği, başkasının kaydını döndürmez
    const other = await save(o.u.a.client, { request: req, data: { organization_id: o.id, title: 'Başka kullanıcı' } });
    assert.ok(other.error || other.data.id !== id);
  });

  test('TK-08 bildirimler', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('notify', { owner: 'owner', a: 'agent' });
    const O = o.u.owner.client;
    const A = o.u.a.client;
    const mine = await save(O, { data: { organization_id: o.id, title: 'Kendime' } });
    assert.ifError(mine.error);
    const given = await save(O, {
      data: { organization_id: o.id, title: 'A ya atanan', assigned_to: o.u.a.id, due_at: at(-2 * HOUR), remind_at: at(-3 * HOUR) },
    });
    assert.ifError(given.error);
    let ns = (await O.from('notifications').select('kind, entity_id')).data;
    assert.equal(ns.filter((x) => x.kind === 'task_assigned').length, 0, 'kendine atamada bildirim yok');
    const count = (await A.rpc('crm_sync_my_notifications')).data;
    ns = (await A.from('notifications').select('id, kind, entity_id, read_at')).data;
    const kinds = ns.map((x) => x.kind).sort();
    assert.deepEqual(kinds, ['task_assigned', 'task_overdue', 'task_reminder'], JSON.stringify(kinds));
    assert.equal(count, 3);
    assert.ok(ns.every((x) => x.entity_id === given.data.id));
    // Tekrar senkron: yeni kayıt yok (tekil)
    assert.equal((await A.rpc('crm_sync_my_notifications')).data, 3);
    assert.equal((await A.from('notifications').select('id')).data.length, 3);
    // Başkasının bildirimi görünmez; başkasının okundu işareti etkisiz
    assert.equal(
      (
        await O.from('notifications')
          .select('id')
          .in(
            'id',
            ns.map((x) => x.id),
          )
      ).data.length,
      0,
    );
    assert.equal((await O.rpc('crm_mark_notifications_read', { p_ids: ns.map((x) => x.id) })).data, 0);
    assert.equal((await A.rpc('crm_mark_notifications_read', { p_ids: [ns[0].id] })).data, 1);
    assert.equal((await A.rpc('crm_sync_my_notifications')).data, 2);
    assert.equal((await A.rpc('crm_mark_notifications_read', { p_ids: null })).data, 2);
    // Talep ataması bildirimi (bildirimde kişisel veri yok: yalnız kimlik)
    const c = await customerFor(o.id);
    assert.ifError((await O.from('leads').update({ assigned_to: o.u.a.id }).eq('id', c.leadId).select('id')).error);
    const la = (await A.from('notifications').select('*').eq('kind', 'lead_assigned')).data;
    assert.equal(la.length, 1, 'talep ataması bildirimi');
    assert.equal(la[0].entity_id, c.leadId);
    assert.ok(!JSON.stringify(la[0]).includes('Deneme'), 'bildirimde ad yok');
    // Görev silinince bildirimleri de silinir
    await service.from('tasks').delete().eq('id', given.data.id);
    assert.equal((await service.from('notifications').select('id').eq('entity_id', given.data.id)).data.length, 0);
    // Paket kapanınca görev bildirimi görünmez
    const g2 = await save(O, { data: { organization_id: o.id, title: 'İkinci', assigned_to: o.u.a.id } });
    assert.equal((await A.from('notifications').select('id').eq('entity_id', g2.data.id)).data.length, 1);
    assert.ifError((await service.from('subscriptions').update({ plan_id: 'baslangic' }).eq('organization_id', o.id)).error);
    assert.equal((await A.from('notifications').select('id').eq('entity_id', g2.data.id)).data.length, 0, 'Başlangıç: görev bildirimi görünmez');
  });

  test('TK-09 Europe/Istanbul gün sınırı', async (t) => {
    if (skip) return t.skip(skip);
    const q = async (sql) => (await service.rpc('crm_local_date', { p_at: sql })).data;
    assert.equal(await q('2030-06-01T21:30:00Z'), '2030-06-02', 'UTC 21:30 = yerel 00:30 ertesi gün');
    assert.equal(await q('2030-06-01T20:59:59Z'), '2030-06-01', 'UTC 20:59 = yerel 23:59 aynı gün');
    assert.equal(await q('2030-12-31T21:00:00Z'), '2031-01-01', 'yılbaşı sınırı');
    const o = await makeOrg('tz', { owner: 'owner' });
    const O = o.u.owner.client;
    // Bugün (yerel) tüm gün görev: gün boyunca gecikmiş değil, "bugün"
    await avoidIstanbulMidnight(); // P2-F: kayıt ve doğrulama aynı İstanbul gününde
    const todayLocal = await q(new Date().toISOString());
    const s = await save(O, { data: { organization_id: o.id, title: 'Bugün tüm gün', all_day: true, due_at: `${todayLocal}T09:00:00+03:00` } });
    assert.ifError(s.error);
    // Dün (yerel) tüm gün görev: gecikmiş
    const y = new Date(Date.now() - DAY);
    const yLocal = await q(y.toISOString());
    const g = await save(O, { data: { organization_id: o.id, title: 'Dün tüm gün', all_day: true, due_at: `${yLocal}T09:00:00+03:00` } });
    assert.ifError(g.error);
    await O.rpc('crm_sync_my_notifications');
    const ns = (await O.from('notifications').select('kind, entity_id')).data;
    assert.ok(
      ns.some((x) => x.entity_id === s.data.id && x.kind === 'task_due'),
      'bugün tüm gün → bugün',
    );
    assert.ok(!ns.some((x) => x.entity_id === s.data.id && x.kind === 'task_overdue'), 'bugün tüm gün gecikmiş değil');
    assert.ok(
      ns.some((x) => x.entity_id === g.data.id && x.kind === 'task_overdue'),
      'dün tüm gün → gecikmiş',
    );
  });

  test('TK-10 devir, birleştirme, anonimleştirme, kalıcı silme', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('privacy', { owner: 'owner', a: 'agent', b: 'agent' });
    const O = o.u.owner.client;
    // Devir: açık görevler hedefe geçer, kapalılar kalır
    const open = await save(O, { data: { organization_id: o.id, title: 'Açık', assigned_to: o.u.a.id } });
    const closed = await save(O, { data: { organization_id: o.id, title: 'Kapalı', assigned_to: o.u.a.id } });
    assert.ifError((await setStatus(O, closed.data.id, 1, 'done')).error);
    const tr = await O.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: o.u.b.id, p_include_closed: true });
    assert.ifError(tr.error);
    assert.equal((await row(open.data.id)).assigned_to, o.u.b.id, 'açık görev devredildi');
    assert.equal((await row(closed.data.id)).assigned_to, o.u.a.id, 'kapalı görev geçmişte kalır');
    assert.ok((await service.from('task_events').select('action').eq('task_id', open.data.id)).data.some((e) => e.action === 'transferred'));
    // Birleştirme
    const keep = await customerFor(o.id);
    const merge = await customerFor(o.id);
    const mt = await save(O, { data: { organization_id: o.id, title: 'Birleşen müşteri görevi', lead_id: merge.leadId } });
    assert.ifError(mt.error);
    assert.ifError((await O.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: merge.id })).error);
    const m = await row(mt.data.id);
    assert.equal(m.customer_id, keep.id, 'görev tutulan kayda taşındı');
    assert.equal(m.lead_id, merge.leadId, 'talep bağı korunur');
    // Anonimleştirme
    const an = await save(O, { data: { organization_id: o.id, title: 'Mehmet Bey ile görüş', notes: '0555 kişisel', customer_id: keep.id } });
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: keep.id })).error);
    const ar = await row(an.data.id);
    assert.equal(ar.title, 'Anonimleştirilmiş görev');
    assert.equal(ar.notes, null);
    assert.equal(ar.status, 'cancelled');
    assert.ok(rejectedWith(await setStatus(O, an.data.id, ar.version, 'open'), 'invalid_task'), 'anonim müşterinin görevi yeniden açılamaz');
    assert.ok(
      rejectedWith(await save(O, { data: { organization_id: o.id, title: 'x', customer_id: keep.id } }), 'not_found'),
      'anonim müşteriye yeni görev yok',
    );
    // Kalıcı silme: görevler de gider
    const other = await customerFor(o.id);
    const pt = await save(O, { data: { organization_id: o.id, title: 'Silinecek', customer_id: other.id } });
    assert.ifError((await O.rpc('crm_purge_customer', { p_customer: other.id, p_confirm: 'KALICI SIL' })).error);
    assert.equal(await row(pt.data.id), null);
  });

  test('TK-11 inceleme düzeltmeleri', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('review', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', { status: 'active' }, 'own');
    const O = o.u.owner.client;
    const A = o.u.a.client;
    // Müşteri erişimi kalkınca görev metni de görünmez (sahip görmeye devam eder)
    const c = await customerFor(o.id, o.u.a.id);
    const tk = await save(A, { data: { organization_id: o.id, title: 'Ali Bey ara', customer_id: c.id } });
    assert.ifError(tk.error);
    assert.ok((await visibleIds(A, o.id)).includes(tk.data.id), 'erişim varken görünür');
    assert.ifError((await service.from('leads').update({ assigned_to: o.u.b.id }).eq('id', c.leadId)).error);
    assert.ifError((await service.from('customers').update({ assigned_to: o.u.b.id }).eq('id', c.id)).error);
    assert.ok(!(await visibleIds(A, o.id)).includes(tk.data.id), 'müşteri devredilince danışman görevi görmez');
    assert.ok((await visibleIds(O, o.id)).includes(tk.data.id), 'sahip görür');
    // Silinen müşteri: açık görev iptal
    const d = await customerFor(o.id);
    const dt = await save(O, { data: { organization_id: o.id, title: 'Silinecek müşteri', customer_id: d.id } });
    assert.ifError((await service.from('customers').update({ deleted_at: new Date().toISOString() }).eq('id', d.id)).error);
    assert.equal((await row(dt.data.id)).status, 'cancelled', 'silinen müşterinin açık görevi iptal');
    // Gecikme bildirimi: damga son tarihtir (her gün yeni bildirim değil)
    const due = at(-2 * DAY);
    const od = await save(O, { data: { organization_id: o.id, title: 'Gecikmiş', due_at: due, assigned_to: o.u.owner.id } });
    assert.ifError(od.error);
    await O.rpc('crm_sync_my_notifications');
    const keys = (await service.from('notifications').select('dedupe_key').eq('entity_id', od.data.id).eq('kind', 'task_overdue')).data;
    assert.equal(keys.length, 1);
    assert.equal(keys[0].dedupe_key, `task_overdue:${od.data.id}:${Math.round(new Date((await row(od.data.id)).due_at).getTime() / 1000)}`);
    // Talep ataması: aynı saatte tekrar atama ikinci bildirim üretmez
    const l2 = await customerFor(o.id);
    for (const to of [o.u.a.id, o.u.b.id, o.u.a.id]) assert.ifError((await O.from('leads').update({ assigned_to: to }).eq('id', l2.leadId).select('id')).error);
    assert.equal((await service.from('notifications').select('id').eq('user_id', o.u.a.id).eq('entity_id', l2.leadId)).data.length, 1, 'saatte bir');
    // Aynı istek kimliği farklı kullanıcıda ayrı kayıt (çakışma hatası yok)
    const req = randomUUID();
    const r1 = await save(O, { request: req, data: { organization_id: o.id, title: 'Sahip isteği' } });
    const r2 = await save(A, { request: req, data: { organization_id: o.id, title: 'Danışman isteği' } });
    assert.ifError(r1.error);
    assert.ifError(r2.error);
    assert.notEqual(r1.data.id, r2.data.id);
    // Kısıtlı ofis: göreve bağlı talep silinebilir (bağ boşalır)
    const lt = await customerFor(o.id);
    const linked = await save(O, { data: { organization_id: o.id, title: 'Talebe bağlı', lead_id: lt.leadId } });
    assert.ifError(linked.error);
    assert.ifError(
      (
        await service
          .from('subscriptions')
          .update({ renewal_at: at(-12 * DAY) })
          .eq('organization_id', o.id)
      ).error,
    );
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      assert.ok(rejectedWith(await save(O, { data: { organization_id: o.id, title: 'x' } }), 'subscription_restricted'), 'kısıtlı');
      // Oturumla doğrudan silme kapalı (20270615000003); talep yalnız müşterinin kalıcı silinmesiyle, zincirleme gider. Burada sınanan
      // zincirin görevdeki bağı kısıtlı abonelikte de boşaltmasıdır: silmeyi sunucu yapar
      assert.ok((await O.from('leads').delete().eq('id', lt.leadId).select('id')).error, 'oturumla silinemez');
      const del = await service.from('leads').delete().eq('id', lt.leadId).select('id');
      assert.ifError(del.error);
      assert.equal(del.data.length, 1, 'talep silindi');
      assert.equal((await row(linked.data.id)).lead_id, null, 'görevdeki bağ boşaldı');
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });
});
