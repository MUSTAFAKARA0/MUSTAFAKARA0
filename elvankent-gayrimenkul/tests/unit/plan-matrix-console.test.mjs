import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { FEATURE_LABELS, PLAN_FEATURE_MATRIX } from '../../src/platform/features/catalog.ts';
import { legacyFlagsFromMatrix } from '../../src/platform/features/resolve.ts';

const read = (p) => readFileSync(p, 'utf8');

/** Paket matrisi ile plans tablosunun eski dört sütunu ayrışmaz; konsol yürürlükteki matrisi gösterir. */
describe('PM paket matrisi ve konsol', () => {
  test('PM-1 eski sütunlar matristen türetilir: özel alan adı ve müşteri kaydı her pakette, PDF Başlangıç dışında', () => {
    assert.deepEqual(legacyFlagsFromMatrix(PLAN_FEATURE_MATRIX.baslangic), { crm: true, analytics: true, pdf: false, customDomain: true });
    for (const plan of ['profesyonel', 'kurumsal']) {
      assert.deepEqual(legacyFlagsFromMatrix(PLAN_FEATURE_MATRIX[plan]), { crm: true, analytics: true, pdf: true, customDomain: true });
    }
    assert.deepEqual(legacyFlagsFromMatrix([]), { crm: false, analytics: false, pdf: false, customDomain: false });
  });

  test('PM-2 plan kaydı, matris yürürlükteyken eski sütunları formdan değil matristen yazar', () => {
    const action = read('src/app/actions/platform.ts');
    assert.match(action, /getPlanMatrix\(session\)\)\?\.get\(p\.id\)/);
    assert.match(action, /p_custom_domain: flags\.customDomain/);
    assert.doesNotMatch(action, /p_custom_domain: p\.custom_domain/);
  });

  test('PM-3 Planlar ekranı matris açıkken kutu yerine özellik listesi verir', () => {
    assert.match(read('src/app/platform/(konsol)/planlar/page.tsx'), /features=\{matrix\?\.get\(p\.id\)/);
    assert.match(read('src/components/platform/plan-form.tsx'), /\{features \? \(/);
    assert.ok(FEATURE_LABELS['domain.custom']);
  });

  test('PM-4 devreye alma betiği sonradan eklenen matris satırlarında durmaz, eksik tohumda durur', () => {
    const sql = read('supabase/ops/feature_matrix/06_activate.sql');
    assert.doesNotMatch(sql, /<> 46/);
    assert.match(sql, /plan_id = 'baslangic'\) < 8/);
    assert.match(sql, /feature_key = 'domain\.custom'/);
  });
});
