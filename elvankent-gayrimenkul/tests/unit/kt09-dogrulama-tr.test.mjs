/**
 * KT-09 · Form doğrulama mesajları Türkçe ve alan altında.
 *   V-01  yerel doğrulama durumu → Türkçe mesaj (her durum; İngilizce tarayıcı metni dönmez)
 *   V-02  Zod varsayılan mesajları Türkçe (şemada özel mesaj yoksa bile)
 *   V-03  kök düzen bileşeni bağlı; bileşen kabarcığı kapatır ve mesajı alanın altına yazar
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { showValue, validationMessageTr } from '@/lib/form-validation-tr';
import '@/lib/zod-tr';

const base = {
  tag: 'input', type: 'text', valueMissing: false, typeMismatch: false, tooShort: false, tooLong: false, patternMismatch: false,
  rangeUnderflow: false, rangeOverflow: false, stepMismatch: false, badInput: false, customError: false,
  value: '', minLength: -1, maxLength: -1, min: '', max: '', title: '', customMessage: '',
};
const m = (o) => validationMessageTr({ ...base, ...o });
const ENGLISH = /\b(please|fill|valid|must|match|requested|format|out of|field|select an item|check this box|at least|characters)\b/i;

describe('V-01 yerel doğrulama → Türkçe', () => {
  test('geçerli alan: mesaj yok', () => assert.equal(m({}), null));
  test('zorunlu alan, onay kutusu, seçim, dosya', () => {
    assert.equal(m({ valueMissing: true }), 'Bu alan zorunludur.');
    assert.equal(m({ valueMissing: true, type: 'checkbox' }), 'Devam etmek için bu kutuyu işaretleyin.');
    assert.equal(m({ valueMissing: true, tag: 'select' }), 'Lütfen bir seçim yapın.');
    assert.equal(m({ valueMissing: true, type: 'radio' }), 'Lütfen bir seçim yapın.');
    assert.equal(m({ valueMissing: true, type: 'file' }), 'Lütfen bir dosya seçin.');
  });
  test('e-posta ve adres biçimi', () => {
    assert.match(m({ typeMismatch: true, type: 'email' }), /e-posta adresi/);
    assert.match(m({ typeMismatch: true, type: 'url' }), /web adresi/);
  });
  test('uzunluk, desen, aralık, tarih', () => {
    assert.equal(m({ tooShort: true, minLength: 8, value: 'abc' }), 'En az 8 karakter girin (şu an 3).');
    assert.equal(m({ tooLong: true, maxLength: 6 }), 'En fazla 6 karakter girebilirsiniz.');
    assert.equal(m({ patternMismatch: true, title: '6 haneli kod' }), 'Beklenen biçim: 6 haneli kod');
    assert.equal(m({ patternMismatch: true }), 'Girilen değer beklenen biçimde değil.');
    assert.equal(m({ rangeUnderflow: true, type: 'date', min: '2026-12-31' }), '31.12.2026 ya da sonrası bir değer girin.');
    assert.equal(m({ rangeUnderflow: true, type: 'datetime-local', min: '2026-12-31T09:30' }), '31.12.2026 09:30 ya da sonrası bir değer girin.');
    assert.equal(m({ rangeOverflow: true, type: 'month', max: '2026-12' }), 'Aralık 2026 ya da öncesi bir değer girin.');
    assert.equal(showValue('week', '2026-W05'), '2026 yılı 5. hafta');
    assert.equal(m({ rangeOverflow: true, type: 'number', max: '10' }), 'Değer en çok 10 olabilir.');
    assert.equal(m({ badInput: true, type: 'number' }), 'Lütfen yalnızca rakam girin.');
  });
  test('uygulamanın kendi mesajı korunur', () => assert.equal(m({ customError: true, customMessage: 'Şifreler aynı değil.' }), 'Şifreler aynı değil.'));
  test('hiçbir mesaj İngilizce değil', () => {
    const flags = ['valueMissing', 'typeMismatch', 'tooShort', 'tooLong', 'patternMismatch', 'rangeUnderflow', 'rangeOverflow', 'stepMismatch', 'badInput', 'customError'];
    for (const f of flags) for (const type of ['text', 'email', 'url', 'number', 'date', 'checkbox']) {
      const msg = m({ [f]: true, type, minLength: 3, maxLength: 5, min: '1', max: '9' });
      assert.ok(msg && !ENGLISH.test(msg), `${f}/${type}: ${msg}`);
    }
  });
});

describe('V-02 Zod varsayılan mesajları Türkçe', () => {
  const msg = (schema, input) => schema.safeParse(input).error.issues[0].message;
  test('eksik, boş, kısa, uzun, e-posta, uuid, seçenek', () => {
    assert.equal(msg(z.string(), undefined), 'Bu alan zorunludur.');
    assert.equal(msg(z.string().min(1), ''), 'Bu alan boş bırakılamaz.');
    assert.equal(msg(z.string().min(3), 'a'), 'En az 3 karakter girin.');
    assert.equal(msg(z.string().max(2), 'abc'), 'En fazla 2 karakter girebilirsiniz.');
    assert.equal(msg(z.email(), 'x'), 'Geçerli bir e-posta adresi girin.');
    assert.match(msg(z.uuid(), 'x'), /Geçersiz seçim/);
    assert.match(msg(z.enum(['a', 'b']), 'c'), /Geçersiz seçim/);
    assert.equal(msg(z.number().min(5), 1), 'Değer en az 5 olmalıdır.');
  });
  test('şemadaki özel mesaj öncelikli', () => assert.equal(msg(z.string({ error: 'Adı yazın.' }), undefined), 'Adı yazın.'));
});

describe('V-03 bağlantı (davranış kanıtı: tests/e2e/kt09-dogrulama-tr.spec.ts)', () => {
  const root = readFileSync(new URL('../../src/components/common/root-document.tsx', import.meta.url), 'utf8');
  test('kök düzende bağlı (panel, platform, site, KARAY aynı kabuğu kullanır)', () => assert.match(root, /<FormValidationTr \/>/));
  test('Zod yerel ayarı yalnız tr; bileşen Zod yüklemez, şema çalıştıran istemci bileşenleri yükler', () => {
    const z = readFileSync(new URL('../../src/lib/zod-tr.ts', import.meta.url), 'utf8');
    assert.match(z, /zod\/v4\/locales\/tr\.js/);
    assert.doesNotMatch(readFileSync(new URL('../../src/components/common/form-validation-tr.tsx', import.meta.url), 'utf8'), /zod/);
    for (const f of ['admin/crm/task-editor', 'admin/crm/criteria-editor', 'admin/editor/property-editor', 'platform/site-wizard/site-wizard', 'forms/search-request-form']) {
      assert.match(readFileSync(new URL(`../../src/components/${f}.tsx`, import.meta.url), 'utf8'), /import '@\/lib\/zod-tr';/, f);
    }
  });
});
