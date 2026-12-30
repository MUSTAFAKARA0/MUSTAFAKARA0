/**
 * Görünen adlar tek olsun: "Sunumlar", "filtre", "ofis", "Marka ve Görünüm" ve Türkçe tasarım sözcükleri. Yalnız kaynak
 * dosyalardaki yazılar taranır; adres (/koleksiyonlar), veri ve kod anahtarları ile açıklama satırları kapsam dışıdır.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const root = new URL('../../src/', import.meta.url);
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
/** Açıklamalar atılır; satır numarası korunur */
const code = (f) => readFileSync(new URL(f.split('/').map(encodeURIComponent).join('/'), root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).replace(/(^|\s)\/\/ .*$/gm, '');
const scan = (list, pattern) => list.flatMap((f) => code(f).split('\n').flatMap((l, i) => (pattern.test(l) ? [`${f}:${i + 1} ${l.trim().slice(0, 120)}`] : [])));

test('GA-01 eski adlar panelde, konsolda ve işlem iletilerinde yok', () => {
  const list = files.filter((f) => /^(app\/(admin|platform|actions|api)|components\/(admin|platform|panel|site-editor|domains)|modules\/(audit|crm|platform|domains|billing)|platform|site-factory)\//.test(f));
  assert.ok(list.length > 200);
  // "Seçkin" ayrı bir sözcüktür; /koleksiyonlar ve /organizasyonlar adrestir
  assert.deepEqual(scan(list, /(?<![\p{L}/(-])(?:koleksiyon(?!')|seçki(?!n(?!in))|süzge[çc]|süzül|organizasyon|şirket ayar)/iu), []);
});

test('GA-02 tasarım ekranlarında "hero / header / footer" yerine Türkçe karşılığı yazar', () => {
  const list = files.filter((f) => /^(theme-engine\/themes|site-factory\/(families|labels|catalog-meta|catalog\/[^/]+\/index)|components\/site-editor\/[\w-]+-forms?|components\/site-editor\/design-family-picker)\.tsx?$/.test(f));
  assert.ok(list.length > 15);
  // Tek sözcüklük değerler ('hero') kod anahtarıdır; cümle ya da büyük harfle başlayan etiket görünen yazıdır
  assert.deepEqual(scan(list, /['">][^'"<>=;{}]*[\p{L},(] (?:hero|header|footer)(?![\w-])[^'"<>=;{}]*['"<]|['">](?:Hero|Header|Footer)[ '"<]/u), []);
});
