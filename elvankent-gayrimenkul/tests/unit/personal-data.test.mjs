/**
 * KV-EXP · Kişisel veri dosyası: hata ve sayfalama davranışı (src/modules/crm/personal-data.ts). Kapsam, yetki ve kiracı sınırı
 * gerçek veritabanında: tests/security/personal-data-export.test.mjs (PDX).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectPersonalData } from '../../src/modules/crm/personal-data.ts';

/** Etkin ofis denetimi (`customers.id`) varsayılan olarak geçer. Tabloya göre yanıt veren sahte istemci; `answer(table, { ids, from })` → { data, error } */
function fake(leads, answer = () => ({ data: [], error: null }), own = { data: [{ id: 'c' }], error: null }) {
  const calls = [];
  return {
    calls,
    rpc: async () => ({ data: { format: 'karays.customer.v1', leads }, error: null }),
    from(table) {
      const q = { table, columns: '', ids: null, from: 0 };
      calls.push(q);
      const b = {
        select: (c) => ((q.columns = c), b),
        eq: () => b,
        order: () => b,
        in: (_c, ids) => ((q.ids = ids), b),
        range: (from) => ((q.from = from), b),
        then: (res, rej) => Promise.resolve(table === 'customers' && q.columns === 'id' ? own : answer(table, q)).then(res, rej),
      };
      return b;
    },
  };
}
const lead = (i) => ({ id: `l${i}`, message: `m${i}` });

describe('KV-EXP kişisel veri dosyası (birim)', () => {
  test('PDU-01 eski şema: tablo ya da sütun yoksa bölüm eklenmez, dosya verilir', async () => {
    for (const code of ['42P01', '42703', 'PGRST205']) {
      const r = await collectPersonalData(fake([lead(1)], () => ({ data: null, error: { code } })), 'o', 'c');
      assert.deepEqual(r, { status: 'ok', payload: { format: 'karays.customer.v1', leads: [lead(1)] } }, code);
    }
  });

  test('PDU-02 başka bir okuma hatası: eksik dosya verilmez, bölüm adı döner', async () => {
    const sections = { search_criteria: 'search_criteria', tasks: 'tasks', customers: 'marketing_consent', leads: 'lead_outcomes', lead_stage_events: 'stage_history', collection_feedback: 'presentation_link_feedback', collection_appointment_requests: 'presentation_appointment_requests' };
    for (const [table, section] of Object.entries(sections)) {
      const db = fake([lead(1)], (t) => (t === table ? { data: null, error: { code: '57014' } } : { data: [], error: null }));
      assert.deepEqual(await collectPersonalData(db, 'o', 'c'), { status: 'incomplete', section, code: '57014' }, table);
    }
    // İlişki / önbellek hatası eski şema sayılmaz
    for (const code of ['PGRST200', 'PGRST204']) {
      const db = fake([lead(1)], (t) => (t === 'collection_feedback' ? { data: null, error: { code } } : { data: [], error: null }));
      assert.deepEqual(await collectPersonalData(db, 'o', 'c'), { status: 'incomplete', section: 'presentation_link_feedback', code });
    }
  });

  test('PDU-03 kapı reddederse başka tablo okunmaz', async () => {
    const db = fake([]);
    db.rpc = async () => ({ data: null, error: { code: 'P0002' } });
    assert.deepEqual(await collectPersonalData(db, 'o', 'c'), { status: 'not_found' });
    assert.deepEqual(db.calls.map((c) => c.table), ['customers'], 'yalnız etkin ofis denetimi');
  });

  test('PDU-06 müşteri etkin ofiste değilse dışa aktarma çağrılmaz; denetim okunamazsa 404 değil eksik', async () => {
    for (const [own, expected] of [
      [{ data: [], error: null }, { status: 'not_found' }],
      [{ data: null, error: { code: '42501' } }, { status: 'not_found' }],
      [{ data: null, error: { code: '57014' } }, { status: 'incomplete', section: 'customer', code: '57014' }],
    ]) {
      const db = fake([], undefined, own);
      db.rpc = async () => assert.fail('dışa aktarma çağrılmamalı');
      assert.deepEqual(await collectPersonalData(db, 'o', 'c'), expected);
    }
  });

  test('PDU-07 ölçüt, görev ve sunum tepkileri 1000 satırda kesilmez', async () => {
    const paged = { search_criteria: 'search_criteria', tasks: 'tasks', collection_feedback: 'presentation_link_feedback' };
    const all = Array.from({ length: 1001 }, (_, i) => ({ title: `t${i}` }));
    const db = fake([], (t, q) => ({ data: t in paged ? all.slice(q.from, q.from + 1000) : [], error: null }));
    const r = await collectPersonalData(db, 'o', 'c');
    for (const key of Object.values(paged)) assert.equal(r.payload[key].length, 1001, key);
  });

  test('PDU-04 çok talep ve uzun geçmiş: kimlikler parçalanır, 1000 satırın ötesi de okunur', async () => {
    const leads = Array.from({ length: 150 }, (_, i) => lead(i));
    const events = Array.from({ length: 2300 }, () => ({ lead_id: 'l0', from_stage_id: null, to_stage_id: 's1', outcome: null, lost_reason: null, created_at: 't' }));
    const db = fake(leads, (t, q) => {
      if (t === 'lead_stage_events') return { data: q.ids.includes('l0') ? events.slice(q.from, q.from + 1000) : [], error: null };
      if (t === 'pipeline_stages') return { data: [{ id: 's1', name: 'Yeni' }], error: null };
      return { data: [], error: null };
    });
    const r = await collectPersonalData(db, 'o', 'c');
    assert.equal(r.status, 'ok');
    assert.equal(r.payload.leads.length, 150);
    assert.equal(r.payload.leads[0].stage_history.length, 2300);
    assert.equal(r.payload.leads[0].stage_history[0].to, 'Yeni');
    assert.deepEqual(r.payload.leads[149].stage_history, []);
    assert.ok(db.calls.every((c) => !c.ids || c.ids.length <= 100));
  });

  test('PDU-05 uç: eksik dosyada 503 döner ve indirme denetime yazılmaz', () => {
    const src = readFileSync(new URL('../../src/app/api/admin/musteriler/[id]/kisisel-veri/route.ts', import.meta.url), 'utf8');
    const incomplete = src.indexOf("file.status === 'incomplete'");
    assert.ok(incomplete > 0 && incomplete < src.indexOf("action: 'data.exported'"));
    assert.match(src.slice(incomplete, src.indexOf("action: 'data.exported'")), /status: 503/);
    assert.ok(src.indexOf("ctx.can('data.export')") < src.indexOf('collectPersonalData(ctx.supabase, ctx.org.id, id)'), 'önce yetki');
  });
});
