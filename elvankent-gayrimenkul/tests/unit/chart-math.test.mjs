/**
 * Panel grafikleri: değer uydurulmaz (PR #86 incelemesi). Toplanamayan seride (tekil ziyaretçi) günlüklerin toplamı dönem
 * değeri gibi gösterilmez; yüzde yalnız gerçek paydaya (dönem toplamı ya da tam liste) göre hesaplanır.
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seriesTotal, shareText } from '@/components/admin/chart-math';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('CM-01 seri toplamı: sunucudaki dönem değeri verilirse o; null ise toplam yok; verilmezse günlük toplam', () => {
  const pts = [{ label: 'a', value: 3 }, { label: 'b', value: 4 }];
  assert.equal(seriesTotal(pts, 5), 5);
  assert.equal(seriesTotal(pts, null), null);
  assert.equal(seriesTotal(pts, undefined), 7);
  assert.equal(seriesTotal([{ label: 'a', value: Number.NaN }, { label: 'b', value: 2 }], undefined), 2);
});

test('CM-02 pay (%): payda gerçek toplamdır; payda yoksa ya da 0 ise yüzde gösterilmez', () => {
  assert.equal(shareText(21, 63), '%33');
  assert.equal(shareText(21, undefined), null);
  assert.equal(shareText(0, 0), null);
  assert.equal(shareText(5, 5), '%100');
});

test('CM-03 grafik bileşenleri yardımcıları kullanır: kısmi listenin toplamı payda yapılmaz; tekil ziyaretçi toplanmaz', () => {
  const c = read('src/components/admin/charts.tsx');
  assert.match(c, /shareText\(/);
  assert.match(c, /seriesTotal\(/);
  assert.doesNotMatch(c, /items\.reduce\(\(a, i\) => a \+ i\.value/);
  const an = read('src/app/admin/(panel)/analitik/page.tsx');
  assert.match(an, /secondaryTotal=\{Number\(p\.unique_visitors\)\}/);
});
