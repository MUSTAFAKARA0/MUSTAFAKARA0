/**
 * Tekrarlayan görev: form kuralları, sonuç iletileri, tekrar sütunları olmayan veritabanı ve geçişin eski tanımlara bağlılığı.
 * Veritabanı davranışı tests/security/task-repeat.test.mjs (TR-01…), ekran tests/e2e/task-repeat.spec.ts içindedir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repeatNote, taskInputSchema, toTaskInput } from '../../src/modules/crm/tasks-schema.ts';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const hata = (d) => {
  const r = taskInputSchema.safeParse({ title: 'Kira', ...d });
  return r.success ? null : [r.error.issues[0].path[0], r.error.issues[0].message];
};

describe('form', () => {
  test('tekrar son tarih ister; bitiş son tarihten önce olamaz; alan gönderilmezse eklenmez', () => {
    assert.deepEqual(hata({ repeat: 'weekly' }), ['repeat', 'Tekrar için son tarih seçin.']);
    assert.deepEqual(hata({ repeat: 'weekly', dueDate: '2027-01-31', repeatUntil: '2027-01-30' }), ['repeatUntil', 'Bitiş, son tarihten önce olamaz.']);
    assert.deepEqual(hata({ repeat: 'weekly', dueDate: '2027-01-31', repeatUntil: '2027-02-30' }), ['repeatUntil', 'Geçerli bir tarih seçin.']);
    assert.deepEqual(hata({ repeat: 'weekly', dueDate: '2027-01-31', repeatUntil: '2101-01-01' }), ['repeatUntil', 'Geçerli bir tarih seçin.']);
    assert.equal(hata({ repeat: 'yearly', dueDate: '2027-01-31' })[0], 'repeat');
    for (const d of [{ repeat: 'monthly', dueDate: '2027-01-31', repeatUntil: '2027-01-31' }, { repeat: 'daily', dueDate: '2027-01-31', repeatUntil: '' }, { repeat: 'none' }]) assert.equal(hata(d), null, JSON.stringify(d));
    const d = taskInputSchema.parse({ title: 'Kira' });
    assert.ok(!('repeat' in d) && !('repeatUntil' in d), 'eski veritabanında alan gönderilmez');
  });
  test('kayıtlı görev düzenleyiciye tekrarıyla gelir', () => {
    const t = { title: 'Kira', notes: null, dueAt: '2027-01-30T21:00:00Z', allDay: true, remindAt: null, priority: 'normal', assignedTo: null, customerId: null, leadId: null, propertyId: null, appointmentId: null };
    assert.deepEqual([toTaskInput(t).repeat, toTaskInput(t).repeatUntil], ['none', '']);
    const r = toTaskInput({ ...t, repeat: 'monthly', repeatUntil: '2027-12-31' });
    assert.deepEqual([r.dueDate, r.repeat, r.repeatUntil], ['2027-01-31', 'monthly', '2027-12-31']);
  });
});

test('sonuç iletisi her durumu söyler; tek seferlik görevde ve geri almada ek ileti yok', () => {
  const now = new Date('2027-01-31T10:00:00+03:00');
  assert.equal(repeatNote({ state: 'opened', dueAt: '2027-02-27T21:00:00Z', allDay: true }, now), 'Sıradaki görev açıldı: 28 Şub.');
  assert.equal(repeatNote({ state: 'opened', dueAt: '2027-02-01T06:00:00Z', allDay: false }, now), 'Sıradaki görev açıldı: Yarın 09:00.');
  assert.match(repeatNote({ state: 'ended' }), /sonuna gelindi/);
  assert.match(repeatNote({ state: 'restricted' }), /Paketiniz/);
  assert.match(repeatNote({ state: 'customer' }), /Müşteri silindiği/);
  assert.match(repeatNote({ state: 'kept' }), /artık tekrarlanmaz/);
  assert.match(repeatNote({ state: 'resumed' }), /tekrar bu görevde sürer/);
  assert.match(repeatNote({ state: 'stopped' }), /bu görev de tekrarlanmaz.*Düzenle/);
  for (const r of [null, undefined, { state: 'undone' }]) assert.equal(repeatNote(r), undefined);
});

/** Sahte sorgu: `eski` ise tekrar sütunlarını isteyen okuma 42703 (sütun yok) döner */
function sahteCtx(eski) {
  const secilen = [];
  const from = (table) => {
    let sutun = '';
    const b = {
      then: (ok, bad) =>
        Promise.resolve(
          eski && table === 'tasks' && sutun.includes('repeat_rule')
            ? { data: null, error: { code: '42703', message: 'column tasks.repeat_rule does not exist' } }
            : { data: table === 'tasks' ? [{ id: 't1', title: 'Kira', status: 'open', priority: 'normal', all_day: true, due_at: '2027-01-30T21:00:00Z', customer_id: null, version: 1, ...(eski ? {} : { repeat_rule: 'monthly', repeat_until: '2027-12-31' }) }] : [], error: null },
        ).then(ok, bad),
    };
    for (const m of ['eq', 'is', 'in', 'gte', 'lt', 'filter', 'order', 'limit', 'maybeSingle', 'single']) b[m] = () => b;
    b.select = (s) => {
      sutun = s;
      if (table === 'tasks') secilen.push(s);
      return b;
    };
    return b;
  };
  return {
    secilen,
    ctx: { supabase: { from, rpc: async () => ({ data: [], error: null }) }, user: { id: 'u1' }, org: { id: 'o1' }, role: 'owner', can: () => true, hasFeature: () => true, canUseFeature: () => true },
  };
}

