/** Kişisel veri taramasının ortak yardımcısı (tests/support/leak-scan.mjs): saat damgası yanlış alarm vermez, numara kaçmaz */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { drawWithout, isIsoTimestamp, scanText, uuidWithout } from '../support/leak-scan.mjs';

const KEYS = ['as_of', 'published_at'];
const out = (over = {}) => ({ meta: { as_of: '2026-12-24T10:26:02.055572+00:00', k: 5 }, listings: [{ title: 'Örnek ilan', published_at: null, ...over }] });

describe('Kişisel veri taraması', () => {
  test('LS-01 içinde 0555 geçen saat damgası taramayı düşürmez', () => {
    assert.ok(JSON.stringify(out()).includes('0555'), 'ham metinde rastlantı var');
    assert.ok(!scanText(out({ published_at: '2026-10-05T05:55:00.055512Z' }), KEYS).includes('0555'));
  });
  test('LS-02 başka alana konan sahte numara yakalanır', () => {
    assert.ok(scanText(out({ title: 'Ara: 0555 000 00 00' }), KEYS).includes('0555'));
    assert.ok(scanText(out({ created_at: '2026-12-24T10:26:02.055572+00:00' }), KEYS).includes('0555'), 'adı verilmeyen tarih alanı da taranır');
    assert.ok(scanText(out({ not: ['x', { tel: '05550000000' }] }), KEYS).includes('0555'), 'iç içe alan');
  });
  test('LS-03 tarih alanı tam ISO saat damgası değilse hata verir', () => {
    for (const bad of ['0555 000 00 00', '2026-12-24', '2026-12-24T10:26:02 0555', '0555 2026-12-24T10:26:02Z', '2026-13-24T10:26:02Z', '2026-12-24T10:26:02', '', 5550000, { tel: '0555' }, ['0555']]) {
      assert.ok(!isIsoTimestamp(bad), String(bad));
      assert.throws(() => scanText(out({ published_at: bad }), KEYS), /published_at ISO saat damgası değil/, String(bad));
    }
  });
  test('LS-04 örnek kimlik aranan parçayı içermez', () => {
    for (let i = 0; i < 2000; i++) assert.ok(!uuidWithout('05').includes('05'));
    assert.throws(() => drawWithout(() => 'x', () => true), /üretilemedi/);
  });
});
