/**
 * Site içi yönlendirme hedefi: önizleme çıkışı ve panelde tanımlı yönlendirmeler yalnız aynı sitede kalır.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { safeSitePath } from '@/lib/site-path';

const ORIGIN = 'https://ofis.example.test';
const OUTSIDE = ['//dis.example', '/\t/dis.example', '/\n/dis.example', '/\r/dis.example', '\t//dis.example', '/\\dis.example', '\\\\dis.example', 'https://dis.example', 'javascript:alert(1)', 'dis.example', '', null, undefined];
const INSIDE = ['/', '/satilik', '/ilan/ornek-daire-3-1', '/ara?q=site%20i%C3%A7i&sayfa=2', '/iletisim#form'];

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

  test('SPT-04 · Türkçe harfli hedef yüzde kodlanır; Location başlığına yazılabilir, mevcut kodlar bozulmaz', () => {
    const cases = { '/bolgeler/şehir-ığ': '/bolgeler/%C5%9Fehir-%C4%B1%C4%9F', '/bolgeler/çankaya': '/bolgeler/%C3%A7ankaya', '/ara?q=site içi&x=%C5%9F': '/ara?q=site%20i%C3%A7i&x=%C5%9F' };
    for (const [value, expected] of Object.entries(cases)) {
      assert.equal(safeSitePath(value), expected);
      assert.equal(new Headers({ Location: safeSitePath(value) }).get('location'), expected);
    }
  });

  test('SPT-03 · istek adresinden gelen (yüzde kodlu) hedef de aynı kökte kalır', () => {
    for (const to of ['/%09/dis.example', '/%0A/dis.example', '/%0D%0A/dis.example', '%2F%2Fdis.example', '/%5Cdis.example']) {
      const request = new URL(`${ORIGIN}/api/site-preview?cikis=1&to=${to}`);
      assert.equal(new URL(safeSitePath(request.searchParams.get('to')), ORIGIN).origin, ORIGIN, to);
    }
  });
});
