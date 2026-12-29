/** Sonuç haritasında çakışan iğneler: piksel kümeleme ve küme yazısı (saf). Ekran: tests/e2e/harita.spec.ts */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { formatListingPrice } from '@/lib/format';
import { clusterPixels } from '@/modules/maps/cluster';
import { layoutLabels } from '@/modules/maps/label-layout';
import { clusterLabel, shortPrice } from '@/modules/properties/map-price';
import { tilesFailing } from '@/modules/maps/tile-health';

const pt = (id, x, y) => ({ id, x, y });
const ids = (clusters) => clusters.map((c) => c.ids);

describe('kümeleme', () => {
  const box = { width: 70, height: 30 };
  test('MC-01 aynı nokta tek küme, uzak nokta ayrı; sıra girişe göre', () => {
    assert.deepEqual(ids(clusterPixels([pt('a', 10, 10), pt('b', 300, 10), pt('c', 10, 10), pt('d', 10, 10)], box)), [['a', 'c', 'd'], ['b']]);
    assert.deepEqual(clusterPixels([], box), []);
  });
  test('MC-02 kutular çakışıyorsa birleşir: yan yana 60 px çakışır, alt alta 40 px çakışmaz', () => {
    assert.equal(clusterPixels([pt('a', 0, 0), pt('b', 60, 0)], box).length, 1);
    assert.equal(clusterPixels([pt('a', 0, 0), pt('b', 0, 40)], box).length, 2);
    assert.equal(clusterPixels([pt('a', 0, 0), pt('b', 70, 0)], box).length, 2);
  });
  test('MC-03 sonuçta hiçbir iki küme çakışmaz ve hiçbir nokta kaybolmaz ya da yinelenmez', () => {
    const points = Array.from({ length: 60 }, (_, i) => pt(`p${i}`, (i * 97) % 500, (i * 53) % 300));
    const clusters = clusterPixels(points, box);
    assert.deepEqual(clusters.flatMap((c) => c.ids).sort(), points.map((p) => p.id).sort());
    for (const [i, a] of clusters.entries()) for (const b of clusters.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= box.width || Math.abs(a.y - b.y) >= box.height, `${a.ids} ~ ${b.ids}`);
  });
  test('MC-08 genişlik grubun kendi yazısından gelir: uzun küme yazısı yandakiyle çakışıyorsa o da birleşir', () => {
    const wide = (ids) => ({ width: ids.length > 1 ? 140 : 60, height: 30 });
    // a+b birleşince yazı genişler ve 95 px ötedeki c'ye değer; d uzaktır
    assert.deepEqual(ids(clusterPixels([pt('a', 0, 0), pt('b', 10, 0), pt('c', 95, 0), pt('d', 400, 0)], wide)), [['a', 'b', 'c'], ['d']]);
    const points = Array.from({ length: 60 }, (_, i) => pt(`p${i}`, (i * 97) % 900, (i * 53) % 500));
    const clusters = clusterPixels(points, wide);
    for (const [i, a] of clusters.entries()) for (const b of clusters.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= (wide(a.ids).width + wide(b.ids).width) / 2 || Math.abs(a.y - b.y) >= 30, `${a.ids} ~ ${b.ids}`);
  });
  test('MC-04 giriş sırası değişince gruplar değişmez', () => {
    const points = Array.from({ length: 24 }, (_, i) => pt(`p${String(i).padStart(2, '0')}`, (i * 41) % 400, (i * 29) % 160));
    const norm = (c) => c.map((x) => [...x.ids].sort().join()).sort();
    assert.deepEqual(norm(clusterPixels([...points].reverse(), box)), norm(clusterPixels(points, box)));
  });
});

