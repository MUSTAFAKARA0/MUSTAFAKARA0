/**
 * Türkçe arama deseni gerçek PostgREST + Postgres üzerinde (yerel Supabase, yalnız sentetik ofis ve müşteriler):
 * eski ilike sorgusunun bulamadığı adlar bulunur; başka ofisin kaydı ve ilgisiz ad gelmez; noktalama sorguyu genişletmez.
 * Çalıştırma: npm run test:rls
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { crmFixture } from '../support/crm-fixture.mjs';
import { turkishMatch, turkishPattern } from '../../src/lib/turkish-search.ts';

const fx = crmFixture('tra');

describe('Türkçe arama (veritabanı)', { skip: fx.missing && 'Supabase anahtarları tanımlı değil' }, () => {
  let a;
  before(async () => {
    a = await fx.makeOrg('a', { sahip: 'owner' });
    const b = await fx.makeOrg('b', { sahip: 'owner' });
    const rows = [
      [a.id, 'İlknur Çağlar'],
      [a.id, 'Işıl Gür'],
      [a.id, 'Aynur Demir'],
      [b.id, 'İlknur Başka'],
    ].map(([organization_id, full_name], i) => ({ organization_id, full_name, phone: `0555 301 10 1${i}` }));
    assert.ifError((await fx.service.from('customers').insert(rows)).error);
  });
  after(fx.cleanup);

  const names = async (q) => {
    const r = await q;
    assert.ifError(r.error);
    return r.data.map((x) => x.full_name).sort();
  };
  const from = () => a.u.sahip.client.from('customers').select('full_name').eq('organization_id', a.id);

  test('TRA-10 kök neden: ilike İ/i ve I/ı çiftini eşlemez', async () => {
    assert.deepEqual(await names(from().ilike('full_name', '%ilknur%')), []);
    assert.deepEqual(await names(from().ilike('full_name', '%ışıl%')), []);
  });

  test('TRA-11 desen hem filter hem or() içinde doğru kişiyi, yalnız kendi ofisinden getirir', async () => {
    for (const [term, want] of [['ilknur', 'İlknur Çağlar'], ['İLKNUR', 'İlknur Çağlar'], ['caglar', 'İlknur Çağlar'], ['ışıl', 'Işıl Gür'], ['IŞIL GÜR', 'Işıl Gür']]) {
      assert.deepEqual(await names(from().filter('full_name', 'imatch', turkishPattern(term))), [want], term);
      assert.deepEqual(await names(from().or(`${turkishMatch('full_name', term)},email.ilike.*${term}*`)), [want], `${term} (or)`);
    }
    // Ofis süzgeci olmadan da RLS başka ofisin kaydını vermez
    assert.deepEqual(await names(a.u.sahip.client.from('customers').select('full_name').filter('full_name', 'imatch', turkishPattern('ilknur'))), ['İlknur Çağlar']);
  });

  test('TRA-12 noktalama ve or() sözdizimi karakterleri sorguyu genişletmez, hata vermez', async () => {
    for (const term of ['.*', 'a|b', '(', 'x",full_name.not.is.null,y."', '\\w\\w\\w', '[^x]', '3+1']) {
      assert.deepEqual(await names(from().or(turkishMatch('full_name', term))), [], term);
    }
  });
});