describe('tekrar sütunları olmayan veritabanı', () => {
  // Sıra önemli: sütunlar görülünce yanıt kısa süre saklanır
  test('liste onlarsız okunur, düzenleyici alanı gizler', async () => {
    const { getTaskAccess, listTasks } = await import('../../src/modules/crm/tasks.ts');
    const { ctx, secilen } = sahteCtx(true);
    const r = await listTasks(ctx, {});
    assert.equal(r.available, true, 'görevler gizlenmez');
    assert.deepEqual([r.tasks[0].title, r.tasks[0].repeat, r.tasks[0].repeatUntil], ['Kira', null, null]);
    assert.equal(secilen.length, 2);
    assert.doesNotMatch(secilen[1], /repeat_/);
    assert.equal((await getTaskAccess(ctx)).actor.repeat, false);
  });
  test('sütunlar varken tekrar okunur ve alan açılır', async () => {
    const { getTaskAccess, listTasks } = await import('../../src/modules/crm/tasks.ts');
    const { ctx } = sahteCtx(false);
    const r = await listTasks(ctx, {});
    assert.deepEqual([r.tasks[0].repeat, r.tasks[0].repeatUntil], ['monthly', '2027-12-31']);
    assert.equal((await getTaskAccess(ctx)).actor.repeat, true);
  });
  test('geçiş geri alınınca çalışan sunucu alanı bir dakika içinde gizler', async (t) => {
    const { getTaskAccess } = await import('../../src/modules/crm/tasks.ts');
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 120_000 });
    assert.equal((await getTaskAccess(sahteCtx(false).ctx)).actor.repeat, true);
    t.mock.timers.tick(61_000);
    assert.equal((await getTaskAccess(sahteCtx(true).ctx)).actor.repeat, false);
    assert.equal((await getTaskAccess(sahteCtx(false).ctx)).actor.repeat, true);
  });
});

describe('geçiş', () => {
  const ts = read('supabase/pending/20270308000001_task_scope.sql');
  const tr = read('supabase/pending/20270625000001_task_repeat.sql');
  const geri = read('supabase/ops/task_repeat/05_rollback.sql');
  const fn = (sql, ad) => {
    const i = sql.indexOf(`create or replace function public.${ad}(`);
    assert.ok(i >= 0, ad);
    return sql.slice(i, sql.indexOf('$$;\n', i) + 4);
  };
  test('görev fonksiyonlarının yetki, görünürlük ve atama satırları task_scope tanımındaki gibidir; geri dönüş birebir', () => {
    for (const ad of ['crm_save_task', 'crm_set_task_status']) {
      assert.equal(fn(geri, ad), fn(ts, ad), `${ad}: 05 önceki tanıma döner`);
      const yeni = new Set(fn(tr, ad).split('\n'));
      const kalkan = fn(ts, ad).split('\n').filter((l) => !yeni.has(l));
      for (const l of kalkan) assert.doesNotMatch(l, /permission|visible|org_ids|forbidden|assigned_to is distinct|entitlement/, `${ad}: ${l}`);
      assert.ok(kalkan.length <= 6, `${ad}: ${kalkan.length} satır değişti`);
    }
  });
});
