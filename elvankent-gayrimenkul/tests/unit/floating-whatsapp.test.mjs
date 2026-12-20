/**
 * WhatsApp kısayolu: sunucu (ISR, `/t/{anahtar}` iç yolu) ve istemci (dış yol) aynı kararı verir.
 * Aksi hâlde ilan detayında sunucu düğmeyi çizer, istemci çizmez → React #418 (hydration).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { showFloatingWhatsApp, stripTenantPrefix } from '@/components/layout/floating-whatsapp-logic';

describe('WhatsApp kısayolu › yol kararı', () => {
  test('FW-01 ilan detayı: dış ve iç yolda gizli', () => {
    for (const p of ['/ilan/isid', '/t/elvankent/ilan/isid', '/t/_/ilan/x', '/t/ofis.example.com/ilan/x', '/t/elvankent/ilan/']) {
      assert.equal(showFloatingWhatsApp(p), false, p);
    }
  });
  test('FW-02 karşılaştırma: dış ve iç yolda gizli', () => {
    for (const p of ['/karsilastir', '/t/elvankent/karsilastir', '/karsilastir/x', '/t/_/karsilastir']) {
      assert.equal(showFloatingWhatsApp(p), false, p);
    }
  });
  test('FW-03 diğer ofis sayfaları: dış ve iç yolda görünür (mevcut davranış)', () => {
    for (const p of ['/', '/t/elvankent', '/t/elvankent/', '/ilanlar', '/t/elvankent/ilanlar', '/iletisim', '/t/elvankent/iletisim', '/hakkimizda', '/satilik', '/t/_/satilik-daire']) {
      assert.equal(showFloatingWhatsApp(p), true, p);
    }
  });
  test('FW-04 yanlış pozitif yok: kiracı öneki olmayan /t… yolları ve iç içe /ilan/', () => {
    for (const p of ['/tanitim', '/t', '/tema/ilan/x', '/blog/ilan/x', '/ilanlar/ilan']) {
      assert.equal(showFloatingWhatsApp(p), true, p);
    }
  });
  test('FW-05 stripTenantPrefix yalnız baştaki /t/{anahtar} önekini kaldırır', () => {
    assert.equal(stripTenantPrefix('/t/elvankent/ilan/x'), '/ilan/x');
    assert.equal(stripTenantPrefix('/t/elvankent'), '/');
    assert.equal(stripTenantPrefix('/t/elvankent/'), '/');
    assert.equal(stripTenantPrefix('/ilan/x'), '/ilan/x');
    assert.equal(stripTenantPrefix('/tanitim'), '/tanitim');
    assert.equal(stripTenantPrefix('/t'), '/t');
    assert.equal(stripTenantPrefix('/ilanlar/t/x/ilan/y'), '/ilanlar/t/x/ilan/y');
  });
  test('FW-06 sunucu (iç yol) ile istemci (dış yol) her rota için aynı kararı verir', () => {
    for (const ext of ['/', '/ilan/isid', '/ilanlar', '/iletisim', '/karsilastir', '/hakkimizda']) {
      const internal = `/t/elvankent${ext === '/' ? '' : ext}`;
      assert.equal(showFloatingWhatsApp(internal), showFloatingWhatsApp(ext), ext);
    }
  });
});
