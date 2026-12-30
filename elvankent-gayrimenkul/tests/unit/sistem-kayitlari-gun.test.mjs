// Konsol › Sistem kayıtları: seçim yoksa son 30 gün; bütün zamanlar yalnız açıkça seçilince.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIT_DAYS, auditDays, auditDaysLabel } from '../../src/modules/audit/day-filter.ts';

test('gün süzgeci: boş ya da tanınmayan değer 30 gün, "tumu" bütün zamanlar', () => {
  for (const bos of [undefined, '', '0', '31', '-7', 'abc', '7 ']) assert.equal(auditDays(bos), 30, String(bos));
  for (const g of AUDIT_DAYS) assert.equal(auditDays(String(g)), g);
  assert.equal(auditDays('tumu'), undefined);
});

test('seçili aralık ekranda yazılır', () => {
  assert.deepEqual([auditDaysLabel(1), auditDaysLabel(30), auditDaysLabel(undefined)], ['Son 24 saat', 'Son 30 gün', 'Tüm zamanlar']);
});
