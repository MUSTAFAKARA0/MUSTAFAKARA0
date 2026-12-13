/** P2-F: İstanbul gece yarısı yardımcısı (tests/support/day-window.mjs) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avoidIstanbulMidnight, msToIstanbulMidnight } from '../support/day-window.mjs';

test('DW-01 İstanbul gece yarısına kalan süre UTC+3 ile hesaplanır', () => {
  assert.equal(msToIstanbulMidnight(Date.parse('2026-12-13T20:58:00Z')), 120_000); // 23:58 İstanbul
  assert.equal(msToIstanbulMidnight(Date.parse('2026-12-13T21:00:00Z')), 86_400_000); // 00:00 İstanbul
  assert.equal(msToIstanbulMidnight(Date.parse('2026-12-31T20:59:59Z')), 1_000); // yıl dönümü
});
test('DW-02 gece yarısından uzaksa beklemez', async () => {
  assert.equal(await avoidIstanbulMidnight(120_000, Date.parse('2026-12-13T12:00:00Z')), 0);
});
