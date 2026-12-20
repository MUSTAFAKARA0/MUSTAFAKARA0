/**
 * Üst menü etkin öğesi: sunucu (ISR, `/t/{anahtar}` iç yolu) ve istemci (dış yol) aynı kararı verir.
 * Aksi hâlde bölge detayında sunucu "Bölgeler"i etkin çizmez, istemci çizer → React #418 (hydration).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isNavItemActive, isNavItemOrChildActive } from '@/components/layout/nav-active';
import { mainNav } from '@/site-config/nav';

const NAV = mainNav(true);
const PREFIXES = ['', '/t/elvankent', '/t/_', '/t/ornek.com'];

/** Etkin görünen masaüstü menü öğelerinin etiketleri */
const activeLabels = (pathname, items = NAV) => items.filter((i) => isNavItemOrChildActive(pathname, i)).map((i) => i.label);
const withPrefix = (prefix, ext) => (prefix && ext === '/' ? prefix : `${prefix}${ext}`);

describe('Üst menü › etkin öğe kararı', () => {
  test('NAV-01 bölge detayı: dış ve tüm iç yollarda yalnız "Bölgeler" etkin', () => {
    for (const p of PREFIXES) {
      assert.deepEqual(activeLabels(withPrefix(p, '/bolgeler/elvankent')), ['Bölgeler'], p);
      assert.deepEqual(activeLabels(withPrefix(p, '/bolgeler/x')), ['Bölgeler'], p);
      assert.deepEqual(activeLabels(withPrefix(p, '/bolgeler')), ['Bölgeler'], p);
    }
  });
  test('NAV-02 blog yazısı: dış ve tüm iç yollarda yalnız "Rehber" (/blog) etkin', () => {
    for (const p of PREFIXES) {
      assert.deepEqual(activeLabels(withPrefix(p, '/blog/y')), ['Rehber'], p);
      assert.deepEqual(activeLabels(withPrefix(p, '/blog')), ['Rehber'], p);
    }
  });
  test('NAV-03 ilan detayı: dış ve iç yollarda hiçbir menü öğesi etkin değil', () => {
    for (const p of PREFIXES) assert.deepEqual(activeLabels(withPrefix(p, '/ilan/z')), [], p);
  });
  test('NAV-04 ana sayfa: "/" ↔ "/t/elvankent" (ve "/t/elvankent/") yalnız ana sayfa öğesi etkin', () => {
    const items = [{ href: '/', label: 'Ana sayfa' }, ...NAV];
    for (const p of ['/', '/t/elvankent', '/t/elvankent/', '/t/_']) assert.deepEqual(activeLabels(p, items), ['Ana sayfa'], p);
    assert.deepEqual(activeLabels('/bolgeler/x', items), ['Bölgeler']);
    assert.deepEqual(activeLabels('/t/elvankent/bolgeler/x', items), ['Bölgeler']);
  });
  test('NAV-05 eşleşme kuralı korunur: "-" ve "/" uzantıları, çoklu match ve alt öğeler', () => {
    for (const p of PREFIXES) {
      assert.deepEqual(activeLabels(withPrefix(p, '/satilik-daire')), ['Satılık'], p);
      assert.deepEqual(activeLabels(withPrefix(p, '/degerleme')), ['Hizmetler'], p);
      assert.deepEqual(activeLabels(withPrefix(p, '/satilikci')), [], p);
    }
    const parent = { href: '/kurumsal', label: 'Kurumsal', children: [{ href: '/hakkimizda', label: 'Hakkımızda' }] };
    assert.equal(isNavItemOrChildActive('/t/elvankent/hakkimizda', parent), true);
    assert.equal(isNavItemActive('/t/elvankent/hakkimizda', parent), false);
  });
  test('NAV-06 yanlış pozitif yok: kiracı öneki olmayan /t… yolları olduğu gibi değerlendirilir', () => {
    const items = [{ href: '/', label: 'Ana sayfa' }, { href: '/tanitim', label: 'Tanıtım' }, { href: '/t', label: 'T' }, ...NAV];
    assert.deepEqual(activeLabels('/tanitim', items), ['Tanıtım']);
    assert.deepEqual(activeLabels('/t', items), ['T']);
    assert.deepEqual(activeLabels('/tema/bolgeler/x', items), []);
    assert.deepEqual(activeLabels('/ilanlar/t/x/bolgeler/y', items), []);
  });
  test('NAV-07 sunucu (iç yol) ile istemci (dış yol) her rota ve öğe için aynı kararı verir', () => {
    const items = [{ href: '/', label: 'Ana sayfa' }, ...NAV];
    for (const ext of ['/', '/bolgeler', '/bolgeler/elvankent', '/bolgeler/etimesgut', '/blog', '/blog/y', '/ilan/komple-bina', '/ilanlar', '/satilik', '/kiralik', '/hizmetlerimiz', '/hakkimizda', '/iletisim', '/karsilastir']) {
      for (const p of PREFIXES.slice(1)) {
        const internal = withPrefix(p, ext);
        for (const item of items) {
          assert.equal(isNavItemOrChildActive(internal, item), isNavItemOrChildActive(ext, item), `${internal} ↔ ${ext} › ${item.label}`);
          assert.equal(isNavItemActive(internal, item), isNavItemActive(ext, item), `${internal} ↔ ${ext} › ${item.label}`);
        }
      }
    }
  });
  test('NAV-08 header-client.tsx yolu yalnız ortak yardımcıdan geçirir (ham yol karşılaştırması yok)', () => {
    const src = readFileSync(new URL('../../src/components/layout/header-client.tsx', import.meta.url), 'utf8');
    const uses = src.split('\n').filter((l) => /\bpathname\b/.test(l)).map((l) => l.trim());
    assert.ok(uses.length >= 4, 'DesktopNav ve MobileMenu yolu okumalı');
    for (const line of uses) {
      assert.ok(/^const pathname = usePathname\(\);$|isNavItem(OrChild)?Active\(pathname, /.test(line), `ham kullanım: ${line}`);
    }
    assert.ok(!/function isActive\(/.test(src), 'yerel isActive kaldırılmış olmalı');
  });
});
