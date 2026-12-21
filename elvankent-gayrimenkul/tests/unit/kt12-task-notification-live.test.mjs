/**
 * KT-12 · Zil "Geciken görev" gösterirken Bugün ekranı 0 gecikmiş diyordu.
 *
 * Kök neden: crm_sync_my_notifications (supabase/pending/20270322000001_task_notify_scope.sql) task_overdue / task_due
 * satırını bir kez yazar, görev tamamlanınca / iptal edilince / başkasına atanınca / son tarihi değişince geri almaz;
 * loadNotifications ve unreadCount bu satırları görevin güncel durumuna bakmadan döndürüyordu. Bugün ekranı ise gecikmeyi
 * her seferinde güncel görevlerden (listTasks + dueState) hesaplar.
 *
 *   NL-01  saf kural (task-notification-live.ts): tamamlanan / iptal / başkasına atanan / ileri alınan / görünmeyen görev → gizli;
 *          gerçekten gecikmiş ve bugün son günü olan → görünür; damga güncel son tarihe / bugüne uymalı
 *   NL-02  diğer türler (task_reminder, task_assigned, lead_assigned, …) kuraldan etkilenmez
 *   NL-03  loadNotifications: bayat satırlar listede yok; okundu durumu korunur; 20 satır sınırı süzmeden sonra uygulanır
 *   NL-04  unreadCount (zil rozeti): bayat okunmamış satır sayılmaz; diğer türlerin sayısı aynen eklenir
 *   NL-05  başka kullanıcının görevi sızmaz: RLS'nin döndürmediği görev için zamanlı bildirim gizlenir, metin gösterilmez
 *   NL-06  Bugün ekranı ile aynı karar: aynı görev kümesinde zilde görünen gecikme sayısı = Bugün'ün gecikmiş sayısı
 *   NL-07  rozet yoklamasının maliyeti: okunmamış zamanlı bildirim yoksa görev sorgusu atılmaz; varsa yalnız o bildirimlerin
 *          görevleri (kimlik listesiyle, parçalı) okunur; 1000'den fazla açık görevde de doğru sayar
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { dueEpochStamp, isTaskNotificationLive, notificationStamp } from '@/modules/crm/task-notification-live';
import { dueState, localDate } from '@/modules/crm/tasks-schema';
import { loadNotifications, unreadCount } from '@/modules/crm/notifications';

const ME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const ORG = '00000000-0000-4000-8000-0000000000c3';
// Sabit "şimdi": 21.12.2026 12:00 İstanbul (09:00Z)
const NOW = new Date('2026-12-21T09:00:00Z');
const TODAY = localDate(NOW); // 2026-12-21

let seq = 0;
const tid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const task = (over = {}) => ({
  id: tid(),
  organization_id: ORG,
  title: 'Görev',
  status: 'open',
  assigned_to: ME,
  due_at: '2026-12-20T07:00:00+00:00',
  all_day: false,
  ...over,
});
const stampOf = (kind, t, now = NOW) => (kind === 'task_overdue' ? dueEpochStamp(t.due_at) : localDate(now));
const row = (kind, t, over = {}) => ({
  kind,
  entity_id: t.id,
  dedupe_key: `${kind}:${t.id}:${stampOf(kind, t)}`,
  ...over,
});

describe('NL-01 saf kural', () => {
  test('gerçekten gecikmiş (saatli, dün) → görünür', () => {
    const t = task();
    assert.equal(isTaskNotificationLive(row('task_overdue', t), t, ME, NOW), true);
  });
  test('gerçekten gecikmiş (tüm gün, dün) → görünür', () => {
    const t = task({ due_at: '2026-12-20T00:00:00+03:00', all_day: true });
    assert.equal(isTaskNotificationLive(row('task_overdue', t), t, ME, NOW), true);
  });
  test('bugün son günü (tüm gün) → task_due görünür; task_overdue görünmez', () => {
    const t = task({ due_at: `${TODAY}T00:00:00+03:00`, all_day: true });
    assert.equal(isTaskNotificationLive(row('task_due', t), t, ME, NOW), true);
    assert.equal(isTaskNotificationLive(row('task_overdue', t), t, ME, NOW), false);
  });
  test('bugün son günü (saati henüz gelmemiş) → task_due görünür', () => {
    const t = task({ due_at: `${TODAY}T18:00:00+03:00` });
    assert.equal(isTaskNotificationLive(row('task_due', t), t, ME, NOW), true);
  });
  test('bugünün saati geçti → task_due gizli, task_overdue görünür', () => {
    const t = task({ due_at: `${TODAY}T10:00:00+03:00` });
    assert.equal(isTaskNotificationLive(row('task_due', t), t, ME, NOW), false);
    assert.equal(isTaskNotificationLive(row('task_overdue', t), t, ME, NOW), true);
  });
  for (const [ad, over] of [
    ['tamamlanan', { status: 'done' }],
    ['iptal edilen', { status: 'cancelled' }],
    ['başkasına atanan', { assigned_to: OTHER }],
    ['sorumlusuz bırakılan', { assigned_to: null }],
    ['son tarihi kaldırılan', { due_at: null }],
  ]) {
    test(`${ad} görev → gecikme ve bugün bildirimi gizli`, () => {
      const before = task({ due_at: `${TODAY}T18:00:00+03:00` });
      const overdue = task();
      assert.equal(isTaskNotificationLive(row('task_due', before), { ...before, ...over }, ME, NOW), false);
      assert.equal(isTaskNotificationLive(row('task_overdue', overdue), { ...overdue, ...over }, ME, NOW), false);
    });
  }
  test('tarihi ileri (yarına) alınan → gecikme ve bugün bildirimi gizli', () => {
    const t = task();
    const r = row('task_overdue', t);
    assert.equal(isTaskNotificationLive(r, { ...t, due_at: '2026-12-22T09:00:00+03:00' }, ME, NOW), false);
    const d = task({ due_at: `${TODAY}T18:00:00+03:00` });
    assert.equal(isTaskNotificationLive(row('task_due', d), { ...d, due_at: '2026-12-23T00:00:00+03:00', all_day: true }, ME, NOW), false);
  });
  test('tarihi değişen ama hâlâ gecikmiş → eski damgalı satır gizli, yeni damgalı satır görünür (çift gösterim yok)', () => {
    const t = task({ due_at: '2026-12-10T07:00:00+00:00' });
    const old = row('task_overdue', t);
    const moved = { ...t, due_at: '2026-12-19T07:00:00+00:00' };
    assert.equal(isTaskNotificationLive(old, moved, ME, NOW), false);
    assert.equal(isTaskNotificationLive(row('task_overdue', moved), moved, ME, NOW), true);
  });
  test('dünkü task_due satırı (damga dün) bugün görünmez', () => {
    const t = task({ due_at: `${TODAY}T18:00:00+03:00` });
    const r = {
      ...row('task_due', t),
      dedupe_key: `task_due:${t.id}:2026-12-20`,
    };
    assert.equal(isTaskNotificationLive(r, t, ME, NOW), false);
  });
  test('görev okunamıyor (RLS / silinmiş) → gizli', () => {
    const t = task();
    assert.equal(isTaskNotificationLive(row('task_overdue', t), undefined, ME, NOW), false);
  });
  test('başka görevin satırı eşlenmez', () => {
    const t = task();
    const u = task();
    assert.equal(isTaskNotificationLive(row('task_overdue', t), u, ME, NOW), false);
  });
  test('damga ayrıştırma ve SQL epoch yuvarlaması', () => {
    const t = task();
    assert.equal(notificationStamp(row('task_overdue', t)), dueEpochStamp(t.due_at));
    assert.equal(
      notificationStamp({
        kind: 'task_overdue',
        entity_id: t.id,
        dedupe_key: 'bozuk',
      }),
      null,
    );
    assert.equal(dueEpochStamp('2026-12-20T07:00:00.6+00:00'), String(Date.parse('2026-12-20T07:00:01Z') / 1000));
    // Biçimi uymayan damga: yalnız güncel durum denetlenir
    assert.equal(isTaskNotificationLive({ kind: 'task_overdue', entity_id: t.id, dedupe_key: null }, t, ME, NOW), true);
  });
});

describe('NL-02 diğer türler etkilenmez', () => {
  for (const kind of ['task_reminder', 'task_assigned', 'lead_assigned', 'appointment_assigned', 'match_new', 'collection_opened', 'collection_appointment']) {
    test(`${kind}: görev tamamlanmış / görünmüyor olsa da görünür`, () => {
      const t = task({ status: 'done' });
      assert.equal(isTaskNotificationLive({ kind, entity_id: t.id, dedupe_key: `${kind}:${t.id}:x` }, t, ME, NOW), true);
      assert.equal(isTaskNotificationLive({ kind, entity_id: t.id, dedupe_key: `${kind}:${t.id}:x` }, undefined, ME, NOW), true);
    });
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// Sahte Supabase: tablolar bellekte; "tasks" okuması RLS'yi taklit eder (yalnız benim görebildiğim görevler döner).
// Desteklenen süzgeçler: eq, is, in, not(in), lt, order, limit, select(head/count).
// ---------------------------------------------------------------------------------------------------------------------
function fakeCtx({ notifications, tasks, rlsVisible }) {
  const calls = [];
  const taskIdBatches = [];
  const parseList = (v) => v.replace(/^\(|\)$/g, '').split(',');
  const from = (table) => {
    const filters = [];
    let head = false;
    let limit = Infinity;
    let order = null;
    const b = {
      select(_cols, opts) {
        head = Boolean(opts?.head);
        return b;
      },
      eq: (c, v) => (filters.push((r) => r[c] === v), b),
      is: (c, v) => (filters.push((r) => (r[c] ?? null) === v), b),
      in: (c, vs) => (table === 'tasks' && c === 'id' && taskIdBatches.push(vs.length), filters.push((r) => vs.includes(r[c])), b),
      not: (c, op, v) => (assert.equal(op, 'in'), filters.push((r) => !parseList(v).includes(r[c])), b),
      lt: (c, v) => (filters.push((r) => r[c] !== null && Date.parse(r[c]) < Date.parse(v)), b),
      order: (c, o) => ((order = [c, o?.ascending !== false]), b),
      limit: (n) => ((limit = n), b),
      then(res, rej) {
        calls.push(table);
        let src = table === 'notifications' ? notifications : table === 'tasks' ? tasks.filter((t) => rlsVisible(t)) : [];
        src = src.filter((r) => filters.every((f) => f(r)));
        if (order) {
          const [c, asc] = order;
          src = [...src].sort((x, y) => (x[c] < y[c] ? -1 : x[c] > y[c] ? 1 : 0) * (asc ? 1 : -1));
        }
        src = src.slice(0, limit);
        const out = head ? { data: null, count: src.length, error: null } : { data: src.map((r) => ({ ...r })), count: null, error: null };
        return Promise.resolve(out).then(res, rej);
      },
    };
    return b;
  };
  const supabase = { from, rpc: async () => ({ data: 0, error: null }) };
  return {
    calls,
    taskIdBatches,
    ctx: {
      supabase,
      org: { id: ORG },
      user: { id: ME },
      can: () => true,
      hasFeature: () => true,
    },
  };
}

function scenario() {
  seq = 100;
  const now = new Date();
  const today = localDate(now);
  const T = {
    overdue: task({
      title: 'Gerçek gecikme',
      due_at: new Date(now.getTime() - 2 * 86_400_000).toISOString(),
    }),
    dueToday: task({
      title: 'Bugün biten',
      due_at: `${today}T00:00:00+03:00`,
      all_day: true,
    }),
    done: task({
      title: 'Tamamlandı',
      status: 'done',
      due_at: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
    }),
    cancelled: task({
      title: 'İptal',
      status: 'cancelled',
      due_at: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
    }),
    reassigned: task({
      title: 'Devredildi',
      assigned_to: OTHER,
      created_by: ME,
      due_at: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
    }),
    postponed: task({
      title: 'İleri alındı',
      due_at: new Date(now.getTime() + 5 * 86_400_000).toISOString(),
    }),
    foreign: task({
      title: 'GİZLİ başka kullanıcı',
      assigned_to: OTHER,
      due_at: new Date(now.getTime() - 3 * 86_400_000).toISOString(),
    }),
  };
  // İleri alınan görevin bildirimi eski (geçmiş) son tarihle yazılmıştı
  const oldDue = new Date(now.getTime() - 4 * 86_400_000).toISOString();
  let id = 0;
  const n = (kind, t, { read = false, stamp, ageMin = 0 } = {}) => ({
    id: ++id,
    organization_id: ORG,
    user_id: ME,
    kind,
    entity_id: t.id,
    dedupe_key: `${kind}:${t.id}:${stamp ?? (kind === 'task_overdue' ? dueEpochStamp(t.due_at) : kind === 'task_due' ? today : 'x')}`,
    read_at: read ? new Date(now.getTime() - 60_000).toISOString() : null,
    created_at: new Date(now.getTime() - (100 - id) * 60_000 - ageMin * 60_000).toISOString(),
  });
  const notifications = [
    n('task_overdue', T.overdue),
    n('task_overdue', T.overdue, { stamp: '1' }), // aynı görevin eski son tarihli satırı (bayat)
    n('task_due', T.dueToday, { read: true }),
    n('task_overdue', T.done),
    n('task_overdue', T.cancelled),
    n('task_overdue', T.reassigned),
    n('task_overdue', T.postponed, { stamp: dueEpochStamp(oldDue) }),
    // Başka kullanıcıya ait görevin bildirimi bende kalmış (ör. eski atama): görev bana görünmüyor
    n('task_overdue', T.foreign),
    // Diğer türler: davranış değişmez (görev tamamlanmış olsa bile)
    n('task_reminder', T.done),
    n('task_assigned', T.done, { read: true }),
  ];
  notifications.reverse(); // en yeni önce gelsin diye sıralama sahte istemcide yapılır
  const tasks = Object.values(T);
  const rlsVisible = (t) => t.assigned_to === ME || t.created_by === ME;
  return { T, notifications, tasks, rlsVisible };
}

describe('NL-03 loadNotifications', () => {
  test('bayat gecikme / bugün bildirimleri listede yok; gerçekler ve diğer türler var; okundu korunur', async () => {
    const s = scenario();
    const { ctx } = fakeCtx(s);
    const res = await loadNotifications(ctx);
    assert.equal(res.ok, true);
    const byKind = res.items.map((i) => `${i.kind}:${i.detail}:${i.read}`).sort();
    assert.deepEqual(byKind, [
      'task_assigned:Tamamlandı:true',
      'task_due:Bugün biten:true',
      'task_overdue:Gerçek gecikme:false',
      'task_reminder:Tamamlandı:false',
    ]);
    for (const bad of ['Tamamlandı', 'İptal', 'Devredildi', 'İleri alındı']) {
      assert.ok(!res.items.some((i) => i.kind === 'task_overdue' && i.detail === bad), `${bad} gecikmesi görünmemeli`);
    }
    assert.ok(!JSON.stringify(res).includes('GİZLİ'), 'başka kullanıcının görev başlığı sızmaz');
    assert.equal(res.unread, 2, 'rozet: gerçek gecikme + hatırlatma');
  });

  test('20 satır sınırı süzmeden sonra uygulanır (bayat satırlar gerçekleri dışarıda bırakmaz)', async () => {
    const s = scenario();
    const now = Date.now();
    const extra = [];
    for (let i = 0; i < 25; i++) {
      extra.push({
        id: 1000 + i,
        organization_id: ORG,
        user_id: ME,
        kind: 'task_overdue',
        entity_id: s.T.done.id,
        dedupe_key: `task_overdue:${s.T.done.id}:${i}`,
        read_at: null,
        created_at: new Date(now + 60_000 + i).toISOString(), // en yeniler: hepsi bayat
      });
    }
    const { ctx } = fakeCtx({
      ...s,
      notifications: [...extra, ...s.notifications],
    });
    const res = await loadNotifications(ctx);
    assert.ok(res.items.some((i) => i.kind === 'task_overdue' && i.detail === 'Gerçek gecikme'));
    assert.ok(res.items.length <= 20);
    assert.equal(res.unread, 2);
  });
});

describe('NL-04 unreadCount (zil rozeti)', () => {
  test('önce: süzgeçsiz sayım 8 okunmamış olurdu; sonra: yalnız gerçek gecikme + hatırlatma = 2', async () => {
    const s = scenario();
    const rawUnread = s.notifications.filter((r) => r.read_at === null).length;
    assert.equal(rawUnread, 8, 'ham okunmamış (eski davranışın rozeti)');
    const { ctx } = fakeCtx(s);
    assert.equal(await unreadCount(ctx), 2);
  });
  test('okundu işaretli gerçek bildirim rozete girmez; okunmamış hâli girer', async () => {
    const s = scenario();
    const { ctx } = fakeCtx({
      ...s,
      notifications: s.notifications.map((r) => (r.kind === 'task_due' ? { ...r, read_at: null } : r)),
    });
    assert.equal(await unreadCount(ctx), 3);
  });
});

describe('NL-05 sızıntı yok', () => {
  test('başka kullanıcının görevi okunmaz: RLS görev döndürmezse rozet de saymaz', async () => {
    const s = scenario();
    const { ctx } = fakeCtx({ ...s, rlsVisible: () => false });
    // Yalnız görev dışı tür (task_reminder) sayılır
    assert.equal(await unreadCount(ctx), 1);
    const res = await loadNotifications(ctx);
    assert.deepEqual(
      res.items.filter((i) => i.kind === 'task_overdue' || i.kind === 'task_due'),
      [],
    );
  });
});

describe('NL-06 Bugün ekranı ile tutarlılık', () => {
  test('aynı görev kümesinde zildeki gecikme sayısı = Bugün gecikmiş sayısı', async () => {
    const s = scenario();
    const { ctx } = fakeCtx(s);
    const res = await loadNotifications(ctx);
    const now = new Date();
    const todayOverdue = s.tasks.filter(
      (t) => t.status === 'open' && t.assigned_to === ME && dueState({ dueAt: t.due_at, allDay: t.all_day, status: t.status }, now) === 'overdue',
    );
    const bellOverdue = new Set(res.items.filter((i) => i.kind === 'task_overdue').map((i) => i.href));
    assert.equal(bellOverdue.size, todayOverdue.length);
  });
});

describe('NL-07 rozet yoklamasının maliyeti', () => {
  const late = () => new Date(Date.now() - 2 * 86_400_000).toISOString();
  const unreadRow = (id, kind, t) => ({
    id,
    organization_id: ORG,
    user_id: ME,
    kind,
    entity_id: t.id,
    dedupe_key: `${kind}:${t.id}:${kind === 'task_overdue' ? dueEpochStamp(t.due_at) : 'x'}`,
    read_at: null,
    created_at: new Date(Date.now() - id * 1000).toISOString(),
  });

  test('okunmamış zamanlı bildirim yoksa görev sorgusu atılmaz (2 sorgu)', async () => {
    seq = 5000;
    const t = task({ due_at: late() });
    const { ctx, calls } = fakeCtx({ notifications: [unreadRow(1, 'task_reminder', t)], tasks: [t], rlsVisible: () => true });
    assert.equal(await unreadCount(ctx), 1);
    assert.deepEqual(calls, ['notifications', 'notifications'], 'görev tablosu sorgulanmaz');
  });

  test('1200 açık gecikmiş görev: görev sorgusu yalnız bildirimi olan görevlerle sınırlı ve sayım doğru', async () => {
    seq = 6000;
    const tasks = Array.from({ length: 1200 }, () => task({ due_at: late() }));
    // Bildirimi olan görevler listenin farklı yerlerinden (eski "son tarihe göre ilk 1000" kesmesinin dışında kalanlar dahil)
    const picked = [0, 500, 999, 1000, 1100, 1199].map((k) => tasks[k]);
    const done = { ...tasks[1150], status: 'done' };
    const all = tasks.map((t) => (t.id === done.id ? done : t));
    const notifications = [
      ...picked.map((t, k) => unreadRow(k + 1, 'task_overdue', t)),
      unreadRow(50, 'task_overdue', done),
      unreadRow(51, 'lead_assigned', task()),
    ];
    const { ctx, calls, taskIdBatches } = fakeCtx({ notifications, tasks: all, rlsVisible: () => true });
    assert.equal(await unreadCount(ctx), picked.length + 1, '6 gerçek gecikme + 1 talep; tamamlanan görevinki sayılmaz');
    assert.deepEqual(calls, ['notifications', 'notifications', 'tasks']);
    assert.deepEqual(taskIdBatches, [7], 'yalnız 7 görev kimliği sorulur');
  });

  test('çok sayıda farklı görev: kimlikler 200lük parçalarla sorulur, hepsi sayılır', async () => {
    seq = 9000;
    const tasks = Array.from({ length: 450 }, () => task({ due_at: late() }));
    const notifications = tasks.map((t, k) => unreadRow(k + 1, 'task_overdue', t));
    const { ctx, calls, taskIdBatches } = fakeCtx({ notifications, tasks, rlsVisible: () => true });
    assert.equal(await unreadCount(ctx), 450);
    assert.equal(calls.filter((c) => c === 'tasks').length, 3);
    assert.deepEqual(taskIdBatches, [200, 200, 50]);
  });
});
