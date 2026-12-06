// KASITLI KIRMIZI — yalnız ci-gate kanıt PR'ı içindir; bu dal ASLA birleştirilmez, kanıttan sonra kapatılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('ci-gate kanıtı: kasıtlı başarısız test', () => assert.equal(1, 2));
