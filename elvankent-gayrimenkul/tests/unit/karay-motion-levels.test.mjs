/**
 * KARAYS hareket seviyeleri (0-3, D "Gün Işığı"): kaydırma/giriş animasyonları yalnızca seviye >= 2'de ve "hareketi azalt" yokken;
 * seviye 0 = data-motion="off" eski durdurma anahtarıyla uyumlu; hero penceresi duraklat denetimli ve sonlu (WCAG 2.2.2);
 * reveal metni saydamlaştırmaz; satır içi açılış betiği sayfada.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/app/karay/karay.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** Süslü parantezsiz (en içteki) bloklar: [seçici, gövde, öncesindeki at-kural yığını yok sayılır] */
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const GATE = "[data-motion='2'], [data-motion='3']";
const gated = (sel) => sel.includes(`:is(${GATE})`) || sel.includes("[data-motion='3']");
const offGate = (sel) => sel.includes(":not([data-motion='2']):not([data-motion='3'])");

describe('seviye kapıları', () => {
  test('kaydırma/giriş animasyonları (rise, word, draw, grow, count, scroll) yalnızca seviye >= 2 seçicisinde (ya da onu kapatan seçicide)', () => {
    const SCROLLISH = /animation(-name)?:\s*(ky-rise|ky-word|ky-draw|ky-grow(-y)?|ky-count|ky-scroll)\b/;
    const found = blocks.filter((b) => SCROLLISH.test(b.body));
    assert.ok(found.length >= 6, `${found.length} kural`);
    for (const b of found) assert.ok(gated(b.sel) || offGate(b.sel) || b.sel === '.ky-track', `kapısız: ${b.sel}`);
  });
  test('tasarım şeridi: seviye < 2 iken şerit durur ve kopya sıra gizlenir', () => {
    assert.ok(blocks.some((b) => offGate(b.sel) && b.sel.includes('.ky-track') && /animation:\s*none/.test(b.body)));
    assert.ok(blocks.some((b) => offGate(b.sel) && b.sel.includes('li.ky-copy') && /display:\s*none/.test(b.body)));
  });
  test('reveal: [data-reveal] kuralları yalnızca transform kullanır (opacity yok) ve "pending" yalnızca seviye >= 2', () => {
    for (const b of blocks.filter((x) => x.sel.includes('data-reveal'))) assert.doesNotMatch(b.body, /opacity|visibility|display/, b.sel);
    const pend = blocks.find((b) => b.sel.includes("[data-reveal='pending']") && /transform:\s*translateY/.test(b.body));
    assert.ok(pend && gated(pend.sel));
  });
  test('seviye 3 imleç etkisi yalnızca seviye 3 + ince imleç (hover: hover, pointer: fine)', () => {
    const at = css.indexOf("[data-motion='3'] .ky-hero::after");
    assert.ok(at > 0);
    assert.match(css.slice(Math.max(0, at - 200), at), /\(hover: hover\) and \(pointer: fine\)/);
  });
  test('seviye 0 (data-motion="off") tüm animasyon ve geçişi kapatır, kopya sırayı gizler, reveal dönüşümünü sıfırlar', () => {
    assert.match(css, /\.karay-site\[data-motion='off'\] \*[\s\S]*animation: none !important;\s*transition: none !important/);
    assert.ok(blocks.some((b) => b.sel.includes("[data-motion='off'] [data-reveal]") && /transform:\s*none/.test(b.body)));
    assert.ok(blocks.some((b) => b.sel.includes("[data-motion='off'] .ky-track > li.ky-copy") && /display:\s*none/.test(b.body)));
  });
  test('kaydırmaya bağlı CSS (animation-timeline) özellik sorgusu içinde; desteklemeyen tarayıcı son halde kalır', () => {
    const i = css.indexOf('@supports (animation-timeline: view())');
    assert.ok(i > 0);
    for (const b of blocks.filter((x) => /animation-timeline/.test(x.body))) assert.ok(css.indexOf(b.body) > i, b.sel);
  });
});

describe('hero yeniden giydirme penceresi (WCAG 2.2.2)', () => {
  const hero = read('src/components/karay/hero-skin.tsx');
  test('duraklat/oynat düğmesi aria-pressed ve değişen etiketle; önceki/sonraki var', () => {
    assert.match(hero, /aria-pressed=\{!auto\}/);
    assert.match(hero, /Otomatik geçişi duraklat/);
    assert.match(hero, /Otomatik geçişi başlat/);
    assert.match(hero, /Önceki aile/);
    assert.match(hero, /Sonraki aile/);
  });
  test('otomatik geçiş yalnızca seviye >= 2, aralık sabit ve bir tur sonunda kendiliğinden durur (sonsuz otomatik güncelleme yok)', () => {
    assert.match(hero, /level >= 2/);
    assert.match(hero, /steps >= n[\s\S]{0,80}clearInterval/);
    assert.match(hero, /setPaused\(true\)/);
    const step = Number(hero.match(/STEP_MS = (\d+)/)?.[1]);
    assert.ok(step >= 3000 && step <= 8000, `${step} ms`);
  });
  test('elle gezinmek otomatik geçişi durdurur; sekme gizliyken ilerlemez', () => {
    assert.match(hero, /const go = [\s\S]*setPaused\(true\)/);
    assert.match(hero, /document\.hidden/);
  });
});

describe('açılış betiği', () => {
  test('page.tsx satır içi MOTION_BOOT_SCRIPT yazar (hidratasyondan önce)', () => {
    const page = read('src/app/karay/page.tsx');
    assert.match(page, /<script dangerouslySetInnerHTML=\{\{ __html: MOTION_BOOT_SCRIPT \}\} \/>/);
  });
  // 16.12.2026 ürün sahibi kararı: "Hareket 0-3" seçicisi kaldırıldı; seviye cihazdan ve "hareketi azalt" ayarından türer
  test('hareket seçicisi yok (karay üst menü, mobil menü, alt bilgi); sayfa seviye seçtirmez', () => {
    for (const f of ['src/components/karay/karay-header.tsx', 'src/components/karay/karay-footer.tsx', 'src/app/karay/page.tsx']) {
      assert.doesNotMatch(read(f), /MotionSelect|Hareket seviyesi/, f);
    }
    assert.doesNotMatch(read('src/components/karay/motion-state.ts'), /localStorage/);
  });
  // GSAP (gsap, @gsap/react) 16.12.2026'da ürün sahibinin kararıyla izinlidir; KARAYS_DESIGN_SYSTEM.md 2.3 "JS bütçesi".
  test('GSAP dışında yeni animasyon kütüphanesi yok; seviye çekirdeği src/lib/motion/level.ts', () => {
    const pkg = JSON.parse(read('package.json'));
    for (const banned of ['framer-motion', 'motion', 'lottie-web', 'react-spring', 'animejs']) assert.ok(!(banned in pkg.dependencies), banned);
    assert.match(read('src/components/karay/motion-state.ts'), /from '@\/lib\/motion\/level'/);
  });
});
