// KT-14: eşleşme koşullarında kategori ve alt tür kriter formundaki adlarla gösterilir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('MT-01 eşleşme ekranı kategoriyi "Gayrimenkul türü", alt türü "Alt tür" adıyla ve ikisini de gösterir', () => {
  const src = read('src/components/admin/crm/match-results.tsx');
  // Adlar sözlükte (i18n › panel/eslesmeler); liste her koşulu kendi adıyla çizer
  assert.deepEqual([ESLESMELER.tr['kosul.category'], ESLESMELER.tr['kosul.property_type']], ['Gayrimenkul türü', 'Alt tür']);
  assert.match(src, /: t\(`kosul\.\$\{k\}`\);/);
  assert.match(src, /const SHOWN: \(keyof MatchChecks\)\[\] = \['category', 'property_type',/);
  const form = read('src/components/crm/criteria-fields.tsx');
  // Adlar sözlükte (i18n › ortak/kriter-formu); form onları çizer
  assert.match(form, />\n\s+\{t\('tur'\)\}\n\s+<\/p>/);
  assert.match(form, /\{t\('altTur'\)\} <span/);
  assert.deepEqual([KRITER_FORMU.tr.tur, KRITER_FORMU.tr.altTur], ['Gayrimenkul türü', 'Alt tür']);
});

test('MT-02 eşleştirme kuralında kategori koşulu yalnız "uygun" ya da "fark etmez" olur (hiçbir kategoride "belirtilmemiş" değil)', () => {
  const sql = read('supabase/pending/20270208000001_match_core.sql');
  assert.match(sql, /'category', case when e\.c_category is null then 'any' else 'ok' end,/);
  // Alt tür ayrı koşul: boşsa (null) belirtilmemiş, [] ise fark etmez
  assert.match(sql, /case when x\.property_type_ids is null then 'unknown' when cardinality\(x\.property_type_ids\) = 0 then 'any'/);
});
