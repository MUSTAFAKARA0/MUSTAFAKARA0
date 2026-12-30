// Okuma hatası "kayıt yok" gibi görünmez: kaynaktaki her okumanın hatası alınır; okunamayan kayıt hata ekranına düşer.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { READ_RPCS } from '../../src/lib/supabase/read-deadline.ts';
import { ReadError, readOrThrow } from '../../src/lib/supabase/read.ts';
import { toActionFailure } from '../../src/platform/actions.ts';
import { scanReads } from './okuma-hatasi-tarama.mjs';

const ctxOf = (supabase) => ({ supabase, org: { id: uuid(1), slug: 'ofis' }, user: { id: uuid(2) }, can: () => true, hasFeature: () => true, canUseFeature: () => true });
const DOWN = () => ({ status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout' } });

/** Tarama sonucu izleyemiyor (sorgu bir işlevden dönüyor ya da ortak bir işleve veriliyor); hatanın nerede alındığı elle bakıldı */
const REVIEWED = {
  'app/api/admin/export/[entity]/route.ts': 'loadExportRows hatayı fırlatır',
  'app/api/cron/media-cleanup/route.ts media_stray_cursor': 'sweepStray hatayı sonucuna yazar',
  'modules/content/queries.ts posts': 'publishedPosts yalnız sorguyu kurar; dört kullananı hatayı fırlatır',
  'modules/crm/personal-data.ts': 'bölüm okuyucu hatada dosyayı eksik sayar ve üretmez',
  'modules/properties/admin-queries.ts properties': 'süzgeçli sorgu sonradan beklenir; hata fırlatılır',
  'modules/properties/queries.ts properties': 'baseCardQuery yalnız sorguyu kurar; yabancı para sayısı countForeign içinde',
  'platform/auth/session.ts org_feature_set': 'withFeatures hatada yazmayı kapatır',
  'platform/tenant/tenant.ts organizations': 'koşullu sorgu aynı satırda beklenir; hata fırlatılır',
};

test('kaynaktaki her okumanın hatası alınır', () => {
  const reads = scanReads(fileURLToPath(new URL('../../src', import.meta.url)), READ_RPCS);
  assert.ok(reads.length > 300, `tarama okumaları buluyor (${reads.length})`);
  const at = (r) => `${r.file}:${r.line} ${r.what}`;
  assert.deepEqual(reads.filter((r) => r.result === 'ignored').map(at), [], 'hatası alınmayan okuma: readOrThrow kullanın ya da error değerini ele alın');
  const unknown = reads.filter((r) => r.result === 'unknown');
  const keyOf = (r) => [r.file, `${r.file} ${r.what}`].find((k) => k in REVIEWED);
  assert.deepEqual(unknown.filter((r) => !keyOf(r)).map(at), [], 'izlenemeyen yeni okuma: hatasının alındığına bakıp gerekçesini yazın');
  assert.deepEqual(Object.keys(REVIEWED).filter((k) => !unknown.some((r) => keyOf(r) === k)), [], 'artık gerekmeyen gerekçe');
});

describe('müşteri kartı', async () => {
  const { getCustomerDetail, getLeadDetail } = await import('@/modules/crm/admin-queries');

  test('okuma hatası hata ekranına düşer; kayıt yoksa "bulunamadı"', async () => {
    for (const read of [getCustomerDetail, getLeadDetail]) {
      await assert.rejects(read(ctxOf(postgrestFake(DOWN).supabase), uuid(5)), ReadError);
      assert.equal(await read(ctxOf(postgrestFake(() => []).supabase), uuid(5)), null);
    }
  });

  test('kartın bir bölümü okunamazsa bölüm boş gösterilmez', async () => {
    const { supabase } = postgrestFake(({ table }) => (table === 'appointments' ? DOWN() : [{ id: uuid(5), full_name: 'Deneme' }]));
    await assert.rejects(getCustomerDetail(ctxOf(supabase), uuid(5)), /Randevular okunamadı/);
  });
});

test('readOrThrow: kesin olarak olmayan kayıt hata değildir; bekleyen geçiş yalnız istenince boş sayılır', async () => {
  const fail = (code) => Promise.resolve({ data: null, error: { code, message: 'x' } });
  for (const code of ['PGRST116', '22P02']) assert.equal((await readOrThrow('Kayıt', fail(code))).data, null, code);
  await assert.rejects(readOrThrow('Kayıt', fail('42P01')), ReadError);
  assert.equal((await readOrThrow('Kayıt', fail('42P01'), { pendingSchema: true })).data, null);
  await assert.rejects(readOrThrow('Kayıt', fail('57014'), { pendingSchema: true }), ReadError);
});

test('işlem sırasında okuma hatası: açık ileti, iç ayrıntı yok', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const res = toActionFailure(new ReadError('Müşteriler', '57014', 'canceling statement'));
    assert.match(res.error, /okunamadı.*tekrar deneyin/);
    assert.doesNotMatch(res.error, /canceling|57014/);
  } finally {
    console.warn = warn;
  }
});
