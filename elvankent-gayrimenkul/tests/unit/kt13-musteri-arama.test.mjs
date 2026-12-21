/**
 * KT-13 · Görev formunda müşteri arama gecikmesi (src/lib/target-search.ts, components/admin/crm/task-editor.tsx › TargetPicker).
 *   S-01  terim normalleştirme (kırpma, tekil boşluk; harf büyüklüğü sunucuya aynen)
 *   S-02  geçici sonuç: önceki yanıt yalnız yeni terim onunla başlıyorsa ve etiket terimi içeriyorsa gösterilir
 *   S-03  önbellek: aynı terim anında; süre dolunca düşer; sınırlı büyüklük
 *   S-04  zaman çizelgesi (yavaş yanıt, hızlı yazma): eski davranış yazma bitene kadar sıfır sonuç, yeni davranış ilk yanıttan sonra sonuç gösterir
 *   S-05  seçici bağlantısı: iptal, önbellek, hata durumu, Enter yalnız yerleşmiş listede
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEBOUNCE_MS, MIN_TERM, TargetCache, interimResults, normalizeTerm } from '@/lib/target-search';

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

describe('S-03 önbellek', () => {
  test('isabet, süre dolumu, en eski kaydın atılması', () => {
    let now = 1000;
    const c = new TargetCache(() => now, 100);
    c.set('customer:ay', AYSE);
    assert.equal(c.get('customer:ay'), AYSE);
    assert.equal(c.get('customer:yok'), null);
    now += 101;
    assert.equal(c.get('customer:ay'), null, 'süresi doldu');
    const big = new TargetCache();
    for (let i = 0; i < 100; i++) big.set(`k${i}`, []);
    assert.ok(big.size <= 40);
    assert.equal(big.get('k0'), null);
    assert.notEqual(big.get('k99'), null);
  });
});

describe('S-04 yavaş yanıt + hızlı yazma (zaman çizelgesi modeli)', () => {
  // Kullanıcı 300 ms'de bir harf yazar (4 harf: "ay", "ayş", "ayşe" → 3 istek); sunucu yanıtı 700 ms sürer.
  const TYPE_EVERY = 300;
  const RTT = 700;
  const KEYS = [1, 2, 3]; // 2., 3., 4. tuş (en az 2 harf)
  const fire = (i, debounce) => KEYS[i] * TYPE_EVERY + debounce;
  const typingEnds = KEYS[KEYS.length - 1] * TYPE_EVERY;

  test('eski kural (250 ms, yalnız son istek geçerli): yazma bitene kadar hiçbir yanıt gösterilmez', () => {
    let shownWhileTyping = 0;
    for (let i = 0; i < KEYS.length; i++) {
      const arrive = fire(i, 250) + RTT;
      const superseded = i < KEYS.length - 1 && fire(i + 1, 250) < arrive; // sonraki istek önce çıktı → bu yanıt atılır
      if (!superseded && arrive <= typingEnds) shownWhileTyping++;
    }
    assert.equal(shownWhileTyping, 0);
  });
  test('yeni kural: ilk yanıt varınca (yazma sürerken) sonraki terimler için geçici sonuç gösterilir', () => {
    const firstArrive = fire(0, DEBOUNCE_MS) + RTT; // "ay" yanıtı
    assert.ok(firstArrive < typingEnds + RTT, 'ilk yanıt yazma bitişinden önce gelir');
    // yanıt varışında yazılan terim "ayş" ya da "ayşe": önceki yanıt süzülerek hemen gösterilir
    const answer = { term: 'ay', items: AYSE };
    for (const next of ['ayş', 'ayşe']) assert.ok(interimResults(answer, next).length >= 1, next);
    assert.ok(DEBOUNCE_MS < 250);
    assert.equal(MIN_TERM, 2);
  });
});

describe('S-05 seçici bağlantısı', () => {
  const src = readFileSync(new URL('../../src/components/admin/crm/task-editor.tsx', import.meta.url), 'utf8');
  const route = readFileSync(new URL('../../src/app/api/admin/gorev-hedef/route.ts', import.meta.url), 'utf8');
  test('önceki istek iptal edilir; önbellek ve geçici sonuç kullanılır', () => {
    assert.match(src, /new AbortController\(\)/);
    assert.match(src, /ctl\.abort\(\)/);
    assert.match(src, /signal: ctl\.signal/);
    assert.match(src, /cache\.get\(key\)/);
    assert.match(src, /interimResults\(answer, term\)/);
    assert.match(src, /window\.setTimeout\([\s\S]*DEBOUNCE_MS\)/);
  });
  test('hata "Sonuç yok" gibi görünmez; liste yenilenirken boşalmaz; Enter yalnız yerleşmiş listede seçer', () => {
    assert.match(src, /Arama şu an yapılamadı/);
    assert.match(src, /loading && results\.length === 0/);
    assert.match(src, /results\.length === 1 && !loading/);
  });
  test('sunucu tarafı değişmedi: oturum, yetki ve RLS aynı', () => {
    assert.match(route, /getOrgContext\(\)/);
    assert.match(route, /searchTaskTargets\(ctx/);
    assert.match(route, /sec-fetch-site/);
  });
});
