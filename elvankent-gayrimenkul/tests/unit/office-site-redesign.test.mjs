/**
 * Ofis siteleri yenilemesi (2027) — PR #87 inceleme bulgularının kalıcı testleri.
 *  OSR-01 Klasik alt bilgi bandındaki telefon yalnız "İletişim bilgilerini göster" açıkken çizilir (footer.showContact).
 *  OSR-02 Yalın temanın saydam arama paneli kuralı fotoğraf üstü panele (data-tone="photo") uygulanmaz: fotoğraf
 *         perdesine binen panel her zaman opak yüzeydir (okunurluk görsele bağlı kalmaz).
 *  OSR-03 Kategori bento ızgarası 2, 3 ve 4 karoda geniş ekranda boş hücre bırakmaz.
 *  OSR-04 Hero varyantı → arama panelinin `tone`'u panelin ARKASINDAKİ zemini anlatır: fotoğraf perdesine binen panel
 *         (overlay, centered) "photo"; düz yüzeydeki panel (split, cinematic, editorial, showcase) "surface". Yalın
 *         temanın çizgi formu (border-block) yalnız "surface" panele uygulanır; split'te de uygulanmalı.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGNATURE } from '@/theme-engine/signature-css';
import { categoryGrid } from '@/components/home/category-layout';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('OSR-01 klasik alt bilgi bandı: telefon yalnız footer.showContact açıkken', () => {
  const src = read('src/components/layout/site-footer.tsx');
  const start = src.indexOf('ftr-banner');
  assert.ok(start > 0, 'klasik bant bulunamadı');
  const banner = src.slice(start, src.indexOf("t('iletisimFormu')", start));
  const cond = /\{([^{}]*)&&\s*\(\s*<a href=\{phone\}/.exec(banner);
  assert.ok(cond, 'bant telefon bağlantısı bulunamadı');
  assert.match(cond[1], /\bf\.showContact\b/, `telefon koşulu showContact'e bağlı değil: ${cond[1].trim()}`);
});

test('OSR-02 yalın: saydam arama paneli yalnız açık zeminde; fotoğraf tonunda uygulanmaz', () => {
  const css = SIGNATURE.yalin.static ?? '';
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.hero-search'));
  assert.ok(rules.length > 0, 'yalın arama paneli kuralı yok');
  for (const [, sel, body] of rules) {
    if (!/background:transparent|box-shadow:none/.test(body)) continue;
    for (const one of sel.split(',')) assert.match(one, /\.hero-search:not\(\[data-tone='photo'\]\)/, `fotoğraf tonunu da etkiliyor: ${one}`);
  }
});

test('OSR-03 kategori ızgarası: geniş ekranda (4 sütun × 2 satır) boş hücre yok', () => {
  for (const n of [2, 3, 4]) {
    const g = categoryGrid(n);
    if (!g.lgColumns) continue; // 2 karo: geniş ekranda da iki sütun, boşluk yok
    const cells = Array.from({ length: n }, (_, i) => g.span(i)).reduce((sum, s) => sum + s.cols * s.rows, 0);
    assert.equal(cells, g.lgColumns * g.lgRows, `${n} karo: ${cells} hücre dolu, ızgara ${g.lgColumns * g.lgRows}`);
  }
});

/** hero-search.tsx imzasındaki varsayılan ton (çağrıda `tone` verilmezse geçerli olan) */
const defaultTone = () => /\btone\s*=\s*'(photo|surface)'/.exec(read('src/components/search/hero-search.tsx'))?.[1];

/** Bir kaynak parçasındaki tek <HeroSearch .../> çağrısının çözülmüş tonu (açık `tone="..."` ya da varsayılan) */
function toneIn(fragment, where) {
  const tags = [...fragment.matchAll(/<HeroSearch\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(tags.length, 1, `${where}: tek bir <HeroSearch> bekleniyordu, bulunan ${tags.length}`);
  return /\btone="(photo|surface)"/.exec(tags[0])?.[1] ?? defaultTone();
}

/** Ton → yalın imza CSS'inde çizgi formu (border-block) taşıyan kurallardan en az biri bu tondaki panele uygulanır mı */
function yalinLineFormApplies(tone) {
  const css = SIGNATURE.yalin.static ?? '';
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.hero-search') && /border-block:1px solid/.test(m[2]));
  assert.ok(rules.length > 0, "yalın imza CSS'inde çizgi formu (border-block) kuralı yok");
  // Tanınan biçimler: `.hero-search:not([data-tone='X'])`, `.hero-search[data-tone='X']`, tona koşulsuz `.hero-search`
  return rules.some(([, sel]) =>
    sel.split(',').some((one) => {
      const not = /\.hero-search:not\(\[data-tone='(\w+)'\]\)/.exec(one);
      const is = /\.hero-search\[data-tone='(\w+)'\]/.exec(one);
      if (not) return tone !== not[1];
      if (is) return tone === is[1];
      return true;
    }),
  );
}

test('OSR-04 hero varyantı → arama paneli tonu; yalın çizgi formu split dahil düz zemindeki panele uygulanır', () => {
  assert.ok(defaultTone(), 'hero-search.tsx varsayılan tonu okunamadı');
  // hero.tsx: `if (variant === 'split') { ... }` bloğu ve geri kalan gövde (overlay ile centered aynı gövdeyi paylaşır)
  const hero = read('src/components/home/hero.tsx');
  const start = hero.indexOf("if (variant === 'split') {");
  assert.ok(start > 0, 'hero.tsx: split bloğu bulunamadı');
  const end = hero.indexOf('\n  }\n', start);
  assert.ok(end > start, 'hero.tsx: split bloğunun sonu bulunamadı');
  const split = hero.slice(start, end);
  const rest = hero.slice(0, start) + hero.slice(end);
  // hero-variants.tsx: dışa aktarılan <Ad>Hero işlevinin gövdesi
  const variants = read('src/components/home/hero-variants.tsx');
  const fn = (name) => {
    const s = variants.indexOf(`export function ${name}(`);
    assert.ok(s >= 0, `hero-variants.tsx: ${name} bulunamadı`);
    const next = variants.indexOf('\nexport function ', s + 10);
    return variants.slice(s, next > 0 ? next : undefined);
  };
  const table = {
    split: toneIn(split, 'hero.tsx split'),
    overlay: toneIn(rest, 'hero.tsx overlay/centered'),
    centered: toneIn(rest, 'hero.tsx overlay/centered'),
    cinematic: toneIn(fn('CinematicHero'), 'CinematicHero'),
    editorial: toneIn(fn('EditorialHero'), 'EditorialHero'),
    showcase: toneIn(fn('ShowcaseHero'), 'ShowcaseHero'),
  };
  const expected = { split: 'surface', overlay: 'photo', centered: 'photo', cinematic: 'surface', editorial: 'surface', showcase: 'surface' };
  assert.deepEqual(table, expected, `hero varyantı → ton tablosu beklenenden farklı: ${JSON.stringify(table)}`);
  for (const [variant, tone] of Object.entries(table)) {
    assert.equal(yalinLineFormApplies(tone), tone === 'surface', `${variant} (tone=${tone}): yalın çizgi formu ${tone === 'surface' ? 'UYGULANMALI' : 'UYGULANMAMALI'}`);
  }
});
