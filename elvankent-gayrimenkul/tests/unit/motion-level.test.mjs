/**
 * Hareket seviyesi çekirdeği (src/lib/motion/level.ts): "hareketi azalt" -> 0, dar ekran / az çekirdek / dokunmatik -> en çok 2,
 * seviye saklanan tercihten okunmaz (seçici 16.12.2026'da kaldırıldı), satır içi açılış betiği işlevle aynı sonucu verir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  DEFAULT_LEVEL,
  MOBILE_MAX,
  MOTION_BOOT_SCRIPT,
  attrToLevel,
  clamp,
  levelToAttr,
  pointerEffectsOn,
  resolveLevel,
  resolveMaxLevel,
} from '../../src/lib/motion/level.ts';

const desktop = { reduce: false, width: 1440, cores: 8, finePointer: true };

describe('resolveMaxLevel', () => {
  test('hareketi azalt her zaman 0', () => {
    assert.equal(resolveMaxLevel({ ...desktop, reduce: true }), 0);
    assert.equal(resolveLevel({ ...desktop, reduce: true }), 0);
  });
  test('dar ekran, en çok 4 çekirdek ve dokunmatik cihazda en çok 2', () => {
    assert.equal(resolveMaxLevel({ ...desktop, width: MOBILE_MAX - 1 }), 2);
    assert.equal(resolveMaxLevel({ ...desktop, width: MOBILE_MAX }), 3);
    assert.equal(resolveMaxLevel({ ...desktop, cores: 4 }), 2);
    assert.equal(resolveMaxLevel({ ...desktop, cores: 5 }), 3);
    assert.equal(resolveMaxLevel({ ...desktop, finePointer: false }), 2);
  });
  test('geniş, güçlü, ince imleçli cihazda 3', () => {
    assert.equal(resolveMaxLevel(desktop), 3);
  });
});

describe('resolveLevel', () => {
  test('varsayılan (2), cihazın tavanıyla sınırlı', () => {
    assert.equal(DEFAULT_LEVEL, 2);
    assert.equal(resolveLevel(desktop), 2);
    assert.equal(resolveLevel({ ...desktop, width: 390 }), 2);
    assert.equal(resolveLevel({ ...desktop, finePointer: false }), 2);
  });
  test('levelToAttr / attrToLevel gidiş-dönüş', () => {
    for (const l of [0, 1, 2, 3]) {
      assert.equal(attrToLevel(levelToAttr(l)), l);
    }
    assert.equal(levelToAttr(0), 'off');
    assert.equal(attrToLevel(null), DEFAULT_LEVEL);
  });
  test('clamp: NaN ve sınır dışı değerler güvenli', () => {
    assert.equal(clamp(Number.NaN), 0);
    assert.equal(clamp(-5), 0);
    assert.equal(clamp(9), 3);
    assert.equal(clamp(1.9), 1);
  });
  test('pointerEffectsOn yalnızca seviye 3 + ince imleç', () => {
    assert.equal(pointerEffectsOn(3, true), true);
    assert.equal(pointerEffectsOn(3, false), false);
    assert.equal(pointerEffectsOn(2, true), false);
  });
});

/** Satır içi açılış betiğini sahte bir tarayıcı ortamında çalıştırır; depolamaya dokunursa test düşer */
function runBoot({ reduce, width, cores, fine }) {
  const attrs = {};
  const site = { setAttribute: (k, v) => (attrs.site = v), };
  const ctx = {
    document: { documentElement: { setAttribute: (k, v) => (attrs.html = v) }, querySelector: () => site },
    window: null,
    navigator: { hardwareConcurrency: cores },
    localStorage: { getItem: () => assert.fail('açılış betiği saklanan tercihi okumamalı') },
  };
  ctx.window = { innerWidth: width, matchMedia: (q) => ({ matches: q.includes('reduce') ? reduce : fine }) };
  ctx.matchMedia = ctx.window.matchMedia;
  vm.runInNewContext(MOTION_BOOT_SCRIPT, ctx);
  return attrs;
}

describe('açılış betiği', () => {
  test('işlevle aynı sonuç (girdi matrisi); "hareketi azalt" her zaman off', () => {
    for (const reduce of [false, true]) {
      for (const width of [390, 1440]) {
        for (const cores of [2, 8]) {
          for (const fine of [false, true]) {
            const expected = levelToAttr(resolveLevel({ reduce, width, cores, finePointer: fine }));
            const got = runBoot({ reduce, width, cores, fine });
            assert.deepEqual(got, { html: expected, site: expected }, JSON.stringify({ reduce, width, cores, fine }));
            if (reduce) assert.equal(got.html, 'off');
          }
        }
      }
    }
  });
  test('saklanan tercih okunmaz (eski seçicinin değeri etkisiz)', () => {
    assert.doesNotMatch(MOTION_BOOT_SCRIPT, /localStorage/);
  });
});
