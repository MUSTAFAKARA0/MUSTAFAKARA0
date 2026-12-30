/**
 * DT-xx · Veritabanı tip dosyası denetimi (scripts/db-types-karsilastir.mjs): elle daraltılmış dosya ile şemadan üretilen
 * tiplerin farkı. Gerçek şemayla karşılaştırma CI'da veritabanı işinde koşar (npm run db:types).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coz, farklar } from '../../scripts/db-types-karsilastir.mjs';

const SEMA = `export type Database = { public: {
  Tables: {
    musteri: {
      Row: { id: string; ad: string; not: string | null; durum: Database["public"]["Enums"]["durum"]; gizli: string }
      Insert: { id?: string; ad: string; not?: string | null; durum: Database["public"]["Enums"]["durum"]; gizli: string }
      Update: { id?: string; ad?: string; not?: string | null; durum?: Database["public"]["Enums"]["durum"]; gizli?: string }
    }
  }
  Functions: {
    kaydet: { Args: { p_ad: string; p_tutar: number; p_not?: string }; Returns: { sonuc: string; tarih: string }[] }
  }
  Enums: { durum: "acik" | "kapali" }
} }`;
const DOSYA = SEMA.replaceAll('; gizli: string }', ' }').replace('; gizli?: string }', ' }')
  .replace('p_tutar: number', 'p_tutar: string | null').replace('tarih: string }', 'tarih: string | null }').replace('Row: { id: string; ad: string; not: string | null; durum: Database["public"]["Enums"]["durum"]', "Row: { id: string; ad: string; not: string | null; durum: string");
const DISARIDA = { sutunlar: ['musteri.gizli'], tetikleyiciDoldurur: ['musteri.gizli'] };
const fark = (dosya, sema = SEMA, disarida = DISARIDA) => farklar(dosya, sema, disarida);

describe('DT-01 bilerek daraltılmış dosya uyumlu sayılır', () => {
  test('boş olabilen dönüş ve parametre, string enum, dışarıda listesi', () => assert.deepEqual(fark(DOSYA), []));
  test('yazmaya kapalı tablo', () => {
    const kapali = DOSYA.replace(/Insert: \{[^}]*\}/, 'Insert: Record<string, never>').replace(/Update: \{[^}]*\}/, 'Update: Record<string, never>');
    assert.deepEqual(fark(kapali, SEMA, { sutunlar: ['musteri.gizli'] }), []);
  });
});

describe('DT-02 gerçek farklar yakalanır', () => {
  for (const [ad, sema, beklenen] of [
    ['yeni sütun', SEMA.replace('gizli: string }', 'gizli: string; yeni: number }'), /sütun musteri\.yeni: tip dosyasında yok/],
    ['silinen sütun', SEMA.replace('Row: { id: string; ad: string;', 'Row: { id: string;'), /sütun musteri\.ad: şemada yok/],
    ['sütun türü', SEMA.replace('Row: { id: string;', 'Row: { id: number;'), /sütun musteri\.id: dosyada string, şemada number/],
    ['boş olabilir oldu', SEMA.replace('Row: { id: string; ad: string;', 'Row: { id: string; ad: string | null;'), /sütun musteri\.ad: dosyada string, şemada string \| null/],
    ['zorunlu oldu', SEMA.replace('ad: string; not?: string | null;', 'ad: string; not: string;'), /Insert musteri\.not: şemada zorunlu, dosyada değil/],
    ['yeni parametre', SEMA.replace('p_not?: string', 'p_not?: string; p_yeni: string'), /parametre kaydet\.p_yeni: tip dosyasında yok/],
    ['parametre türü', SEMA.replace('p_ad: string', 'p_ad: boolean'), /parametre kaydet\.p_ad/],
    ['dönüş sütunu', SEMA.replace('sonuc: string;', ''), /dönüş kaydet\.sonuc: şemada yok/],
    ['yeni enum değeri', SEMA.replace('| "kapali"', '| "kapali" | "arsiv"'), /enum durum/],
    ['yeni tablo', SEMA.replace('Tables: {', 'Tables: { yeni: { Row: { id: string }; Insert: { id: string }; Update: { id?: string } }'), /tablo yeni: tip dosyasında yok/],
  ]) {
    test(ad, () => {
      assert.notEqual(sema, SEMA, 'örnek değişti');
      const f = fark(DOSYA, sema);
      assert.ok(f.some((x) => beklenen.test(x)), JSON.stringify(f));
    });
  }
  test('dışarıda listesinde gereksiz kalan ad', () => {
    assert.match(fark(DOSYA, SEMA, { ...DISARIDA, tablolar: ['eski'] }).join('\n'), /tablolar › eski: artık gereksiz/);
  });
});

test('DT-03 tip dosyası çözülür; dışarıda listesindeki tablo ve fonksiyonlar dosyada yok', () => {
  const root = new URL('../../', import.meta.url);
  const d = coz(readFileSync(new URL('src/types/supabase.ts', root), 'utf8'));
  const liste = JSON.parse(readFileSync(new URL('scripts/db-types-disarida.json', root), 'utf8'));
  assert.ok(d.tables.size > 60 && d.functions.size > 150);
  for (const t of liste.tablolar) assert.ok(!d.tables.has(t), t);
  for (const f of liste.fonksiyonlar) assert.ok(!d.functions.has(f), f);
});
