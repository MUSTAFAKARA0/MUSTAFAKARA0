/** Dil seçici: kayıtlı dile geçiş kararı, form alanlarının yalnız bellekte taşınması, kapalı ofiste çizilmemesi */
import { describe, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { kayitliDileGecis } from '@/components/layout/dil-hatirla';
import { al, birak } from '@/lib/form-tasima';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const base = { kayit: 'en', locale: 'tr', diller: ['tr', 'en'], path: '/satilik', referrer: '', origin: 'https://ofis.test', gezinme: 'navigate' };

describe('I18N-D dil seçici', () => {
  test('kayıtlı dile yalnız dışarıdan Türkçe adresle girilince geçilir', () => {
    assert.equal(kayitliDileGecis(base), '/en/satilik');
    assert.equal(kayitliDileGecis({ ...base, path: '/', referrer: 'https://arama.test/' }), '/en');
    assert.equal(kayitliDileGecis({ ...base, referrer: 'https://ofis.test.baska.test/' }), '/en/satilik');
    for (const degisen of [
      { kayit: null },
      { kayit: 'tr' },
      { kayit: 'de' },
      { locale: 'en' }, // açıkça açılan /en
      { diller: ['tr'] },
      { referrer: 'https://ofis.test' },
      { referrer: 'https://ofis.test/en/satilik' },
      { gezinme: 'back_forward' },
      { path: '/s' },
      { path: '/koleksiyon/ANAHTAR' },
      { path: '/kvkk' },
    ])
      assert.equal(kayitliDileGecis({ ...base, ...degisen }), null, JSON.stringify(degisen));
  });

  test('form alanları bellekte, bir kez okunur ve 60 sn sonra silinir', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      birak('a', { x: '1' });
      assert.deepEqual(al('a'), { x: '1' });
      assert.equal(al('a'), null);
      birak('b', 1);
      mock.timers.tick(59_000);
      birak('b', 2); // yenilenen kayıt eskinin süresiyle silinmez
      mock.timers.tick(2_000);
      assert.equal(al('b'), 2);
      birak('c', 3);
      mock.timers.tick(60_000);
      assert.equal(al('c'), null);
    } finally {
      mock.timers.reset();
    }
  });

  test('kişisel veri depoya yazılmaz; depoya yalnız dil kodu yazılır', () => {
    for (const f of ['src/lib/form-tasima.ts', 'src/hooks/use-form-tasima.ts']) assert.doesNotMatch(code(read(f)), /localStorage|sessionStorage|indexedDB|cookie|history|fetch/, f);
    const s = code(read('src/components/layout/dil-secici.tsx'));
    assert.deepEqual([...s.matchAll(/\.setItem\(([^)]*)\)/g)].map((m) => m[1]), ['DIL_KAYDI, dil']);
    assert.doesNotMatch(s, /document\.cookie|fetch\(/);
  });

  test('onay kutuları, bot tuzağı ve süre taşınmaz', () => {
    const lead = read('src/components/forms/lead-form.tsx');
    const izinli = /const TASINAN = new Set\(\[([^\]]*)\]\)/.exec(lead)[1];
    for (const k of ['kvkk', 'website', 'elapsed', 'source']) assert.ok(!izinli.includes(`'${k}'`), k);
    // Formdaki öteki bütün adlı alanlar listededir (yeni alan eklenince karar verilir)
    const adlar = [...lead.matchAll(/name="(\w+)"/g)].map((m) => m[1]).filter((k) => !['kvkk', 'website', 'elapsed', 'source', 'kind', 'propertyId', 'valuationIntent'].includes(k));
    for (const k of new Set(adlar)) assert.ok(izinli.includes(`'${k}'`), k);
    const arama = read('src/components/forms/search-request-form.tsx');
    assert.match(arama, /const \{ fullName, phone, email, message \} = contact;/);
    assert.match(arama, /setContact\(\(c\) => \(\{ \.\.\.c, \.\.\.v\.alanlar \}\)\)/);
  });

  test('tek dilli ofiste seçici çizilmez; bayrak yok; bağlantı 44 px', () => {
    const h = read('src/components/layout/site-header.tsx');
    assert.match(h, /const cokDilli = diller\.length > 1;/);
    assert.equal([...h.matchAll(/<DilSecici/g)].length, [...h.matchAll(/cokDilli (?:&&|\?) <DilSecici/g)].length);
    const s = read('src/components/layout/dil-secici.tsx');
    assert.match(s, /min-h-11 min-w-11/);
    assert.doesNotMatch(s, /\p{Regional_Indicator}|flag|bayrak-/iu);
  });
});
