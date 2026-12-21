// KT-12 — Zil "Geciken görev" gösterirken Bugün ekranı 0 gecikmiş diyordu (yalnız yerel Supabase, sentetik veri).
//
// Kök neden (veritabanında kanıtlanır, ÖNCE): crm_sync_my_notifications task_overdue / task_due satırını bir kez yazar;
// görev tamamlanınca, iptal edilince, başkasına atanınca (görev hâlâ görünürken) ya da son tarihi ileri alınınca satır
// SİLİNMEZ ve okunmamış kalır. Düzeltme (SONRA) uygulama katmanında: src/modules/crm/notifications.ts (loadNotifications,
// unreadCount) zamanlı görev bildirimini görevin çağıranın oturumuyla (RLS) okunan güncel hâline göre süzer
// (src/modules/crm/task-notification-live.ts). Migration YOK.
//
//   KL-01  ÖNCE: bayat satırlar veritabanında okunmamış kalır (kök neden); SONRA: zil listesi ve rozet yalnız gerçek gecikme /
//          bugün bildirimini gösterir; zildeki gecikme kümesi = danışmanın RLS ile okuduğu açık gecikmiş görevler (Bugün ekranı)
//   KL-02  okundu durumu korunur: okunan gerçek bildirim listede okundu, rozette yok; bayat satırlar silinmez / değişmez
//   KL-03  task_reminder ve task_assigned davranışı değişmez (görev tamamlansa da listede kalır)
//   KL-04  sızıntı yok: başka danışmanın görevi ve bildirimi görünmez; üyesi olmadığı ofis kimliğiyle hiçbir şey dönmez
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { crmFixture } from '../support/crm-fixture.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

const fx = crmFixture('kl');
const { service } = fx;
let skip = fx.missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;
const HOUR = 3_600_000;
const TIMED = new Set(['task_overdue', 'task_due']);
let loadNotifications;
let unreadCount;
let prev;
let o;
let other;
let today;
let yesterday;
let tomorrow;
const T = {};

const at0 = (day, hm) => new Date(`${day}T${hm}:00+03:00`).toISOString();
const localDay = async (iso) => (await service.rpc('crm_local_date', { p_at: iso })).data;
const ctxOf = (user, orgId = o.id) => ({
  supabase: user.client,
  org: { id: orgId },
  user: { id: user.id },
  can: () => true,
  hasFeature: () => true,
});
async function task(assignee, creator, title, extra) {
  const r = await service
    .from('tasks')
    .insert({
      organization_id: o.id,
      title,
      created_by: creator.id,
      assigned_to: assignee.id,
      ...extra,
    })
    .select('id')
    .single();
  assert.ifError(r.error);
  return r.data.id;
}
const sync = async (client) => assert.ifError((await client.rpc('crm_sync_my_notifications')).error);
const version = async (id) => (await service.from('tasks').select('version').eq('id', id).single()).data.version;
const taskOf = (item) => item.href?.split('gorev=')[1] ?? null;
const keyOf = (id) => Object.entries(T).find(([, v]) => v === id)?.[0];