describe('küme yazısı', () => {
  const p = (price, currency = 'TRY', listingType = 'sale') => ({ price, currency, listingType });
  test('MC-05 kısa fiyat', () => {
    assert.deepEqual([p(18_500_000), p(32_000), p(385_000, 'USD'), p(null), p(950)].map(shortPrice), ['18,5 M ₺', '32 B ₺', '385 B $', 'Fiyat için arayın', '950 ₺']);
    // 0 ve null aynı: fiyat yok; yazı karttakinin aynısı
    assert.equal(shortPrice(p(0)), formatListingPrice(0, 'TRY', 'sale'));
    // Yuvarlama bir üst birime taşınca "1000 B" yazılmaz
    assert.equal(shortPrice(p(999_900)), '1 M ₺');
  });
  test('MC-06 en düşük fiyat; karışık para, karışık satılık/kiralık ya da fiyatsız ilan varsa yalnız sayı', () => {
    assert.equal(clusterLabel([p(5_150_000), p(4_200_000), p(7_900_000)]), '3 ilan · 4,2 M ₺\'den');
    assert.equal(clusterLabel([p(5_150_000), p(385_000, 'USD')]), '2 ilan');
    assert.equal(clusterLabel([p(5_150_000), p(32_000, 'TRY', 'rent')]), '2 ilan');
    assert.equal(clusterLabel([p(5_150_000), p(null)]), '2 ilan');
    assert.equal(clusterLabel([p(5_150_000), p(0)]), '2 ilan');
    assert.equal(clusterLabel([p(200_000, 'EUR'), p(385_000, 'EUR')]), '2 ilan · 200 B €\'dan');
    // Hepsi aynı fiyatsa "'den" demek yanlış olur
    assert.equal(clusterLabel([p(4_200_000), p(4_200_000)]), '2 ilan · 4,2 M ₺');
  });
});

test('MC-07 döşeme durumu: tek tük hata uyarı değildir, çoğu gelmiyorsa uyarıdır', () => {
  assert.equal(tilesFailing({ loaded: 0, failed: 0, settled: false }), false);
  assert.equal(tilesFailing({ loaded: 10, failed: 2, settled: true }), false);
  assert.equal(tilesFailing({ loaded: 0, failed: 1, settled: false }), false);
  assert.equal(tilesFailing({ loaded: 0, failed: 1, settled: true }), true);
  assert.equal(tilesFailing({ loaded: 1, failed: 5, settled: false }), true);
});

describe('etiket yerleşimi', () => {
  const rect = (left, top, w = 60, h = 26) => ({ left, top, right: left + w, bottom: top + h });
  const frame = rect(0, 0, 360, 340);
  const at = (l, s) => rect(l.rect.left + s.dx, l.rect.top + s.dy);
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  test('ML-01 engelsiz etiket yerinden oynamaz', () => {
    assert.deepEqual(layoutLabels([{ id: 'a', rect: rect(100, 100) }], [rect(200, 200)], frame, 90).get('a'), { dx: 0, dy: 0 });
  });
  test('ML-02 engelin altındaki etiket en yakın boş yere kayar; etiketler birbirine de binmez, çerçeveden taşmaz', () => {
    const obstacles = [rect(12, 12, 146, 44), rect(304, 12, 44, 176), rect(140, 230, 90, 27)];
    const labels = [rect(20, 20), rect(300, 100), rect(150, 235), rect(155, 225), rect(-20, 200)].map((r, i) => ({ id: `${i}`, rect: r }));
    const out = layoutLabels(labels, obstacles, frame, 120);
    const placed = labels.map((l) => at(l, out.get(l.id)));
    for (const [i, a] of placed.entries()) {
      for (const o of [...obstacles, ...placed.slice(i + 1)]) assert.ok(!hit(a, o), `${i}`);
      assert.ok(a.left >= 0 && a.top >= 0 && a.right <= 360 && a.bottom <= 340, `${i} çerçevede`);
    }
  });
  test('ML-03 yakında boş yer yoksa null: yanlış yerde gösterilmez', () => {
    assert.equal(layoutLabels([{ id: 'a', rect: rect(150, 150) }], [rect(20, 20, 320, 300)], frame, 60).get('a'), null);
  });
});
