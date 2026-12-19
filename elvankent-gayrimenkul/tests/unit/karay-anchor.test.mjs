/**
 * O-2 (PR #85 incelemesi): sayfa içi kayma karays.com alan adında da çalışır. Ayrılmış alan adında `/` proxy'de `/karay`'a
 * yeniden yazılır (tarayıcı adresi `/` kalır); üst/alt bilgideki `/karay#…` bağlantıları ve sayfa içi `#…` bağlantıları aynı
 * sayfayı gösterir. Yasal sayfalar (`/karay/yasal/…`) ayrı sayfadır: oradan gelen bağlantı tam gezinme yapar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { karayPagePath, sameKarayPage } from '../../src/components/karay/anchor-path.ts';

test('KA-01 /karay ve / (ayrılmış alan adı) aynı tanıtım sayfasıdır', () => {
  assert.equal(karayPagePath('/karay'), '/');
  assert.equal(karayPagePath('/karay/'), '/');
  assert.equal(karayPagePath('/'), '/');
  assert.equal(sameKarayPage('/karay', '/'), true);
  assert.equal(sameKarayPage('/', '/karay'), true);
  assert.equal(sameKarayPage('/karay', '/karay'), true);
});

test('KA-02 başka sayfalar eşdeğer sayılmaz', () => {
  assert.equal(sameKarayPage('/karay/yasal/kvkk', '/'), false);
  assert.equal(sameKarayPage('/karay/yasal/kvkk', '/karay'), false);
  assert.equal(sameKarayPage('/', '/karay/yasal/kvkk'), false);
  assert.equal(sameKarayPage('/karaylar', '/'), false);
  assert.equal(sameKarayPage('/ilanlar', '/'), false);
});

test('KA-03 bileşen eşdeğerliği kullanır; sayfa içi eylem bağlantıları parça adresi (#…) taşır', () => {
  const glide = readFileSync(new URL('../../src/components/karay/anchor-glide.tsx', import.meta.url), 'utf8');
  assert.match(glide, /sameKarayPage\(url\.pathname, location\.pathname\)/);
  const page = readFileSync(new URL('../../src/app/karay/page.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /href="\/karay#/);
});
