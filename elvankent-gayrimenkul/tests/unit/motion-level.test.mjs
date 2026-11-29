/**
 * Hareket seviyesi çekirdeği (src/lib/motion/level.ts): "hareketi azalt" -> 0, dar ekran / az çekirdek / dokunmatik -> en çok 2,
 * bozuk depolama güvenli, satır içi açılış betiği işlevle aynı sonucu verir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  DEFAULT_LEVEL,
  LEVEL_KEY,
  MOBILE_MAX,
  MOTION_BOOT_SCRIPT,
  attrToLevel,
  clamp,
  levelToAttr,
  parseStored,
  pointerEffectsOn,
  resolveLevel,
  resolveMaxLevel,
  serializeLevel,
} from '../../src/lib/motion/level.ts';

const desktop = { reduce: false, width: 1440, cores: 8, finePointer: true };

describe('resolveMaxLevel', () => {
  test('hareketi azalt her zaman 0', () => {
    assert.equal(resolveMaxLevel({ ...desktop, reduce: true }), 0);
    assert.equal(resolveLevel(3, { ...desktop, reduce: true }), 0);
    assert.equal(resolveLevel(null, { ...desktop, reduce: true }), 0);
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

describe('resolveLevel / parseStored', () => {
  test('saklanan yoksa varsayılan (2), tavanla sınırlı', () => {
    assert.equal(DEFAULT_LEVEL, 2);
    assert.equal(resolveLevel(null, desktop), 2);
    assert.equal(resolveLevel(3, desktop), 3);
    assert.equal(resolveLevel(3, { ...desktop, width: 390 }), 2);
    assert.equal(resolveLevel(1, desktop), 1);
    assert.equal(resolveLevel(0, desktop), 0);
  });
  test('eski "off" değeri 0; bozuk / bilinmeyen değer null', () => {
    assert.equal(parseStored('off'), 0);
    for (const v of ['0', '1', '2', '3']) assert.equal(parseStored(v), Number(v));
    for (const v of ['on', '4', '-1', '1.5', '', 'abc', null, undefined, '{"x":1}']) assert.equal(parseStored(v), null, String(v));
  });
  test('serializeLevel / levelToAttr / attrToLevel gidiş-dönüş', () => {
    for (const l of [0, 1, 2, 3]) {
      assert.equal(parseStored(serializeLevel(l)), l);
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

/** Satır içi açılış betiğini sahte bir tarayıcı ortamında çalıştırır */
function runBoot({ stored, reduce, width, cores, fine, throwOnStorage = false }) {
  const attrs = {};
  const site = { setAttribute: (k, v) => (attrs.site = v), };
  const ctx = {
    document: { documentElement: { setAttribute: (k, v) => (attrs.html = v) }, querySelector: () => site },
    window: null,
    navigator: { hardwareConcurrency: cores },
    localStorage: { getItem: (k) => { if (throwOnStorage) throw new Error('kapalı'); assert.equal(k, LEVEL_KEY); return stored; } },
  };
  ctx.window = { innerWidth: width, matchMedia: (q) => ({ matches: q.includes('reduce') ? reduce : fine }) };
  ctx.matchMedia = ctx.window.matchMedia;
  vm.runInNewContext(MOTION_BOOT_SCRIPT, ctx);
  return attrs;
}

describe('açılış betiği', () => {
  test('işlevle aynı sonuç (girdi matrisi)', () => {
    for (const stored of [null, 'off', '0', '1', '2', '3', 'on', 'x']) {
      for (const reduce of [false, true]) {
        for (const width of [390, 1440]) {
          for (const cores of [2, 8]) {
            for (const fine of [false, true]) {
              const expected = levelToAttr(resolveLevel(parseStored(stored), { reduce, width, cores, finePointer: fine }));
              const got = runBoot({ stored, reduce, width, cores, fine });
              assert.deepEqual(got, { html: expected, site: expected }, JSON.stringify({ stored, reduce, width, cores, fine }));
            }
          }
        }
      }
    }
  });
  test('depolama hata verirse varsayılanla devam eder', () => {
    const got = runBoot({ stored: null, reduce: false, width: 1440, cores: 8, fine: true, throwOnStorage: true });
    assert.deepEqual(got, { html: '2', site: '2' });
  });
});
