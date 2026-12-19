/**
 * Ortak hareket altyapısı (APEX + SIGNATURE, 2027): GSAP 3 + useGSAP + ScrollTrigger tek giriş noktasından.
 *  MI-01 değerler: süreler/eğriler belirteçlerle aynı; sıralı giriş sınırları (choreograph: ürün 30-80 ms, toplam ≤ 300 ms)
 *  MI-02 GSAP yalnız src/lib/motion/gsap.ts üzerinden içe aktarılır; o dosya istemci modülüdür
 *  MI-03 "hareketi azalt" kapısı: matchMedia(no-preference) + data-motion="off"; temizlik (revert) var
 *  MI-04 ilkel bileşenler: istemci bileşeni, metin saydamlaşmaz (opacity/autoAlpha yok), sunucu çıktısı son halinde
 *  MI-05 "Hareket 0-3" seçicisi yok (PR #68): seçici bileşeni, saklanan tercih anahtarı ve depolama okuması kalmadı
 *  MI-06 GSAP dışında animasyon kütüphanesi yok; GSAP sürümü kilit dosyasında, lisans notu KAYNAKLAR.md'de
 *  MI-07 ScrollTrigger ihtiyaç anında: statik içe aktarma yok; dinamik içe aktarma yalnız kaydırmalı dalda, yükleme bitmeden
 *        içerik gizlenmez, sökülmede geç gelen kurulum iptal edilir; açılışta-giriş (when="mount") ScrollTrigger istemez
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { MOTION, MOTION_OK_QUERY, countValue, seconds, staggerDelay } from '../../src/lib/motion/tokens.ts';

const ROOT = new URL('../..', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const walk = (dir, out = []) => {
  for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
};

describe('hareket değerleri', () => {
  test('MI-01 süreler, sıralı giriş ve sayaç', () => {
    assert.deepEqual(MOTION.duration, { press: 140, swap: 260, enter: 520, scene: 1100 });
    assert.equal(seconds('enter'), 0.52);
    assert.equal(MOTION_OK_QUERY, '(prefers-reduced-motion: no-preference)');
    // ürün arayüzü: adım 30-80 ms, toplam gecikme ≤ 300 ms; 100. öğe 6. öğeden geç gelmez
    assert.ok(MOTION.stagger.ui >= 0.03 && MOTION.stagger.ui <= 0.08);
    assert.ok(staggerDelay(100, 'ui') <= 0.3);
    assert.equal(staggerDelay(100, 'ui'), staggerDelay(6, 'ui'));
    assert.equal(staggerDelay(0, 'ui'), 0);
    assert.equal(staggerDelay(-3, 'ui'), 0);
    // tanıtım: 100-150 ms
    assert.ok(MOTION.stagger.marketing >= 0.1 && MOTION.stagger.marketing <= 0.15);
    assert.ok(staggerDelay(50, 'marketing') <= 1);
    // sayaç: 0'dan başlar, tam hedefte biter, hedefi aşmaz, bozuk girdide 0
    assert.equal(countValue(1234, 0), 0);
    assert.equal(countValue(1234, 1), 1234);
    assert.equal(countValue(1234, 2), 1234);
    assert.equal(countValue(1234, 0.5), 617);
    assert.equal(countValue(4.7, 0.5, 1), 2.4);
    assert.equal(countValue(4.7, 1, 1), 4.7);
    assert.equal(countValue(Number.NaN, 0.5), 0);
    for (let p = 0; p <= 1; p += 0.05) assert.ok(countValue(87, p) <= 87);
  });
});

describe('GSAP tek giriş noktası', () => {
  const entry = 'src/lib/motion/gsap.ts';
  test('MI-02 gsap, gsap/ScrollTrigger ve @gsap/react yalnız src/lib/motion/gsap.ts içinde içe aktarılır', () => {
    const direct = walk('src').filter((f) => /from\s+['"](gsap(\/[\w-]+)?|@gsap\/react)['"]|import\(\s*['"]gsap/.test(code(f)));
    assert.deepEqual(direct, [entry]);
    assert.match(read(entry), /^'use client';/);
    // useGSAP kaydı modül yüklenince yapılır; ScrollTrigger burada KAYDEDİLMEZ (ayrı parça, MI-07)
    assert.match(code(entry), /gsap\.registerPlugin\(useGSAP\);/);
    assert.doesNotMatch(code(entry), /registerPlugin\(useGSAP, ScrollTrigger\)/);
    // sunucuda çalışmaz: kayıt tarayıcı denetimiyle
    assert.match(code(entry), /typeof window === 'undefined'/);
  });
  test('MI-03 "hareketi azalt" kapısı ve temizlik', () => {
    const src = code(entry);
    assert.match(src, /mm\.add\(MOTION_OK_QUERY/);
    assert.match(src, /getAttribute\('data-motion'\) === 'off'/);
    assert.match(src, /if \(!motionAllowed\(\)\) return;/);
    assert.match(src, /return \(\) => mm\.revert\(\);/);
    assert.match(src, /useGSAP\(/);
    assert.match(src, /scope, dependencies: \[\.\.\.dependencies, scroll\], revertOnUpdate: true/);
  });
  test('MI-04 ilkel bileşenler: istemci bileşeni, yalnız useMotion, metin saydamlaşmaz', () => {
    const files = walk('src/components/motion');
    assert.deepEqual(files.map((f) => path.basename(f)).sort(), ['count-up.tsx', 'reveal.tsx']);
    for (const f of files) {
      const src = code(f);
      assert.match(read(f), /^'use client';/, f);
      assert.match(src, /useMotion\(/, f);
      assert.doesNotMatch(src, /opacity|autoAlpha|visibility/, `${f}: metin saydamlaştırılmaz`);
      assert.doesNotMatch(src, /useEffect|useLayoutEffect|requestAnimationFrame|setInterval/, `${f}: zamanlama GSAP'ta`);
    }
    // Sayaç: sunucu çıktısı gerçek değerdir; ekran okuyucu son değeri okur; kesintide son değere döner
    const count = code('src/components/motion/count-up.tsx');
    assert.doesNotMatch(count, /aria-label/, 'rolsüz span üzerinde aria-label güvenilmez');
    assert.match(count, /aria-hidden="true"[^>]*>\{final\}<\/span>/, 'animasyonlu metin ekran okuyucudan gizli');
    assert.match(count, /className="sr-only">\{final\}<\/span>/, 'son değer görsel-gizli metinle verilir');
    assert.match(count, /root\.firstChild\?\.firstChild/, 'yalnız animasyonlu metin düğümü güncellenir');
    assert.match(count, /node\.nodeValue = final;/);
    assert.match(count, /tabular-nums/);
    // Giriş: yalnız transform (y) ya da clip-path; bitince satır içi stil temizlenir
    const reveal = code('src/components/motion/reveal.tsx');
    assert.match(reveal, /clearProps: 'transform'/);
    assert.match(reveal, /clearProps: 'clipPath'/);
    assert.match(reveal, /once: true/);
  });

  test('Reveal wipe+scroll: içerik hiçbir koşulda kalıcı gizli kalmaz', () => {
    const reveal = code('src/components/motion/reveal.tsx');
    // Gizleme (clip-path) yalnız oynatma güvencesiyle birlikte kurulur
    assert.match(reveal, /ScrollTrigger\.create\(/, 'wipe için öğe başına tetik');
    assert.match(reveal, /isInViewport/, 'kurulumda zaten görünümdeyse hemen oynar');
    assert.match(reveal, /ScrollTrigger\.addEventListener\('refresh'/, 'refresh sonrası görünüm denetimi');
    assert.match(reveal, /end: 'bottom bottom'/, 'sayfa sonuna ulaşılınca biter');
    assert.match(reveal, /onLeave:/, 'tetik noktası atlanırsa da oynar');
    assert.match(reveal, /if \(played\) return/, 'bir kez oynar');
  });
});

describe('ScrollTrigger ihtiyaç anında yüklenir', () => {
  const entry = 'src/lib/motion/gsap.ts';
  // useMotion gövdesi (uygulama imzasından dosya sonuna kadar olan bölüm)
  const useMotionBody = () => {
    const src = code(entry);
    const start = src.search(/export function useMotion\(.*options: \{ scroll\?: boolean \} = \{\}\): void \{$/m);
    assert.ok(start > 0, 'useMotion uygulama imzası (options: { scroll?: boolean } = {})');
    return src.slice(start);
  };

  test('MI-07a statik ScrollTrigger içe aktarması ve değer dışa aktarımı yok; tek dinamik içe aktarma yükleyicide', () => {
    const src = code(entry);
    // gsap/ScrollTrigger'dan yalnız TÜR alınabilir (derlemede silinir, pakete girmez)
    const lines = src.split('\n').filter((l) => /from\s+['"]gsap\/ScrollTrigger['"]/.test(l));
    assert.ok(lines.length >= 1, 'tür içe aktarması beklenir');
    for (const l of lines) assert.match(l, /^import type \{/, `statik değer içe aktarması olmamalı: ${l}`);
    assert.doesNotMatch(src, /require\(\s*['"]gsap\/ScrollTrigger/);
    // Dışa aktarım: ScrollTrigger değeri yeniden dışa aktarılmaz (başka modülün statik olarak çekmesi engellenir)
    assert.match(src, /^export \{ gsap, useGSAP \};$/m);
    assert.doesNotMatch(src, /^export \{[^}]*\bScrollTrigger\b[^}]*\}/m);
    // Tam olarak bir dinamik içe aktarma, loadScrollTrigger içinde; başarısızlıkta önbellek boşaltılır (yeniden denenir)
    const dyn = src.match(/import\(\s*['"]gsap\/ScrollTrigger['"]\s*\)/g) ?? [];
    assert.equal(dyn.length, 1, 'tek dinamik içe aktarma');
    const loader = src.slice(src.indexOf('export function loadScrollTrigger('), src.indexOf('export function motionAllowed('));
    assert.match(loader, /typeof window === 'undefined'/, 'sunucuda yüklenmez');
    assert.match(loader, /scrollTriggerLoad \?\?= import\('gsap\/ScrollTrigger'\)/, 'tek sefer yüklenir');
    assert.match(loader, /gsap\.registerPlugin\(ScrollTrigger\)/, 'yüklenince kaydedilir');
    assert.match(loader, /ScrollTrigger\.refresh\(\)/, 'load sonrası yeniden ölçüm yükleyiciye taşındı');
    assert.match(loader, /\.catch\([^)]*\) => \{\s*scrollTriggerLoad = null;\s*throw/, 'hata: önbellek boşalır, hata çağırana iletilir');
    // registerGsap ScrollTrigger'a dokunmaz
    const reg = src.slice(src.indexOf('export function registerGsap('), src.indexOf('let scrollTriggerLoad'));
    assert.doesNotMatch(reg, /ScrollTrigger/);
  });

  test('MI-07b useMotion: yükleyici yalnız kaydırmalı dalda; içerik yükleme bitene dek kurulmaz; iptal ve bağlam temizliği', () => {
    const body = useMotionBody();
    // Yükleyici useMotion'da tam bir kez ve "scroll değilse dön" dalından SONRA çağrılır
    const calls = body.match(/loadScrollTrigger\(\)/g) ?? [];
    assert.equal(calls.length, 1);
    const gate = body.indexOf('if (!motionAllowed()) return;');
    const mountBranch = body.search(/if \(!scroll\) return \(setup as \(tools: MotionTools\) => Cleanup\)\(\{ gsap, root \}\)/);
    const load = body.indexOf('loadScrollTrigger()');
    assert.ok(gate > 0 && mountBranch > gate && load > mountBranch, 'sıra: hareket kapısı → açılışta-giriş dönüşü → yükleme');
    // Açılışta-giriş dalı ScrollTrigger vermez
    assert.doesNotMatch(body.slice(mountBranch, load), /ScrollTrigger/);
    assert.equal(body.match(/options\.scroll === true/g)?.length, 1, 'yalnız açıkça scroll: true');
    // Kurulum yalnız yükleme SONRASINDA, iptal edilmemişse ve hareket hâlâ serbestse; matchMedia bağlamına eklenir
    const after = body.slice(load);
    assert.match(after, /if \(cancelled \|\| !motionAllowed\(\)\) return;\s*ctx\.add\(\(\) => setup\(\{ gsap, ScrollTrigger, root \}\)\);/);
    // setup çağrısı yükleyiciden önce (senkron) yapılmaz: kaydırmalı dalda setup tek yerde, then içinde
    assert.equal(body.match(/setup\(\{ gsap, ScrollTrigger, root \}\)/g)?.length, 1);
    // Bağlam geri alınınca (sökülme, bağımlılık değişimi, "hareketi azalt") geç gelen kurulum iptal edilir
    assert.match(after, /return \(\) => \{\s*cancelled = true;\s*\};/);
    // Yalnız yükleme hatası yutulur (then'in ikinci işlevi); setup hatası yutan bir .catch yok
    assert.match(after, /\(\) => undefined,\s*\);/);
    assert.doesNotMatch(after.slice(0, after.indexOf('return () => mm.revert();')), /\.catch\(/);
  });

  test('MI-07c ilkeller: kaydırmalı istek yalnız when="scroll"; gizleme/öteleme ScrollTrigger hazırken kurulur', () => {
    const reveal = code('src/components/motion/reveal.tsx');
    const count = code('src/components/motion/count-up.tsx');
    for (const [f, src] of [['reveal', reveal], ['count-up', count]]) {
      assert.match(src, /\{ scroll: when === 'scroll' \},?\s*\);/, `${f}: scroll seçeneği yalnız when="scroll"`);
    }
    // Reveal: açılışta-giriş dalı önce döner; ScrollTrigger yoksa hiçbir gizleme (clip-path) / öteleme (y) kurulmaz
    const mount = reveal.indexOf("if (when === 'mount') {");
    const guard = reveal.indexOf('if (!ScrollTrigger) return;');
    const firstSet = reveal.indexOf('gsap.set(targets');
    assert.ok(mount > 0 && guard > mount && firstSet > guard, 'sıra: mount dönüşü → ScrollTrigger koruması → gsap.set');
    // Repo genelinde ScrollTrigger değeri @/lib/motion/gsap'tan statik olarak alınmaz
    const users = walk('src').filter((f) => /import\s*\{[^}]*\bScrollTrigger\b[^}]*\}\s*from\s*['"]@\/lib\/motion\/gsap['"]/.test(code(f)));
    assert.deepEqual(users, []);
  });
});

describe('seçici yok, kütüphane kısıtı', () => {
  test('MI-05 "Hareket 0-3" seçicisi ve saklanan tercih kalmadı', () => {
    for (const f of ['src/components/admin/motion-select.tsx', 'src/components/karay/motion-select.tsx', 'src/components/platform/motion-select.tsx']) assert.ok(!existsSync(path.join(ROOT, f)), f);
    const level = code('src/lib/motion/level.ts');
    assert.doesNotMatch(level, /localStorage|LEVEL_KEY|parseStored|serializeLevel/);
    const users = walk('src').filter((f) => /MotionSelect|ky:(admin-|platform-)?motion['"`]/.test(code(f)));
    assert.deepEqual(users, []);
  });
  test('MI-06 GSAP dışında animasyon kütüphanesi yok', () => {
    const pkg = JSON.parse(read('package.json'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const banned of ['framer-motion', 'motion', 'lottie-web', 'react-spring', 'animejs', 'aos', 'locomotive-scroll', 'lenis']) assert.ok(!(banned in deps), banned);
    assert.ok('gsap' in pkg.dependencies && '@gsap/react' in pkg.dependencies);
    const lock = JSON.parse(read('package-lock.json'));
    assert.match(lock.packages['node_modules/gsap'].version, /^3\.\d+\.\d+$/);
    assert.match(lock.packages['node_modules/gsap'].resolved, /^https:\/\/registry\.npmjs\.org\//);
    assert.match(read('../.claude/skills/KAYNAKLAR.md'), /gsap\.com\/standard-license/);
  });
});
