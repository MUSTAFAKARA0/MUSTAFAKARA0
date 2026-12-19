/**
 * karays.com hareketi (APEX + SIGNATURE, 17.12.2026): sahne hareketi yalnız GSAP'ta (@/lib/motion/gsap → useMotion: "hareketi azalt"
 * ya da data-motion="off" iken hiç kurulmaz). CSS yalnız hero ön-durumu ve hover/basma geçişlerini taşır; ikisi de "hareketi azalt"
 * yokken tanımlıdır. Hero sahnesi sonlu (WCAG 2.2.2), metni saydamlaştırmaz, bitince satır içi stilleri temizler; talep yolu sunucu
 * çıktısında eksiksizdir; sayfa içi kayma "hareketi azalt"ta tarayıcının anlık atlamasıdır. Açılış betiği sayfada; seçici yok.
 * (Önceki "Gün Işığı" CSS seviye kapıları, hero yeniden giydirme penceresi ve kayan şerit kaldırıldı; bu test onların yerine geçer.)
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const css = read('src/app/karay/karay.css').replace(/\/\*[\s\S]*?\*\//g, '');
const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const hero = read('src/components/karay/hero-scene.tsx');
const journey = read('src/components/karay/journey.tsx');
const glide = read('src/components/karay/anchor-glide.tsx');

describe('hero sahnesi', () => {
  test('ön-durum yalnız hareket serbestken (html[data-motion] ≠ off), sahne başlamadan (data-hero-run yok) ve yalnız transform', () => {
    const pre = blocks.filter((b) => b.sel.includes('[data-hero='));
    assert.ok(pre.length >= 2, `${pre.length} kural`);
    for (const b of pre) {
      assert.match(b.sel, /^html\[data-motion\]:not\(\[data-motion='off'\]\) \.ky-hero__scene:not\(\[data-hero-run\]\)/, b.sel);
      assert.match(b.body.trim(), /^transform: translateY\(\d+px\);?$/, b.sel);
    }
    const i = css.indexOf("[data-hero='line']");
    assert.ok(css.lastIndexOf('@media (prefers-reduced-motion: no-preference)', i) > -1);
  });
  test('D-3: başlık, etiket, açıklama ve düğmelerin ön-durum kayması eşit ve GSAP başlangıcıyla aynı (geç yüklemede binme yok)', () => {
    const offsetOf = (part) => {
      const b = blocks.find((x) => x.sel.includes('[data-hero=') && new RegExp(`\\[data-hero='${part}'\\]`).test(x.sel));
      assert.ok(b, part);
      return Number(b.body.match(/translateY\((\d+)px\)/)[1]);
    };
    const ys = ['kicker', 'line', 'support'].map(offsetOf);
    assert.deepEqual(new Set(ys).size, 1, `kaymalar farklı: ${ys.join(', ')}`);
    assert.equal(Number(hero.match(/const PRE_Y = (\d+);/)?.[1]), ys[0]);
  });
  test('sahne useMotion ile kurulur (GSAP doğrudan içe aktarılmaz), başlarken data-hero-run yazar, satır içi stilleri temizler', () => {
    assert.match(hero, /from '@\/lib\/motion\/gsap'/);
    assert.doesNotMatch(hero, /from 'gsap'|@gsap\/react/);
    assert.match(hero, /root\.setAttribute\('data-hero-run', ''\)/);
    assert.match(hero, /clearProps: 'transform'/);
    assert.doesNotMatch(hero, /opacity|autoAlpha/);
  });
  test('sonlu: sonsuz tekrar yok, nabız en çok birkaç kez (toplam < 5 sn)', () => {
    assert.doesNotMatch(hero, /repeat:\s*-1/);
    const reps = [...hero.matchAll(/repeat:\s*(\d+)/g)].map((m) => Number(m[1]));
    for (const r of reps) assert.ok(r <= 3, `repeat ${r}`);
  });
  test('imleç eğimi yalnız ince imleçte; dinleyiciler temizlenir', () => {
    assert.match(hero, /\(hover: hover\) and \(pointer: fine\)/);
    assert.match(hero, /removeEventListener\('pointermove'/);
  });
});

describe('talep yolu ve sayfa içi kayma', () => {
  test('talep yolu: vurgusuz durum yalnız hareket kurulunca (data-live), sunucu çıktısında bütün adımlar vurgulu', () => {
    assert.match(journey, /root\.setAttribute\('data-live', ''\)/);
    assert.match(journey, /root\.removeAttribute\('data-live'\)/);
    assert.ok(blocks.filter((b) => b.sel.includes('.ky-jr__step:not([data-on])')).every((b) => b.sel.includes('[data-live]')));
    assert.doesNotMatch(journey, /opacity/);
  });
  test('sayfa içi kayma GSAP ile (useMotion); sayfanın kendi kaydırması anlık; kayma bitince odak hedefe taşınır', () => {
    assert.match(glide, /useMotion\(/);
    assert.match(glide, /focus\(\{ preventScroll: true \}\)/);
    assert.match(glide, /history\.pushState/);
    assert.match(css, /html:has\(\.karay-site\) \{ scroll-padding-top: 5\.5rem; scroll-behavior: auto; \}/);
  });
  test('seviye 0 (data-motion="off") tüm animasyon ve geçişi kapatır', () => {
    assert.match(css, /\.karay-site\[data-motion='off'\] \*[\s\S]*animation: none !important;\s*transition: none !important/);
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
