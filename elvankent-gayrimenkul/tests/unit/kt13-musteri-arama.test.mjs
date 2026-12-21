/**
 * KT-13 · Görev formunda müşteri arama gecikmesi (src/lib/target-search.ts, components/admin/crm/task-editor.tsx › TargetPicker).
 *   S-01  terim normalleştirme (kırpma, tekil boşluk; harf büyüklüğü sunucuya aynen)
 *   S-02  geçici sonuç: önceki yanıt yalnız yeni terim onunla başlıyorsa ve etiket terimi içeriyorsa gösterilir
 *   S-03  yanıt deposu: ekle / yenile / düşür, sınırlı büyüklük
 * Bileşen davranışı E2E'de (tasks-today.spec.ts TT-02b/c/d).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_MAX, dropAnswer, interimResults, normalizeTerm, putAnswer } from '@/lib/target-search';

const t = (id, label) => ({ id, label });
const AYSE = [t('1', 'Ayşe Yılmaz'), t('2', 'Ayhan Demir'), t('3', 'Mayıs Kaya')];

describe('S-01 normalleştirme', () => {
  test('kırpar, boşlukları teklemeye indirir; harf büyüklüğünü sunucuya olduğu gibi gönderir', () => {
    assert.equal(normalizeTerm('  AYŞE   YILMAZ '), 'AYŞE YILMAZ');
    assert.equal(normalizeTerm('IŞIK'), 'IŞIK');
    assert.equal(normalizeTerm('İlker'), 'İlker');
  });
  test('geçici süzme Türkçe büyük/küçük harfi ayırt eder (İ→i, I→ı)', () => {
    const a = { term: 'İş', items: [t('2', 'İşık Demir')] };
    assert.deepEqual(interimResults(a, 'İşı').map((i) => i.id), ['2']);
    assert.deepEqual(interimResults(a, 'Iş'), [], 'I → ı: "iş" ile başlamaz');
  });
});

describe('S-02 geçici sonuç', () => {
  test('terim uzayınca önceki yanıt etikete göre süzülür', () => {
    const got = interimResults({ term: 'ay', items: AYSE }, 'ayş');
    assert.deepEqual(got.map((i) => i.id), ['1']);
  });
  test('aynı terim: hepsi; farklı başlangıç: boş; kısa terim: boş; yanıt yok: boş', () => {
    assert.equal(interimResults({ term: 'ay', items: AYSE }, 'ay').length, 3, '"Mayıs" da "ay" içerir');
    assert.deepEqual(interimResults({ term: 'ay', items: AYSE }, 'kaya'), []);
    assert.deepEqual(interimResults({ term: 'ay', items: AYSE }, 'a'), []);
    assert.deepEqual(interimResults(null, 'ay'), []);
  });
});

describe('S-03 yanıt deposu (saf, state\'e uygun)', () => {
  test('ekler, aynı anahtarı yeniler, düşürür; girdiyi değiştirmez', () => {
    const empty = Object.freeze({});
    const a = putAnswer(empty, 'customer:ay', AYSE);
    assert.equal(a['customer:ay'], AYSE);
    assert.deepEqual(empty, {});
    const b = dropAnswer(a, 'customer:ay');
    assert.deepEqual(b, {});
    assert.equal(dropAnswer(b, 'yok'), b, 'olmayan anahtar: aynı nesne (gereksiz yeniden çizim yok)');
  });
  test('sınır aşılınca en eski kayıt atılır', () => {
    let m = {};
    for (let i = 0; i < CACHE_MAX + 10; i++) m = putAnswer(m, `k${i}`, []);
    assert.equal(Object.keys(m).length, CACHE_MAX);
    assert.ok(!('k0' in m) && `k${CACHE_MAX + 9}` in m);
  });
});

// Bileşen davranışı (yavaş eski yanıt yeni terimi ezmez, süre dolunca yeniden istek, yükleme sırasında tıklama seçmez):
// tests/e2e/tasks-today.spec.ts › TT-02b/c/d (Playwright; page.route ile yanıt geciktirilir). Burada yalnız saf mantık sınanır.
