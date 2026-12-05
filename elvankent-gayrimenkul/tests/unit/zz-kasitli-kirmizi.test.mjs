// GEÇİCİ: P0 yayın kapısı kanıtı — ci-gate'in kırmızı CI'da KIRMIZI olduğunu gösterir. Hemen ardından geri alınır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('kasıtlı kırmızı (ci-gate kanıtı)', () => assert.fail('kasıtlı başarısızlık'));
