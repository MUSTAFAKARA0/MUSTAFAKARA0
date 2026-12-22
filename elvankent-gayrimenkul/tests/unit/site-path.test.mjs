/**
 * Site içi yönlendirme hedefi: önizleme çıkışı ve panelde tanımlı yönlendirmeler yalnız aynı sitede kalır.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { safeSitePath } from '@/lib/site-path';

const ORIGIN = 'https://ofis.example.test';
const OUTSIDE = ['//dis.example', '/\t/dis.example', '/\n/dis.example', '/\r/dis.example', '\t//dis.example', '/\\dis.example', '\\\\dis.example', 'https://dis.example', 'javascript:alert(1)', 'dis.example', '', null, undefined];
const INSIDE = ['/', '/satilik', '/ilan/ornek-daire-3-1', '/ara?q=site içi&sayfa=2', '/iletisim#form', '/bolgeler/çankaya'];

describe('SPT: site içi yönlendirme hedefi', () => {
  test('SPT-01 · başka siteye çözülen her değer ana sayfaya düşer', () => {
    for (const value of OUTSIDE) assert.equal(safeSitePath(value), '/', JSON.stringify(value));
  });

  test('SPT-02 · geçerli site içi adresler değişmez ve aynı kökte çözülür', () => {
    for (const value of INSIDE) {
      assert.equal(safeSitePath(value), value);
      assert.equal(new URL(safeSitePath(value), ORIGIN).origin, ORIGIN);
    }
  });

  test('SPT-03 · istek adresinden gelen (yüzde kodlu) hedef de aynı kökte kalır', () => {
    for (const to of ['/%09/dis.example', '/%0A/dis.example', '/%0D%0A/dis.example', '%2F%2Fdis.example', '/%5Cdis.example']) {
      const request = new URL(`${ORIGIN}/api/site-preview?cikis=1&to=${to}`);
      assert.equal(new URL(safeSitePath(request.searchParams.get('to')), ORIGIN).origin, ORIGIN, to);
    }
  });
});