before(async () => {
  if (skip) return;
  const probe = await service.from('notifications').select('id').limit(1);
  const ts = await service.rpc('crm_task_visible', {
    p_org: null,
    p_assigned: null,
    p_created: null,
    p_customer: null,
  });
  if (probe.error || ts.error) {
    if (process.env.CI) throw new Error("CI: görev / bildirim migration'ları (supabase/pending) uygulanmamış");
    skip = "Görev / bildirim migration'ları bu veritabanında uygulanmamış (supabase/pending)";
    return;
  }
  // Uygulama modülü gerçek oturumla çağrılır ("@/…" takma adı + sunucu koşulu)
  register('../support/app-module-hooks.mjs', import.meta.url);
  ({ loadNotifications, unreadCount } = await import('../../src/modules/crm/notifications.ts'));
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  // Görev modülü merkezi paket matrisine bağlıdır (eski kipte hiçbir pakette yok)
  await fx.settings({
    enforce_feature_matrix: true,
    restricted_edit_lock: false,
    enforce_subscription_policy: false,
  });
  await avoidIstanbulMidnight(300_000);
  today = await localDay(new Date().toISOString());
  yesterday = await localDay(new Date(Date.now() - 24 * HOUR).toISOString());
  tomorrow = await localDay(new Date(Date.now() + 24 * HOUR).toISOString());
  o = await fx.makeOrg('canli', { sahip: 'owner', a: 'agent', b: 'agent' }, 'own');
  other = await fx.makeOrg('diger', { sahip: 'owner' }, 'own');
  const { a, b, sahip } = o.u;
  const late = { due_at: at0(yesterday, '10:00') };
  // A'nın görevleri; A oluşturur (başkasına atanınca da A görmeye devam eder: G-6 satırı silmez)
  T.gercek = await task(a, a, 'kl-gercek-gecikme', late);
  T.bugun = await task(a, a, 'kl-bugun', {
    due_at: at0(today, '00:00'),
    all_day: true,
  });
  T.tamam = await task(a, a, 'kl-tamamlanacak', late);
  T.iptal = await task(a, a, 'kl-iptal-edilecek', late);
  T.devir = await task(a, a, 'kl-devredilecek', late);
  T.ileri = await task(a, a, 'kl-ileri-alinacak', late);
  // Sahip atar: A'ya atama bildirimi + hatırlatma (görev tamamlanacak; bu iki türün davranışı değişmemeli)
  T.hatir = await task(a, sahip, 'kl-hatirlatma', {
    ...late,
    remind_at: new Date(Date.now() - HOUR).toISOString(),
  });
  // B'nin kendi geciken görevi: A'ya hiçbir yoldan görünmemeli
  T.gizli = await task(b, b, 'kl-GIZLI-b', late);
  await sync(a.client);
  await sync(b.client);
  // Değişiklikler: tamamla / iptal (A kendi oturumuyla), başkasına ata ve son tarihi yarına al (sistem yolu)
  assert.ifError((await fx.setStatus(a.client, T.tamam, await version(T.tamam), 'done')).error);
  assert.ifError((await fx.setStatus(a.client, T.iptal, await version(T.iptal), 'cancelled')).error);
  assert.ifError((await fx.setStatus(a.client, T.hatir, await version(T.hatir), 'done')).error);
  assert.ifError((await service.from('tasks').update({ assigned_to: b.id }).eq('id', T.devir)).error);
  assert.ifError(
    (
      await service
        .from('tasks')
        .update({ due_at: at0(tomorrow, '10:00') })
        .eq('id', T.ileri)
    ).error,
  );
  await sync(a.client);
});

after(async () => {
  if (fx.missing || skip) return;
  if (prev) await fx.settings(prev);
  await fx.cleanup();
});

