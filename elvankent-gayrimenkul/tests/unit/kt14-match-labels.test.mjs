// KT-14: eşleşme koşullarında kategori ve alt tür kriter formundaki adlarla gösterilir
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('MT-01 eşleşme ekranı kategoriyi "Gayrimenkul türü", alt türü "Alt tür" adıyla ve ikisini de gösterir', () => {
  const src = read('src/components/admin/crm/match-results.tsx');
  assert.match(src, /category: 'Gayrimenkul türü',\n\s+property_type: 'Alt tür',/);
  assert.match(src, /const SHOWN: \(keyof MatchChecks\)\[\] = \['category', 'property_type',/);
  const form = read('src/components/crm/criteria-fields.tsx');
  assert.match(form, />\n\s+Gayrimenkul türü\n\s+<\/p>/);
  assert.match(form, /Alt tür <span/);
});

test('MT-02 eşleştirme kuralında kategori koşulu yalnız "uygun" ya da "fark etmez" olur (hiçbir kategoride "belirtilmemiş" değil)', () => {
  const sql = read('supabase/pending/20270208000001_match_core.sql');
  assert.match(sql, /'category', case when e\.c_category is null then 'any' else 'ok' end,/);
  // Alt tür ayrı koşul: boşsa (null) belirtilmemiş, [] ise fark etmez
  assert.match(sql, /case when x\.property_type_ids is null then 'unknown' when cardinality\(x\.property_type_ids\) = 0 then 'any'/);
});
