import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { FEATURE_LABELS, PLAN_FEATURE_MATRIX } from '../../src/platform/features/catalog.ts';
import { getPlanMatrix } from '../../src/modules/platform/queries.ts';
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
    assert.match(action, /const keys = matrix && \(matrix\.get\(p\.id\) \?\? \[\]\)/);
    assert.match(action, /p_custom_domain: flags\.customDomain/);
    assert.doesNotMatch(action, /p_custom_domain: p\.custom_domain/);
  });

  test('PM-3 Planlar ekranı matris açıkken kutu yerine özellik listesi verir', () => {
    assert.match(read('src/app/platform/(konsol)/planlar/page.tsx'), /features=\{matrix \? \(matrix\.get\(p\.id\) \?\? \[\]\)/);
    assert.match(read('src/components/platform/plan-form.tsx'), /\{features \? \(/);
    assert.ok(FEATURE_LABELS['domain.custom']);
  });

  test('PM-4 açma ve son kontrol betikleri ilk tohumun her satırını tek tek arar; sonradan eklenen satırda durmaz', () => {
    const pairs = (sql) => [...sql.matchAll(/\('(baslangic|profesyonel|kurumsal)', '([a-z_.]+)'\)/g)].map((m) => `${m[1]}/${m[2]}`).sort();
    const migration = read('supabase/pending/20261208000001_feature_matrix.sql');
    const seed = pairs(migration.slice(migration.indexOf('insert into public.plan_features')));
    assert.equal(seed.length, 46);
    for (const f of ['04_postflight.sql', '06_activate.sql']) {
      const sql = read(`supabase/ops/feature_matrix/${f}`);
      assert.deepEqual(pairs(sql), seed, f);
      assert.doesNotMatch(sql, /plan_id = '(baslangic|profesyonel|kurumsal)'\) (<>|=|<) \d/, `${f}: sayı eksik satırı gizler`);
    }
  });

  const session = (settings, rows) => ({
    supabase: {
      from: (table) => ({
        select: () => (table === 'platform_settings' ? { maybeSingle: async () => settings } : Promise.resolve(rows)),
      }),
    },
  });
  const on = { data: { enforce_feature_matrix: true }, error: null };
  const failed = { data: null, error: { message: 'okunamadı' } };

  test('PM-5 matris kapalıyken ya da sütun yokken null döner (eski kutular geçerli)', async () => {
    assert.equal(await getPlanMatrix(session({ data: { enforce_feature_matrix: false }, error: null }, { data: [], error: null })), null);
    assert.equal(await getPlanMatrix(session({ data: {}, error: null }, failed)), null);
  });

  test('PM-6 matris açıkken plan başına özellikler döner; demo hakkı ve bilinmeyen anahtar gösterilmez', async () => {
    const rows = ['domain.custom', 'crm.leads', 'org.demo', 'bilinmeyen.anahtar'].map((feature_key) => ({ plan_id: 'baslangic', feature_key }));
    const matrix = await getPlanMatrix(session(on, { data: rows, error: null }));
    assert.deepEqual([...matrix.get('baslangic')].sort(), ['crm.leads', 'domain.custom']);
    assert.equal(matrix.get('yeni-plan'), undefined);
  });

  test('PM-7 ayar ya da matris okunamazsa hata verir; sessizce eski kutulara dönülmez', async () => {
    await assert.rejects(getPlanMatrix(session(failed, { data: [], error: null })), /ayarları okunamadı/);
    await assert.rejects(getPlanMatrix(session(on, failed)), /matrisi okunamadı/);
  });
});