describe('KT-12 zil: zamanlı görev bildirimi görevin güncel durumuna uyar', { concurrency: false }, () => {
  test('KL-01 ÖNCE: bayat satırlar okunmamış kalır; SONRA: liste ve rozet yalnız gerçek gecikme / bugün', async (t) => {
    if (skip) return t.skip(skip);
    const { a } = o.u;
    // ÖNCE (kök neden): eşitleme sonrası bayat satırlar A'nın okuyabildiği bildirimlerde, okunmamış
    const raw = (await a.client.from('notifications').select('kind, entity_id, read_at').eq('organization_id', o.id)).data ?? [];
    for (const key of ['tamam', 'iptal', 'devir', 'ileri']) {
      assert.ok(
        raw.some((r) => r.kind === 'task_overdue' && r.entity_id === T[key] && r.read_at === null),
        `kök neden: ${key} görevinin task_overdue satırı veritabanında okunmamış kalır`,
      );
    }
    // SONRA: uygulama katmanı
    const res = await loadNotifications(ctxOf(a));
    assert.equal(res.ok, true);
    const timed = res.items
      .filter((i) => TIMED.has(i.kind))
      .map((i) => `${i.kind}:${keyOf(taskOf(i))}`)
      .sort();
    assert.deepEqual(timed, ['task_due:bugun', 'task_overdue:gercek']);
    // Rozet: ham okunmamış sayıdan bayat satırlar düşülür (hatırlatmalı görevin gecikmesi de bayat)
    const rawUnread = raw.filter((r) => r.read_at === null).length;
    const stale = raw.filter((r) => r.read_at === null && TIMED.has(r.kind) && ![T.gercek, T.bugun].includes(r.entity_id)).length;
    assert.equal(stale, 5, 'bayat: tamamlanan, iptal, devredilen, ileri alınan ve tamamlanan hatırlatmalı görevin gecikmesi');
    const unread = await unreadCount(ctxOf(a));
    assert.equal(unread, rawUnread - stale, 'rozet bayat satırları saymaz');
    assert.equal(res.unread, unread);
    // Bugün ekranı ile aynı küme: A'nın RLS ile okuduğu, kendisine atanmış açık ve gecikmiş görevler
    const mine = (await a.client.from('tasks').select('id, due_at, all_day').eq('organization_id', o.id).eq('assigned_to', a.id).eq('status', 'open')).data;
    const start = Date.parse(at0(today, '00:00'));
    const overdue = mine.filter((x) => x.due_at && (x.all_day ? Date.parse(x.due_at) < start : Date.parse(x.due_at) < Date.now())).map((x) => x.id);
    const bell = res.items.filter((i) => i.kind === 'task_overdue').map(taskOf);
    assert.deepEqual([...new Set(bell)].sort(), overdue.sort());
  });

  test('KL-02 okundu durumu korunur; bayat satırlar silinmez ve değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const { a } = o.u;
    const before = await unreadCount(ctxOf(a));
    const due = (await a.client.from('notifications').select('id').eq('kind', 'task_due').eq('entity_id', T.bugun)).data;
    assert.equal(due.length, 1);
    assert.equal(
      (
        await a.client.rpc('crm_mark_notifications_read', {
          p_ids: [due[0].id],
        })
      ).data,
      1,
    );
    const res = await loadNotifications(ctxOf(a));
    const item = res.items.find((i) => i.id === due[0].id);
    assert.equal(item?.read, true, 'okunan gerçek bildirim listede okundu görünür');
    assert.equal(res.unread, before - 1);
    const stale = (
      await service.from('notifications').select('read_at').eq('user_id', a.id).eq('kind', 'task_overdue').in('entity_id', [T.tamam, T.iptal, T.devir, T.ileri])
    ).data;
    assert.equal(stale.length, 4, 'bayat satırlar silinmez (yalnız okurken süzülür)');
    assert.ok(
      stale.every((r) => r.read_at === null),
      'okundu bilgisi değiştirilmez',
    );
  });

  test('KL-03 task_reminder ve task_assigned değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const res = await loadNotifications(ctxOf(o.u.a));
    const kinds = res.items
      .filter((i) => taskOf(i) === T.hatir)
      .map((i) => i.kind)
      .sort();
    assert.deepEqual(kinds, ['task_assigned', 'task_reminder'], 'tamamlanan görevin hatırlatma ve atama bildirimi kalır; gecikmesi kalkar');
  });

  test('KL-04 sızıntı yok', async (t) => {
    if (skip) return t.skip(skip);
    const { a, b } = o.u;
    const resA = await loadNotifications(ctxOf(a));
    assert.ok(!JSON.stringify(resA).includes('GIZLI'), 'B görevinin başlığı A zilinde yok');
    assert.ok(!resA.items.some((i) => taskOf(i) === T.gizli));
    // B kendi gerçek gecikmesini görür; A'nın görevleri B'de yok
    const resB = await loadNotifications(ctxOf(b));
    assert.ok(resB.items.some((i) => i.kind === 'task_overdue' && i.detail === 'kl-GIZLI-b'));
    assert.ok(!JSON.stringify(resB).includes('kl-gercek-gecikme'), 'A görevi B zilinde yok');
    // Üyesi olmadığı ofis kimliğiyle: liste ve rozet boş
    const foreign = await loadNotifications(ctxOf(a, other.id));
    assert.deepEqual(foreign.items, []);
    assert.equal(await unreadCount(ctxOf(a, other.id)), 0);
  });
});
