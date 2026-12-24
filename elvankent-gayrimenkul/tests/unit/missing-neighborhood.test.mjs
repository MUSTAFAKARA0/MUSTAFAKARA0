/**
 * "Mahallem listede yok" bildirimi: yalnız ofisin kendi kaydına yazar, ortak mahalle listesine dokunmaz; bildirim tablosu yoksa
 * (geçiş uygulanmamış) açıkça "alınamıyor" der. Gerçek modül ve istemci, sahte PostgREST.
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const { missingReportsAvailable, saveMissingNeighborhood } = await import('@/modules/properties/missing-neighborhood');

const TABLE = 'missing_neighborhood_reports';
const fail = (status, code, message) => ({ status, body: { code, message, details: null, hint: null } });
const NO_TABLE = fail(404, 'PGRST205', `Could not find the table 'public.${TABLE}' in the schema cache`);
const input = { propertyId: uuid(5), districtId: 7, name: '  Yeni   Mahalle ' };

function setup(answer, property = [{ id: uuid(5) }]) {
  const fake = postgrestFake((call) => (call.table === 'properties' ? property : answer(call)));
  return { calls: fake.calls, ctx: { supabase: fake.supabase, org: { id: uuid(1) }, user: { id: uuid(2) } } };
}

describe('eksik mahalle bildirimi', () => {
  test('MN-01 bildirim ofisin kaydına düşer; neighborhoods tablosuna istek gitmez', async () => {
    const { ctx, calls } = setup(() => []);
    assert.deepEqual(await saveMissingNeighborhood(ctx, input), { name: 'Yeni Mahalle' });
    const post = calls.find((c) => c.method === 'POST');
    assert.equal(post.table, TABLE);
    assert.deepEqual(JSON.parse(post.body), {
      organization_id: uuid(1), district_id: 7, name: 'Yeni Mahalle', slug: 'yeni-mahalle', property_id: uuid(5), created_by: uuid(2),
    });
    assert.equal(calls.some((c) => c.table === 'neighborhoods'), false);
    assert.equal(calls.find((c) => c.table === 'properties').params.get('organization_id'), `eq.${uuid(1)}`);
  });

  test('MN-02 aynı bildirim ikinci kez hata vermez', async () => {
    const { ctx } = setup(() => fail(409, '23505', 'duplicate key value violates unique constraint'));
    assert.equal((await saveMissingNeighborhood(ctx, input)).name, 'Yeni Mahalle');
  });

  test('MN-03 tablo yoksa bildirim kapalıdır ve kayıt "alınamıyor" der', async () => {
    const { ctx } = setup(() => NO_TABLE);
    assert.equal(await missingReportsAvailable(ctx), false);
    await assert.rejects(saveMissingNeighborhood(ctx, input), { code: 'report_unavailable' });
  });

  test('MN-04 tablo varsa açıktır; başka hata kapalı sayılır ve iz bırakır, kayıtta gizlenmez', async (t) => {
    assert.equal(await missingReportsAvailable(setup(() => []).ctx), true);
    const warn = t.mock.method(console, 'warn', () => {});
    const { ctx } = setup(() => fail(403, '42501', `permission denied for table ${TABLE}`));
    assert.equal(await missingReportsAvailable(ctx), false);
    assert.match(warn.mock.calls[0].arguments[0], /missing_neighborhood_check_failed/);
    await assert.rejects(saveMissingNeighborhood(ctx, input), (e) => e.code !== 'report_unavailable');
  });

  test('MN-05 başka ofisin ilanı ve geçersiz ad reddedilir; bildirim yazılmaz', async () => {
    const other = setup(() => [], []);
    await assert.rejects(saveMissingNeighborhood(other.ctx, input), { code: 'not_found' });
    assert.equal(other.calls.some((c) => c.method === 'POST'), false);
    for (const name of ['', ' a ', '...', '<b></b>', 'x'.repeat(81)]) {
      const { ctx, calls } = setup(() => []);
      await assert.rejects(saveMissingNeighborhood(ctx, { ...input, name }), { name: 'ZodError' }, JSON.stringify(name));
      assert.equal(calls.length, 0);
    }
  });
});
