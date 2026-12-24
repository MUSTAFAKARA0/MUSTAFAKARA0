/**
 * KARAYS sayfası dürüstlük denetimi: uydurma müşteri sayısı, yorum, referans, puan, yüzde yoktur; rakamlar içerik
 * dizilerinin uzunluğundan türetilir. Yorum satırları taranmaz (kuralı anlatan açıklamalar olabilir).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';
import { planComparison } from '@/components/karay/plans';

const dir = new URL('../../src/components/karay/', import.meta.url);
// Metin sözlükte: dosyalar Türkçe metinleriyle okunur (support/turkce-kaynak); sözlüğün kendisi de taranır
const page = await turkceKaynak('src/app/karay/page.tsx');
const sozluk = [KARAY_TANITIM, KARAY_VITRIN].map((m) => [`${m.ad}.ts`, Object.values(m.tr).map((v) => `'${v}'`).join('\n')]);
const files = [['page.tsx', page], ...sozluk];
for (const f of readdirSync(dir).filter((f) => /\.(tsx|ts)$/.test(f) && !/(logic|karay-lead-form)/.test(f))) files.push([f, await turkceKaynak(`src/components/karay/${f}`)]);
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

/** Okunur metin: tırnaklı dizgeler ve JSX metin düğümleri (sınıf adı gibi görünenler hariç) */
function copyOf(src) {
  const code = stripComments(src);
  const out = [];
  for (const m of code.matchAll(/'([^'\n]{12,})'|"([^"\n]{12,})"|`([^`]{12,})`|>([^<>{}\n]{6,})</g)) out.push(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return out.filter((t) => /\p{L}{4,}\s+\p{L}{2,}/u.test(t) && !/[[\]_]/.test(t));
}

const BANNED_WORDS = [/müşteri(miz)?\s+sayısı/i, /referans/i, /\byorum/i, /★/, /memnuniyet/i, /güvenen/i, /kullanıyor/i, /ofis(e)?\s+hizmet\s+veriyoruz/i, /\d+\s*(ofis|müşteri|kullanıcı)\b/i];
const BANNED_NUMERIC = [/\b\d{2,}\s*(\+|%)/];

describe('uydurma istatistik, yorum ve referans yok', () => {
  for (const [name, src] of files) {
    test(name, () => {
      const text = copyOf(src);
      for (const t of text) {
        for (const re of [...BANNED_WORDS, ...BANNED_NUMERIC]) assert.doesNotMatch(t, re, `${name}: "${t}"`);
      }
    });
  }
  test('okunur metin gerçekten bulundu (tarayıcı boş geçmiyor)', () => {
    assert.ok(copyOf(page).length > 10);
  });
});

describe('rakamlar sabitlerden türetilir', () => {
  // 17.12.2026 (APEX + SIGNATURE): rakam şeridi FactsBand yerine page.tsx'teki FACTS dizisi + ortak <CountUp> (yalnız gerçek veri)
  test('page.tsx rakam şeridi dizi uzunluklarını kullanır', () => {
    for (const re of [/MODULES\.length/, /THEME_LIST\.length/, /GALLERY_FAMILIES\.length/, /ROLES\.length/, /PLAN_IDS\.length/]) assert.match(page, re);
  });
  test('FACTS değerleri elle yazılmış sayı değil', () => {
    const facts = page.slice(page.indexOf('const FACTS = ['), page.indexOf('] as const', page.indexOf('const FACTS = [')));
    assert.ok(facts.length > 40);
    assert.doesNotMatch(facts, /value:\s*\d/);
    assert.equal((facts.match(/value:/g) ?? []).length, (facts.match(/\.length/g) ?? []).length);
  });
  test('sayaç sunucu çıktısında gerçek sayıyı yazar (CountUp, ky-fact-real)', () => {
    assert.match(page, /<b className="ky-fact-real">\s*<CountUp value=\{f\.value\} \/>/);
    const cu = readFileSync(new URL('../../src/components/motion/count-up.tsx', import.meta.url), 'utf8');
    assert.match(cu, /\{final\}/);
  });
  test('hero ürün çizimi örnek olduğunu söyler; yorum/puan/yüzde içermez', () => {
    assert.match(page, /Örnek arayüz çizimi; ad ve sayılar örnektir\./);
    const mock = files.find(([f]) => f === 'hero-mock.tsx')[1];
    assert.match(mock, /aria-hidden="true"/);
    for (const t of copyOf(mock)) assert.doesNotMatch(t, /%|★|puan|yorum/i, t);
  });
  test('canlı olmayan yetenekler anlatılmaz (çevrimiçi ödeme, sabah özeti e-postası; Talep Radar 17.12.2026 canlı)', () => {
    for (const [name, src] of files) {
      const text = copyOf(src).join(' ');
      assert.doesNotMatch(text, /çevrimiçi ödeme|online ödeme|kredi kart|sabah özeti/i, name);
    }
  });
});

describe('katalogdan çalışma anında gelen metin', () => {
  // Y-1 (PR #85): paket etiketleri kaynakta değil katalogda; canlı olmayan yetenek etiketi sayfaya sızmaz
  test('paket karşılaştırma etiketlerinde canlı olmayan yetenek yok', () => {
    for (const r of planComparison()) assert.doesNotMatch(r.label, /ödeme|sabah özeti/i, r.key);
  });
});
