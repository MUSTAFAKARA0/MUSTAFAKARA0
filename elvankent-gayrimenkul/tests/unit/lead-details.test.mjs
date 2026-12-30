/**
 * Talep sayfasında form ayrıntıları: değerleme bilgileri ve pazarlama izni notu, kaydedildikleri biçimden okunur.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadDetailRows } from '@/lib/lead-details';

test('TD-01 değerleme formunun kaydettiği nesne satır satır gösterilir; boş alanlar atlanır', () => {
  assert.deepEqual(leadDetailRows({ valuation: { intent: 'sell', location: 'Örnek Mah.', gross_m2: 137, rooms: '3+1', building_age: 0, condition: 'iyi' } }), [
    ['Değerleme konumu', 'Örnek Mah.'],
    ['Brüt alan (m²)', '137'],
    ['Oda', '3+1'],
    ['Bina yaşı', '0'],
    ['Durum', 'Bakımlı'],
  ]);
  assert.deepEqual(leadDetailRows({ valuation: { location: 'X', gross_m2: null, rooms: '', condition: null } }), [['Değerleme konumu', 'X']]);
});
test('TD-02 eski düz anahtarlar ve istenen randevu desteklenir', () => {
  const rows = leadDetailRows({ kind: 'valuation', valuation_location: 'Y', valuation_condition: 'bilinmeyen', appointment_at: '2026-12-01T09:00:00Z', baska: 1 });
  assert.deepEqual(rows.slice(0, 2), [['Değerleme konumu', 'Y'], ['Durum', 'bilinmeyen']]);
  assert.equal(rows[2][0], 'İstenen randevu');
  assert.match(rows[2][1], /2026/);
  assert.equal(rows.length, 3);
});
test('TD-03 mevcut müşterinin pazarlama izni isteği doğrulanması için belirtilir', () => {
  assert.deepEqual(leadDetailRows({ search_request: true, marketing_consent_requested: true }), [['Pazarlama izni', 'Formda istendi; kaydetmeden önce kişiyle doğrulayın']]);
  assert.deepEqual(leadDetailRows({ marketing_consent_requested: false }), []);
});
test('TD-04 beklenmeyen biçim sayfayı bozmaz', () => {
  for (const v of [null, undefined, [], 'x', { valuation: null }, { valuation: 'x' }, { valuation: [] }, { valuation: { location: { a: 1 } } }, { submitted_consent_at: 'x' }, { appointment_at: 'x' }]) assert.deepEqual(leadDetailRows(v), []);
});

test('formda karttan farklı yazılan bilgi "doğrulanmadı" etiketiyle gösterilir', () => {
  const rows = leadDetailRows({ submitted_name: 'Deneme Kişi', submitted_phone: '05000000000', submitted_email: 'deneme@example.test', submitted_consent_at: '2026-12-01T09:00:00Z' });
  assert.deepEqual(rows.slice(0, 3), [
    ['Formda yazılan ad (doğrulanmadı)', 'Deneme Kişi'],
    ['Formda yazılan telefon (doğrulanmadı)', '05000000000'],
    ['Formda yazılan e-posta (doğrulanmadı)', 'deneme@example.test'],
  ]);
  assert.equal(rows[3][0], 'Bu formda aydınlatma metnini okudu');
  assert.equal(rows.length, 4);
});
