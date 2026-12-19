/**
 * KARAY sayfası: (1) canlı tema önizlemesi (gerçek tema motoru, data-live-preview) karay temel sıfırlamalarından etkilenmez — katmansız karay CSS'i
 * katmanlı Tailwind sınıflarını (text-white, mt-2 ...) ezerdi: önizlemede okunmaz metin (koyu üstüne koyu) çıkardı; (2) bölüm başlık kimlikleri tekil;
 * (3) KARO hareketi yalnızca KARAY sayfasında seviye kapılı (opt-in), diğer yüzeyler varsayılanı korur.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/app/karay/karay.css').replace(/\/\*[\s\S]*?\*\//g, '');

describe('tema önizlemesi izolasyonu', () => {
  test('.karay-site altındaki öğe sıfırlamaları (h1-4, p, ul, img, button, :focus-visible ...) @layer base içindedir (utility sınıfları ezer) ve :where ile sıfır özgüllüktedir', () => {
    const m = css.match(/@layer base \{([\s\S]*?)\n\}/);
    assert.ok(m, '@layer base bloğu yok');
    const lines = m[1].split('\n').map((l) => l.trim()).filter(Boolean);
    assert.ok(lines.length >= 7, `${lines.length} sıfırlama`);
    for (const l of lines) assert.match(l, /^:where\(\.karay-site /, l.slice(0, 80));
    // katmansız .karay-site element sıfırlaması kalmadı
    assert.doesNotMatch(css.replace(m[0], ''), /(^|\n):where\(\.karay-site[ :]/);
  });
  test('katmansız karay kuralları bare element seçicisiyle (h1, button ...) önizlemeye uygulanmaz', () => {
    // .karay-site'ın altında element seçicisi kullanan her kural önizlemeyi dışlamalı ya da :where/.ky-* sınıfı taşımalı
    const bad = [...css.matchAll(/(^|\n)(\.karay-site[^{\n]*)\{/g)].map((m) => m[2].trim()).filter((sel) => /\.karay-site\s+(h[1-6]|p|ul|ol|li|a|button|img|svg|input|textarea|span|div)\b/.test(sel) && !sel.includes('data-live-preview') && !/\.ky-|\[role=|\[data-motion/.test(sel));
    assert.deepEqual(bad, []);
  });
});

describe('bölüm başlıkları', () => {
  // 17.12.2026 (APEX + SIGNATURE): "01 / …" numaralı etiketler kalktı (numara yalnız gerçek sıralı içerikte: talep yolu, kurulum).
  // Her bölümün kimliği ve başlığı tekildir; başlık sırası h1 → h2 → h3.
  test('page.tsx: tek h1; bölüm başlık kimlikleri (karay-*) tekrarsız; aria-labelledby karşılıkları var', () => {
    const src = read('src/app/karay/page.tsx');
    assert.equal((src.match(/<h1\b/g) ?? []).length, 1);
    const ids = [...src.matchAll(/id="(karay-[a-z]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, ids.join(','));
    for (const m of src.matchAll(/aria-labelledby="(karay-[a-z]+)"/g)) assert.ok(ids.includes(m[1]), m[1]);
    assert.ok(ids.length >= 10, `${ids.length} bölüm`);
    assert.doesNotMatch(src, /\b\d\d <b>\//);
  });
});

describe('KARO hareket seviyesi', () => {
  test('KaroMascot animate prop (varsayılan true: /platform ve panel değişmez); KARAYS sayfası KarayKaro ile seviye >= 2', () => {
    const karo = read('src/components/brand/karo-mascot.tsx');
    assert.match(karo, /animate = true/);
    assert.match(karo, /!animate \|\| reduce\.matches/);
    assert.match(read('src/components/karay/karay-karo.tsx'), /animate=\{level >= 2\}/);
    assert.match(read('src/app/karay/page.tsx'), /<KarayKaro /);
    assert.doesNotMatch(read('src/app/karay/page.tsx'), /<KaroMascot/);
    assert.doesNotMatch(read('src/components/panel/platform-auth-card.tsx'), /animate=/);
  });
});
