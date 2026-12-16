/**
 * T-13 / T-14 · Görev işlem düğmeleri veritabanı kuralının aynası mı (src/modules/crm/task-actions.ts).
 *
 * Beklentiler bu dosyada SQL'den BAĞIMSIZ olarak yeniden yazılır (kâhin) ve yardımcıyla tam matriste karşılaştırılır:
 *   rol (owner / admin / agent / editor / viewer) × kapsam (own / own_pool / all) × sorumlu (kendisi / başkası / yok)
 *   × oluşturan (kendisi / başkası) × durum (open / done / cancelled) × müşteri görünür mü × paket (yazılabilir / salt okunur)
 *
 * Kaynak satırlar:
 *   [VIS]  supabase/pending/20270308000001_task_scope.sql:38-44   crm_task_visible_for: p_org ∈ all_orgs VEYA
 *          ((uid ∈ {assigned, created} VEYA (assigned null VE org ∈ pool_orgs)) VE (müşteri yok VEYA crm_customer_visible))
 *   [ALL]  supabase/pending/20261209000001_customer_management.sql:410-415  crm_all_org_ids: role in (owner, admin) VEYA agent_scope = 'all'
 *   [POOL] supabase/pending/20261209000001_customer_management.sql:426-430  crm_pool_org_ids: agent_scope = 'own_pool' (kapsam değeri 'own_pool')
 *   [MGR]  supabase/pending/20270215000001_assignment_scope.sql:27-31  crm_manager_org_ids: role in (owner, admin)
 *   [READ] 20270308000001_task_scope.sql:64-70  tasks_read: leads.read + crm_task_org_ids(false) + [VIS]
 *   [SAVE] 20270308000001_task_scope.sql:117-140, 153-158  crm_save_task (mevcut): leads.update + [VIS] + crm_task_org_ids(true)
 *          + abonelik can_write + status = 'open'
 *   [NEW]  20270308000001_task_scope.sql:102-115, 133-140  crm_save_task (yeni): leads.create + yazılabilir paket; sorumlu varsayılan kendisi
 *   [ASG]  20270308000001_task_scope.sql:183-192  yönetici değilse: yeni görev yalnız kendine; mevcut görevde sorumlu değişmez,
 *          tek istisna sorumlusuz → kendisi
 *   [STAT] 20270308000001_task_scope.sql:277-304  crm_set_task_status: leads.update + crm_task_org_ids(false) + [VIS];
 *          'open' (yeniden açma) ayrıca yazılabilir paket + abonelik
 *   [PERM] supabase/migrations/20260926000002_v2_tenancy.sql:157-184  rol yetkileri (editor: leads.* yok; viewer: yalnız leads.read)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assigneeField,
  assigneeToSend,
  canAssignNewTask,
  canCreateTask,
  isTaskManager,
  seesAllTasks,
  taskActions,
  taskVisibleFor,
} from '@/modules/crm/task-actions';
import { ROLE_PERMISSIONS, ROLES } from '@/platform/auth/permissions';

const ME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const SCOPES = ['own', 'own_pool', 'all'];
const STATUSES = ['open', 'done', 'cancelled'];

const actorOf = (role, scope, { writable = true, readable = true } = {}) => ({
  userId: ME,
  role,
  scope,
  leadsRead: ROLE_PERMISSIONS[role].includes('leads.read'),
  leadsCreate: ROLE_PERMISSIONS[role].includes('leads.create'),
  leadsUpdate: ROLE_PERMISSIONS[role].includes('leads.update'),
  packageReadable: readable,
  packageWritable: writable && readable,
});

// ---------------------------------------------------------------------------------------------------------------------
// Kâhin: SQL'in düz çevirisi (yardımcıdan bağımsız)
// ---------------------------------------------------------------------------------------------------------------------
function oracle(role, scope, task, pkg) {
  const perm = (p) => ROLE_PERMISSIONS[role].includes(p); // [PERM]
  const inAll = role === 'owner' || role === 'admin' || scope === 'all'; // [ALL]
  const inPool = scope === 'own_pool'; // [POOL]
  const mgr = role === 'owner' || role === 'admin'; // [MGR]
  const vis = inAll || ((ME === task.assignedTo || ME === task.createdBy || (task.assignedTo === null && inPool)) && task.customerVisible); // [VIS]
  const read = perm('leads.read') && pkg.readable && vis; // [READ]
  // [SAVE]: içerik düzenleme; okunamayan görev arayüzde hiç listelenmez
  const save = read && perm('leads.update') && vis && pkg.writable && task.status === 'open';
  // [STAT]
  const statusTo = (target) => read && perm('leads.update') && pkg.readable && vis && (target !== 'open' || pkg.writable);
  // [ASG]: sorumlu değişikliği yalnız [SAVE] geçerse
  const assignTo = (target) => save && (mgr || (task.assignedTo === null && target === ME) || target === task.assignedTo);
  return {
    view: read,
    edit: save,
    complete: task.status === 'open' && statusTo('done'),
    cancel: task.status === 'open' && statusTo('cancelled'),
    reopen: task.status !== 'open' && statusTo('open'),
    // "Üstlen": sorumlusuz görevi kendine (sorumlu zaten başkasıysa üstlenme yok)
    claim: task.assignedTo === null && assignTo(ME),
    // Serbest atama: her hedefe (üçüncü kişi ve sorumlusuz bırakma) izin varsa
    reassign: assignTo('00000000-0000-4000-8000-000000000003') && assignTo(null) && assignTo(OTHER),
  };
}

function* matrix() {
  for (const role of ROLES)
    for (const scope of SCOPES)
      for (const assignedTo of [ME, OTHER, null])
        for (const createdBy of [ME, OTHER])
          for (const status of STATUSES)
            for (const customerVisible of [true, false])
              for (const pkg of [
                { readable: true, writable: true },
                { readable: true, writable: false },
                { readable: false, writable: false },
              ])
                yield { role, scope, task: { assignedTo, createdBy, status, customerVisible }, pkg };
}

describe('T-13 görev işlemleri = veritabanı kuralı', () => {
  test('TK-01 tam matris: yardımcı kâhinle (SQL çevirisi) her hücrede aynı kararı verir', () => {
    let n = 0;
    for (const { role, scope, task, pkg } of matrix()) {
      const got = taskActions(actorOf(role, scope, pkg), task);
      const want = oracle(role, scope, task, pkg);
      assert.deepEqual(
        got,
        want,
        `${role}/${scope} sorumlu=${task.assignedTo === ME ? 'ben' : task.assignedTo ? 'başkası' : 'yok'} oluşturan=${task.createdBy === ME ? 'ben' : 'başkası'} ${task.status} müşteri=${task.customerVisible} paket=${JSON.stringify(pkg)}`,
      );
      n++;
    }
    assert.equal(n, 5 * 3 * 3 * 2 * 3 * 2 * 3);
  });

  test('TK-02 görünürlük [VIS]: "Tümü" ve yönetici her şeyi; havuz yalnız sorumlusuzu; ilgisiz danışman hiçbir şeyi', () => {
    const t = (assignedTo, createdBy = OTHER, customerVisible = true) => ({ assignedTo, createdBy, status: 'open', customerVisible });
    for (const role of ['owner', 'admin']) for (const scope of SCOPES) assert.equal(taskVisibleFor(actorOf(role, scope), t(OTHER, OTHER, false)), true);
    assert.equal(taskVisibleFor(actorOf('agent', 'all'), t(OTHER, OTHER, false)), true, 'Tümü: müşteri koşulu aranmaz');
    assert.equal(taskVisibleFor(actorOf('agent', 'own'), t(OTHER)), false);
    assert.equal(taskVisibleFor(actorOf('agent', 'own'), t(null)), false, 'TV-04: havuz kapalı, sorumlusuz görev görünmez');
    assert.equal(taskVisibleFor(actorOf('agent', 'own'), t(null, ME)), true, 'oluşturan görür');
    assert.equal(taskVisibleFor(actorOf('agent', 'own_pool'), t(null)), true, 'TV-05: havuz');
    assert.equal(taskVisibleFor(actorOf('agent', 'own_pool'), t(null, OTHER, false)), false, 'TV-05: görünmeyen müşteriye bağlı havuz görevi');
    assert.equal(taskVisibleFor(actorOf('agent', 'own_pool'), t(OTHER)), false);
    assert.equal(taskVisibleFor(actorOf('agent', 'own'), t(ME, OTHER, false)), false, 'TV-01: müşterisi devredilen eski sorumlu');
    assert.equal(seesAllTasks(actorOf('viewer', 'all')), true, 'crm_all_org_ids role yetkisine bakmaz');
  });

  test('TK-03 [all] danışman: başkasının görevini görür, içeriğini düzenler, tamamlar; devredemez ve üstlenemez (TA-01, TV-06)', () => {
    const a = taskActions(actorOf('agent', 'all'), { assignedTo: OTHER, createdBy: OTHER, status: 'open' });
    assert.deepEqual(a, { view: true, edit: true, complete: true, cancel: true, reopen: false, claim: false, reassign: false });
  });

  test('TK-04 sorumlusuz görev: [all] ve [own_pool] danışman düzenler ve ÜSTLENİR; [own] ilgisiz danışman görmez (TA-06, TV-04)', () => {
    const pool = { assignedTo: null, createdBy: OTHER, status: 'open' };
    for (const scope of ['all', 'own_pool']) {
      const a = taskActions(actorOf('agent', scope), pool);
      assert.equal(a.edit, true, `${scope}: düzenle`);
      assert.equal(a.claim, true, `${scope}: üstlen`);
      assert.equal(a.reassign, false, `${scope}: başkasına atayamaz`);
    }
    assert.equal(taskActions(actorOf('agent', 'own'), pool).view, false);
    // [own] oluşturan danışman: yönetici sorumluyu kaldırdıysa görür ve kendine geri alabilir
    const mine = taskActions(actorOf('agent', 'own'), { ...pool, createdBy: ME });
    assert.equal(mine.edit && mine.claim, true);
    // Kapanmış görev düzenlenmez / üstlenilmez; yeniden açılabilir
    const closed = taskActions(actorOf('agent', 'all'), { ...pool, status: 'done' });
    assert.deepEqual([closed.edit, closed.claim, closed.reopen, closed.complete], [false, false, true, false]);
  });

  test('TK-05 danışmanın kendi görevi: her kapsamda düzenler, kapatır, yeniden açar; sorumlusunu değiştiremez (TA-02, TA-04)', () => {
    for (const scope of SCOPES) {
      const a = taskActions(actorOf('agent', scope), { assignedTo: ME, createdBy: OTHER, status: 'open' });
      assert.deepEqual(a, { view: true, edit: true, complete: true, cancel: true, reopen: false, claim: false, reassign: false }, scope);
    }
  });

  test('TK-06 sahip / yönetici her kapsamda serbest atar (TA-05); editör hiçbir şey görmez; izleyici yalnız görür', () => {
    for (const role of ['owner', 'admin'])
      for (const scope of SCOPES)
        for (const assignedTo of [ME, OTHER, null]) {
          const a = taskActions(actorOf(role, scope), { assignedTo, createdBy: OTHER, status: 'open' });
          assert.equal(a.reassign && a.edit, true, `${role}/${scope}`);
          assert.equal(a.claim, assignedTo === null);
        }
    for (const scope of SCOPES) {
      assert.equal(taskActions(actorOf('editor', scope), { assignedTo: ME, createdBy: ME, status: 'open' }).view, false, 'editör: leads.read yok');
      const v = taskActions(actorOf('viewer', scope), { assignedTo: ME, createdBy: ME, status: 'open' });
      assert.deepEqual(v, { view: true, edit: false, complete: false, cancel: false, reopen: false, claim: false, reassign: false });
    }
  });

  test('TK-07 paket / abonelik: salt okunurda kapatma açık, düzenleme / üstlenme / yeniden açma / yeni görev kapalı', () => {
    const ro = actorOf('agent', 'all', { writable: false });
    const open = taskActions(ro, { assignedTo: null, createdBy: OTHER, status: 'open' });
    assert.deepEqual([open.complete, open.cancel, open.edit, open.claim], [true, true, false, false]);
    assert.equal(taskActions(ro, { assignedTo: ME, createdBy: ME, status: 'done' }).reopen, false);
    assert.equal(canCreateTask(ro), false);
    assert.equal(taskActions(actorOf('owner', 'all', { readable: false }), { assignedTo: ME, createdBy: ME, status: 'open' }).view, false, 'paket yok');
  });

  test('TK-08 yeni görev [NEW]/[ASG]: açabilen herkes; serbest sorumlu yalnız yönetici', () => {
    for (const role of ROLES)
      for (const scope of SCOPES) {
        const a = actorOf(role, scope);
        const create = ROLE_PERMISSIONS[role].includes('leads.create');
        assert.equal(canCreateTask(a), create, `${role}/${scope}`);
        assert.equal(canAssignNewTask(a), create && isTaskManager(a), `${role}/${scope}`);
      }
  });
});

describe('T-14 sorumlu alanı yalnız doğruyken "Görev size atanır"', () => {
  const task = (assignedTo, extra = {}) => ({ assignedTo, createdBy: OTHER, status: 'open', assigneeName: assignedTo === OTHER ? 'Ayşe' : null, ...extra });

  test('TS-01 danışmanın YENİ görevi: "Görev size atanır" (veritabanı kendisine atar); yöneticide seçim', () => {
    for (const scope of SCOPES) {
      assert.deepEqual(assigneeField(actorOf('agent', scope), null), { kind: 'fixed', text: 'Görev size atanır' });
      for (const role of ['owner', 'admin']) assert.deepEqual(assigneeField(actorOf(role, scope), null), { kind: 'select' });
    }
  });

  test('TS-02 düzenlemede "Görev size atanır" HİÇ çıkmaz: başkasının görevi onun adıyla, kendi görevi "Siz", sorumlusuz görev üstlenme seçimi', () => {
    for (const scope of SCOPES) {
      const agent = actorOf('agent', scope);
      for (const t of [task(OTHER), task(ME), task(null), task(null, { createdBy: ME })]) {
        const f = assigneeField(agent, t);
        assert.notEqual(f.kind === 'fixed' && f.text, 'Görev size atanır', `${scope} ${t.assignedTo}`);
      }
      assert.equal(assigneeField(agent, task(ME)).text, 'Siz');
    }
    const other = assigneeField(actorOf('agent', 'all'), task(OTHER));
    assert.equal(other.kind, 'fixed');
    assert.equal(other.text, 'Ayşe');
    assert.match(other.hint, /yalnız ofis sahibi ya da yöneticisi/);
    assert.deepEqual(assigneeField(actorOf('agent', 'all'), task(null)), { kind: 'claim' });
    assert.deepEqual(assigneeField(actorOf('agent', 'own_pool'), task(null)), { kind: 'claim' });
    // Yönetici başkasının görevinde de seçim görür (sabit metin yok)
    for (const role of ['owner', 'admin']) assert.deepEqual(assigneeField(actorOf(role, 'own'), task(OTHER)), { kind: 'select' });
    // Salt okunur pakette düzenleyici sorumluyu değiştirmez
    assert.equal(assigneeField(actorOf('owner', 'all', { writable: false }), task(OTHER)).kind, 'fixed');
  });

  test('TS-03 gönderilen sorumlu: yalnız veritabanının kabul edeceği değişiklik', () => {
    const sel = { kind: 'select' };
    assert.equal(assigneeToSend(sel, task(OTHER), null, ME), null, 'yönetici sorumlusuz bırakır');
    assert.equal(assigneeToSend(sel, null, OTHER, ME), OTHER);
    const claim = { kind: 'claim' };
    assert.equal(assigneeToSend(claim, task(null), ME, ME), ME, 'üstlen');
    assert.equal(assigneeToSend(claim, task(null), null, ME), undefined, 'ortakta kalır: alan gönderilmez');
    assert.equal(assigneeToSend(claim, task(null), OTHER, ME), undefined, 'başkasına asla');
    const fixed = { kind: 'fixed', text: 'Görev size atanır' };
    assert.equal(assigneeToSend(fixed, null, ME, ME), undefined, 'yeni görev: veritabanı kendisine atar');
    assert.equal(assigneeToSend({ kind: 'fixed', text: 'Ayşe' }, task(OTHER), OTHER, ME), undefined);
  });
});

describe('TK-09 bağlam → işlem yapan eşlemesi (abonelik kısıtı)', () => {
  test('kısıtlı abonelikte (can_write = false) düzenle / üstlen / yeniden aç / yeni görev gizlenir; tamamla ve iptal açık kalır', async () => {
    const { taskActorFor } = await import('../../src/modules/crm/tasks.ts');
    const ctx = {
      user: { id: 'u1' },
      role: 'agent',
      can: () => true,
      hasFeature: () => true,
      canUseFeature: () => true,
    };
    const open = taskActorFor(ctx, 'all', true);
    const restricted = taskActorFor(ctx, 'all', false);
    assert.equal(open.packageWritable, true);
    assert.equal(restricted.packageWritable, false);
    assert.equal(taskActorFor(ctx, 'all').packageWritable, true, 'varsayılan: yazılabilir (karar yine veritabanında)');
    const { taskActions, canCreateTask } = await import('../../src/modules/crm/task-actions.ts');
    const task = { assignedTo: null, createdBy: 'u2', status: 'open' };
    const a = taskActions(restricted, task);
    assert.deepEqual([a.edit, a.claim, a.complete, a.cancel], [false, false, true, true]);
    assert.equal(taskActions(restricted, { ...task, status: 'done' }).reopen, false);
    assert.equal(canCreateTask(restricted), false);
    assert.equal(taskActions(open, task).claim, true);
  });
});
