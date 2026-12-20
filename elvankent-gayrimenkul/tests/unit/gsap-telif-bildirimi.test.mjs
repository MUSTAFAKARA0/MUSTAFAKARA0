/**
 * GSAP telif / lisans bildirimi (scripts/gsap-telif-bildirimi.ts): saf işlevler ve derleme kancası.
 * Gerçek derleme çıktısını tests/build/gsap-telif-ciktisi.test.mjs denetler (derlemeden SONRA koşar).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GSAP_BILESENLERI,
  bildirimEkle,
  bildirimleriOku,
  eksikBildirimler,
  gsapBildirimleriniIsle,
  gsapIceAktarimDenetimi,
  gsapModulunuCoz,
  gsapTelifKancasi,
  iceAktarimlariBul,
  kaynakBildirimi,
  modulBilesenleri,
  parcadakiBilesenler,
  gsapBaglamiVar,
  surumBeyaniSayisi,
} from '../../scripts/gsap-telif-bildirimi.ts';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const NM = path.join(KOK, 'node_modules');
const oku = (goreli) => readFileSync(path.join(KOK, goreli), 'utf8');
const bildirimler = bildirimleriOku(NM);
const iz = (ad) => GSAP_BILESENLERI.find((b) => b.ad === ad).izler.join(';');
/** Küçültülmüş parça taklidi: verilen bileşenlerin izlerini taşıyan tek satırlık kod */
const sahteParca = (...adlar) => `(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push([1,e=>{"use strict";let t="${adlar.map(iz).join(';')}";e.s([])}]);`;

describe('GSAP telif bildirimi › kaynak başlıkları', () => {
  test('GT-01 uygulamanın içe aktardığı beş GSAP kaynağının hepsinde özgün başlık okunur', () => {
    assert.deepEqual([...bildirimler.keys()], ['gsap-core', 'CSSPlugin', 'Observer', 'ScrollTrigger', '@gsap/react']);
    for (const [ad, b] of bildirimler) {
      assert.ok(b.startsWith('/*!') && b.endsWith('*/'), `${ad}: /*! … */ bloğu değil`);
      assert.match(b, /Copyright \d{4}(-\d{4})?, GreenSock\. All rights reserved\./, `${ad}: telif satırı yok`);
      assert.ok(b.includes('https://gsap.com/standard-license'), `${ad}: lisans adresi yok`);
    }
  });

  test('GT-02 başlık kaynak dosyadaki metnin AYNISIDIR (yeniden yazılmaz) ve paket sürümünü taşır', () => {
    const surum = { gsap: JSON.parse(oku('node_modules/gsap/package.json')).version, react: JSON.parse(oku('node_modules/@gsap/react/package.json')).version };
    for (const b of GSAP_BILESENLERI) {
      const kaynak = oku(`node_modules/${b.kaynak}`);
      assert.ok(kaynak.includes(bildirimler.get(b.ad)), `${b.ad}: başlık kaynakta aynen yok`);
      assert.equal(kaynakBildirimi(kaynak), bildirimler.get(b.ad));
      assert.ok(bildirimler.get(b.ad).includes(b.ad === '@gsap/react' ? surum.react : surum.gsap), `${b.ad}: sürüm başlıkta yok`);
    }
    assert.equal(kaynakBildirimi('/*! başka kitaplık */ let a=1;'), null);
  });

  test('GT-03 @gsap/react için paketleyicinin çözdüğü giriş (module alanı) başlığın okunduğu dosyadır', () => {
    assert.equal(path.normalize(JSON.parse(oku('node_modules/@gsap/react/package.json')).module), path.normalize('src/index.js'));
  });
});

describe('GSAP telif bildirimi › bileşen izleri', () => {
  test('GT-04 her iz kendi kaynak dosyasında geçer, diğer GSAP dosyalarında geçmez', () => {
    for (const b of GSAP_BILESENLERI) {
      for (const i of b.izler) {
        assert.ok(oku(`node_modules/${b.kaynak}`).includes(i), `${b.ad}: "${i}" kaynakta yok (GSAP sürümü değişti mi?)`);
        for (const diger of GSAP_BILESENLERI.filter((d) => d !== b)) {
          assert.ok(!oku(`node_modules/${diger.kaynak}`).includes(i), `"${i}" ${diger.ad} içinde de geçiyor`);
        }
      }
    }
  });

  test('GT-05 izler uygulama kodunda geçmez (uygulama parçası GSAP parçası sanılmaz)', () => {
    const tara = (dizin) =>
      readdirSync(dizin, { withFileTypes: true }).flatMap((g) => (g.isDirectory() ? tara(path.join(dizin, g.name)) : /\.(ts|tsx|css)$/.test(g.name) ? [path.join(dizin, g.name)] : []));
    const izler = GSAP_BILESENLERI.flatMap((b) => b.izler);
    for (const dosya of tara(path.join(KOK, 'src'))) {
      const metin = readFileSync(dosya, 'utf8');
      for (const i of izler) assert.ok(!metin.includes(i), `"${i}" ${path.relative(KOK, dosya)} içinde geçiyor`);
    }
  });

  test('GT-04b ikincil izler: beyan taşımayan bileşenlerde (CSSPlugin, @gsap/react) var; kendi kaynağında geçer, başka hiçbir GSAP dosyasında geçmez, birincil izden bağımsızdır; birlikte hiçbir uygulama dosyasında geçmez', () => {
    const surum = JSON.parse(oku('node_modules/gsap/package.json')).version;
    const yedekli = GSAP_BILESENLERI.filter((b) => b.yedekIzler);
    assert.deepEqual(yedekli.map((b) => b.ad), ['CSSPlugin', '@gsap/react']);
    for (const b of GSAP_BILESENLERI) {
      // Beyan taşıyan bileşenin izi değişirse beyan sayımı yakalar; taşımayanın ikincil izi olmalı
      if (surumBeyaniSayisi(oku(`node_modules/${b.kaynak}`), surum) === 0) assert.ok(b.yedekIzler?.length, `${b.ad}: sürüm beyanı yok, ikincil iz gerekli`);
    }
    const digerleri = [
      ...readdirSync(path.join(NM, 'gsap')).filter((f) => f.endsWith('.js') && !['all.js', 'index.js'].includes(f)).map((f) => `gsap/${f}`),
      '@gsap/react/src/index.js',
    ];
    const tara = (dizin) => readdirSync(dizin, { withFileTypes: true }).flatMap((g) => (g.isDirectory() ? tara(path.join(dizin, g.name)) : [path.join(dizin, g.name)]));
    const uygulama = tara(path.join(KOK, 'src')).map((f) => [path.relative(KOK, f), readFileSync(f, 'utf8')]);
    for (const b of yedekli) {
      for (const i of b.yedekIzler) {
        assert.ok(oku(`node_modules/${b.kaynak}`).includes(i), `${b.ad}: ikincil iz "${i}" kaynakta yok (GSAP sürümü değişti mi?)`);
        for (const d of digerleri.filter((d) => d !== b.kaynak)) assert.ok(!oku(`node_modules/${d}`).includes(i), `ikincil iz "${i}" ${d} içinde de geçiyor`);
        for (const p of b.izler) assert.ok(!i.includes(p) && !p.includes(i), `${b.ad}: ikincil iz "${i}" birincil iz "${p}" ile örtüşüyor (bağımsız değil)`);
      }
      for (const [ad, metin] of uygulama) assert.ok(!b.yedekIzler.every((i) => metin.includes(i)), `${b.ad} ikincil izlerinin hepsi ${ad} içinde geçiyor`);
    }
  });

  test('GT-06 parça yalnız BÜTÜN izlerini taşıdığı bileşeni içerir; "gsap" sözcüğü tek başına yetmez', () => {
    assert.deepEqual(parcadakiBilesenler(sahteParca('gsap-core', 'CSSPlugin', '@gsap/react')), ['gsap-core', 'CSSPlugin', '@gsap/react']);
    assert.deepEqual(parcadakiBilesenler(sahteParca('Observer', 'ScrollTrigger')), ['Observer', 'ScrollTrigger']);
    assert.deepEqual(parcadakiBilesenler('e.s(["x",0,({gsap:e,ScrollTrigger:t,root:i})=>{e.from(i,{y:14,ease:"gsapEase"})}])'), []);
    assert.deepEqual(parcadakiBilesenler('let a="smoothOrigin";'), [], 'CSSPlugin izlerinin yalnız biri');
  });
});

describe('GSAP telif bildirimi › ekleme', () => {
  const cekirdek = ['gsap-core', 'CSSPlugin', '@gsap/react'].map((ad) => bildirimler.get(ad));

  test('GT-07 eksik başlıklar parçanın başına aynen eklenir, kod değişmez', () => {
    const parca = sahteParca('gsap-core', 'CSSPlugin', '@gsap/react');
    assert.deepEqual(eksikBildirimler(parca, cekirdek), cekirdek);
    const son = bildirimEkle(parca, cekirdek);
    assert.equal(son, `${cekirdek.join('\n')}\n${parca}`);
    assert.deepEqual(eksikBildirimler(son, cekirdek), []);
    assert.doesNotThrow(() => new Function(son), 'eklenen metin sözdizimini bozmamalı');
  });

  test('GT-08 yinelenebilir: ikinci çağrı metni değiştirmez; yalnız eksik olan eklenir', () => {
    const son = bildirimEkle(sahteParca('gsap-core', 'CSSPlugin', '@gsap/react'), cekirdek);
    assert.equal(bildirimEkle(son, cekirdek), son);
    const kismi = `${cekirdek[0]}\n${sahteParca('gsap-core', 'CSSPlugin')}`;
    assert.equal(bildirimEkle(kismi, cekirdek.slice(0, 2)), `${cekirdek[1]}\n${kismi}`);
  });

  test('GT-09 kaynak haritası satırı olan parçada başlık o satırın önüne konur: kodun satırı kaymaz', () => {
    const kod = sahteParca('gsap-core').replace('(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(', 'module.exports=(').replace(/;$/, '');
    const parca = `${kod};\n\n//# sourceMappingURL=x._.js.map`;
    const son = bildirimEkle(parca, [cekirdek[0]]);
    assert.equal(son.split('\n')[0], parca.split('\n')[0], 'ilk satır (kod) aynı kalmalı');
    assert.equal(son, `${kod};\n\n${cekirdek[0]}\n//# sourceMappingURL=x._.js.map`);
    assert.ok(son.endsWith('//# sourceMappingURL=x._.js.map'));
    assert.equal(bildirimEkle(son, [cekirdek[0]]), son);
  });
});

describe('GSAP telif bildirimi › derleme çıktısı işleme (geçici klasör)', () => {
  /** Sahte çıktı: iki istemci GSAP parçası, bir uygulama parçası, bir sunucu GSAP parçası */
  const sahteCikti = () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'gsap-telif-'));
    mkdirSync(path.join(dist, 'static', 'chunks'), { recursive: true });
    mkdirSync(path.join(dist, 'server', 'chunks', 'ssr'), { recursive: true });
    const dosyalar = {
      'static/chunks/a.js': sahteParca('gsap-core', 'CSSPlugin', '@gsap/react'),
      'static/chunks/b.js': sahteParca('Observer', 'ScrollTrigger'),
      'static/chunks/c.js': 'e.s(["Reveal",0,({gsap:e,ScrollTrigger:t})=>{}]);',
      'server/chunks/ssr/d.js': `module.exports=["${iz('gsap-core')}"];\n\n//# sourceMappingURL=d.js.map`,
    };
    for (const [ad, metin] of Object.entries(dosyalar)) writeFileSync(path.join(dist, ad), metin);
    return { dist, dosyalar };
  };

  test('GT-10 yaz: false dosyaya dokunmaz ve eksik başlıkları parça parça bildirir (bildirim yoksa denetim kırmızıdır)', () => {
    const { dist, dosyalar } = sahteCikti();
    try {
      const rapor = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: false });
      assert.equal(rapor.taranan, 4);
      assert.deepEqual(
        rapor.parcalar.map((p) => [p.dosya, p.taraf, p.eksik]),
        [
          ['static/chunks/a.js', 'istemci', ['gsap-core', 'CSSPlugin', '@gsap/react']],
          ['static/chunks/b.js', 'istemci', ['Observer', 'ScrollTrigger']],
          ['server/chunks/ssr/d.js', 'sunucu', ['gsap-core']],
        ],
      );
      for (const [ad, metin] of Object.entries(dosyalar)) assert.equal(readFileSync(path.join(dist, ad), 'utf8'), metin, `${ad} değişmemeli`);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  test('GT-11 yaz: true yalnız GSAP parçalarını yazar; sonraki denetimde eksik kalmaz; uygulama parçası aynen durur', () => {
    const { dist, dosyalar } = sahteCikti();
    try {
      const ilk = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: true });
      assert.deepEqual(ilk.parcalar.map((p) => p.eklenen.length), [3, 2, 1]);
      assert.ok(ilk.parcalar.every((p) => p.eksik.length === 0));
      assert.equal(readFileSync(path.join(dist, 'static/chunks/c.js'), 'utf8'), dosyalar['static/chunks/c.js']);
      const a = readFileSync(path.join(dist, 'static/chunks/a.js'), 'utf8');
      assert.ok(a.startsWith('/*!\n * GSAP ') && a.endsWith(dosyalar['static/chunks/a.js']));
      const d = readFileSync(path.join(dist, 'server/chunks/ssr/d.js'), 'utf8');
      assert.ok(d.startsWith('module.exports=') && d.includes(bildirimler.get('gsap-core')) && d.endsWith('//# sourceMappingURL=d.js.map'));
      const ikinci = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: true });
      assert.ok(ikinci.parcalar.every((p) => p.eklenen.length === 0 && p.eksik.length === 0), 'ikinci çağrı bir şey eklememeli');
      assert.equal(readFileSync(path.join(dist, 'static/chunks/a.js'), 'utf8'), a);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  test('GT-12 çıktı klasörü yoksa GSAP parçası bulunmaz (boş rapor); çağıran bunu hata sayar', () => {
    const rapor = gsapBildirimleriniIsle({ projectDir: KOK, distDir: path.join(tmpdir(), 'gsap-telif-yok-boyle-klasor'), yaz: false });
    assert.deepEqual(rapor, { taranan: 0, istemciTaranan: 0, sunucuTaranan: 0, istemciKlasorleri: [], parcalar: [], aciklanamayan: [], iziDegismis: [], istemcideYok: [] });
  });

  test('GT-31 Vercel düzeni: istemci parçaları static/immutable/chunks altında özyinelemeli bulunur; yollar gerçek konumu gösterir; media ve sembolik bağ taranmaz; aynı parça iki kez işlenmez', () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'gsap-telif-vercel-'));
    try {
      for (const d of ['static/immutable/chunks', 'static/immutable/media', 'static/media', 'static/BUILDID', 'server/chunks/ssr']) mkdirSync(path.join(dist, d), { recursive: true });
      const dosyalar = {
        'static/immutable/chunks/a.js': sahteParca('gsap-core', 'CSSPlugin', '@gsap/react'),
        'static/immutable/chunks/b.js': sahteParca('Observer', 'ScrollTrigger'),
        'static/immutable/chunks/c.css': sahteParca('gsap-core'), // .js değil: taranmaz
        'static/immutable/media/m.js': sahteParca('gsap-core'), // media klasörü: taranmaz
        'static/media/n.js': sahteParca('gsap-core'),
        'static/BUILDID/_buildManifest.js': 'self.__BUILD_MANIFEST={};',
        'server/chunks/ssr/d.js': `module.exports=["${iz('gsap-core')};${iz('CSSPlugin')};${iz('@gsap/react')}"];\n\n//# sourceMappingURL=d.js.map`,
      };
      for (const [ad, metin] of Object.entries(dosyalar)) writeFileSync(path.join(dist, ad), metin);
      // static altındaki sembolik bağlar izlenmez (aynı parça bağ yoluyla ikinci kez sayılmaz; döngü olmaz)
      symlinkSync(path.join(dist, 'static/immutable/chunks/a.js'), path.join(dist, 'static/immutable/chunks/a-bag.js'));
      symlinkSync(path.join(dist, 'static/immutable'), path.join(dist, 'static/immutable/chunks/dongu'), 'dir');
      const ilk = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: true });
      assert.deepEqual(
        ilk.parcalar.map((p) => [p.dosya, p.taraf, p.bilesenler, p.eklenen, p.eksik]),
        [
          ['static/immutable/chunks/a.js', 'istemci', ['gsap-core', 'CSSPlugin', '@gsap/react'], ['gsap-core', 'CSSPlugin', '@gsap/react'], []],
          ['static/immutable/chunks/b.js', 'istemci', ['Observer', 'ScrollTrigger'], ['Observer', 'ScrollTrigger'], []],
          ['server/chunks/ssr/d.js', 'sunucu', ['gsap-core', 'CSSPlugin', '@gsap/react'], ['gsap-core', 'CSSPlugin', '@gsap/react'], []],
        ],
      );
      assert.deepEqual([ilk.taranan, ilk.istemciTaranan, ilk.sunucuTaranan], [4, 3, 1]);
      assert.deepEqual(ilk.istemciKlasorleri, ['static/BUILDID', 'static/immutable/chunks']);
      assert.deepEqual(ilk.istemcideYok, []);
      for (const ad of ['static/immutable/chunks/c.css', 'static/immutable/media/m.js', 'static/media/n.js']) assert.equal(readFileSync(path.join(dist, ad), 'utf8'), dosyalar[ad], `${ad} değişmemeli`);
      const a = readFileSync(path.join(dist, 'static/immutable/chunks/a.js'), 'utf8');
      for (const ad of ['gsap-core', 'CSSPlugin', '@gsap/react']) assert.equal(a.split(bildirimler.get(ad)).length - 1, 1, `${ad} başlığı tam bir kez`);
      // Yinelenebilir: ikinci çağrı hiçbir şey eklemez, dosyalar aynı kalır
      const ikinci = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: true });
      assert.ok(ikinci.parcalar.every((p) => p.eklenen.length === 0 && p.eksik.length === 0));
      assert.equal(readFileSync(path.join(dist, 'static/immutable/chunks/a.js'), 'utf8'), a);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});

describe('GSAP telif bildirimi › bağlantılar', () => {
  test('GT-13 next.config.ts derleme sonrası kancası gsapTelifKancasi\'nı çağırır; hata YUTULMAZ (derleme düşer)', () => {
    const config = oku('next.config.ts');
    const kanca = config.slice(config.indexOf('runAfterProductionCompile:'), config.indexOf('experimental:'));
    assert.match(config, /import \{ gsapTelifKancasi \} from '\.\/scripts\/gsap-telif-bildirimi'/);
    assert.match(kanca, /gsapTelifKancasi\(\{ projectDir, distDir \}\)/);
    assert.doesNotMatch(kanca, /\btry\s*\{|\bcatch\b|console\.warn|\.catch\(/, 'kanca hatayı yakalayıp uyarıya çevirmemeli');
    // Yapılandırmanın yüklenmesi (next dev / next start) typescript paketine bağlanmaz: betik onu yalnız tarama anında yükler
    assert.doesNotMatch(oku('scripts/gsap-telif-bildirimi.ts'), /^import (?!type )[^\n]*from 'typescript'/m);
    // Derleme kararı yalnız çıktıya dayanır: kanca kaynak taramasını (ve dolayısıyla typescript'i) hiç çağırmaz
    const betik = oku('scripts/gsap-telif-bildirimi.ts');
    const kancaGovdesi = betik.slice(betik.indexOf('export function gsapTelifKancasi('));
    assert.ok(kancaGovdesi.length > 100);
    assert.doesNotMatch(kancaGovdesi, /gsapIceAktarimDenetimi|uygulamaGsapIceAktarimlari|iceAktarimlariBul|modulBilesenleri|tsYukle/, 'kanca kaynak taramasına bağlanmamalı');
    // Next 16 kancadan gelen hatayı yeniden fırlatır (yutsaydı derleme düşmezdi): kurulu sürümde dayanak
    const next = oku('node_modules/next/dist/build/after-production-compile.js');
    assert.match(next, /await run\(metadata\);[\s\S]*\} catch \(err\) \{[\s\S]*throw err;/, 'Next kanca hatasını yeniden fırlatmıyor: derlemenin düşmesi için başka yol gerekir');
  });

  test('GT-14 derleme çıktısı denetimi CI\'da "Production build" adımının hemen ardından koşar', () => {
    const ci = readFileSync(path.join(KOK, '..', '.github', 'workflows', 'elvankent-ci.yml'), 'utf8');
    assert.match(ci, /- name: Production build\n {8}run: npm run build\n {6}- name: [^\n]*GSAP[^\n]*\n {8}run: npm run test:build\n/);
    assert.equal(JSON.parse(oku('package.json')).scripts['test:build'], 'node --test tests/build/*.test.mjs');
    // Vercel düzeni: Vercel'in modifyConfig'ini taklit eden test bağdaştırıcısıyla ikinci derleme + aynı çıktı denetimi.
    // next.config.ts immutable düzeni kapattığından parçalar static/chunks altında beklenir (GC-08) ve günlükte
    // bağdaştırıcının gerçekten yüklendiği aranır (yüklenmeseydi static/chunks zaten varsayılan olurdu: anlamsız yeşil).
    assert.match(
      ci,
      /- name: [^\n]*Vercel düzeni[^\n]*\n {8}env:\n {10}NEXT_ADAPTER_PATH: \$\{\{ github\.workspace \}\}\/elvankent-gayrimenkul\/tests\/build\/vercel-duzeni-adaptoru\.mjs\n {10}GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU: static\/chunks\n {8}run: \|\n {10}set -o pipefail\n {10}npm run build 2>&1 \| tee "\$RUNNER_TEMP\/vercel-duzeni-derleme\.log"\n {10}grep -F 'Applying modifyConfig from vercel-duzeni-deneme' "\$RUNNER_TEMP\/vercel-duzeni-derleme\.log"\n {10}npm run test:build\n/,
    );
    // Test bağdaştırıcısı Vercel'in kararını aynen taklit eder (koşulsuz true YAZMAZ; kullanıcı vazgeçmesine uyar)
    const adaptor = oku('tests/build/vercel-duzeni-adaptoru.mjs');
    assert.match(adaptor, /if \(ctx\?\.phase === 'phase-production-build'\) \{\n[^\n]*\n {6}config\.experimental\.supportsImmutableAssets = config\.experimental\.supportsImmutableAssets \?\? true;\n/);
    assert.doesNotMatch(adaptor, /\bconfig\.supportsImmutableAssets\s*=/, 'test bağdaştırıcısı üst düzey değeri ezmemeli (Vercel bağdaştırıcısı ezmez)');
  });

  test('GT-15 GSAP sürümü ve bağımlılık listesi bu düzeltmeyle değişmez (yeni paket yok)', () => {
    const pkg = JSON.parse(oku('package.json'));
    assert.equal(pkg.dependencies.gsap, '^3.15.1');
    assert.equal(pkg.dependencies['@gsap/react'], '^2.1.2');
    assert.equal(pkg.scripts.build, 'next build');
    assert.equal(pkg.scripts.postbuild, undefined);
  });
});

describe('GSAP telif bildirimi › bileşen listesinin eksiksizliği (kaynak düzeyi)', () => {
  test('GT-16 içe aktarım taraması: statik/yan etki/yeniden dışa/dinamik/require sayılır; tür içe aktarımı, yorum ve dize sayılmaz', () => {
    const metin = [
      "import { gsap } from 'gsap';", // 1
      "import type { ScrollTrigger } from 'gsap/ScrollTrigger';", // 2 tür
      "import { type Flip } from 'gsap/Flip';", // 3 tür (yalnız type belirleyici)
      "import 'gsap/CustomEase';", // 4 yan etki
      "export { Draggable } from 'gsap/Draggable';", // 5
      "export type { SplitText } from 'gsap/SplitText';", // 6 tür
      "// import { Flip } from 'gsap/Flip';", // 7 yorum
      "/* import('gsap/Flip') */ const a = \"import { Flip } from 'gsap/Flip'\";", // 8 yorum + dize
      'const b = `gsap/Flip`; type T = typeof import(\'gsap/Observer\');', // 9 dize + tür
      "const c = await import('gsap/ScrollToPlugin');", // 10 dinamik
      "const d = require('gsap/TextPlugin');", // 11 require
      "import e = require('gsap/EasePack');", // 12
      "import { useGSAP, type ContextSafeFunc } from '@gsap/react';", // 13 karışık → çalışma zamanı
      "const f = import(`gsap/Draggable${''}`);", // 14 değişkenli şablon: belirlenemez, sayılmaz
    ].join('\n');
    assert.deepEqual(
      iceAktarimlariBul(metin, 'x.tsx').map((i) => `${i.satir} ${i.tur} ${i.modul}`),
      ['1 statik gsap', '4 yan-etki gsap/CustomEase', '5 yeniden-disa gsap/Draggable', '10 dinamik gsap/ScrollToPlugin', '11 require gsap/TextPlugin', '12 require gsap/EasePack', '13 statik @gsap/react'],
    );
  });

  test('GT-17 modül → bileşen eşlemesi node_modules\'tan geçişli izlenir (gsap → çekirdek + CSSPlugin; ScrollTrigger → + Observer)', () => {
    assert.equal(gsapModulunuCoz(NM, 'gsap'), path.join(NM, 'gsap/index.js'));
    assert.equal(gsapModulunuCoz(NM, 'gsap/ScrollTrigger'), path.join(NM, 'gsap/ScrollTrigger.js'));
    assert.equal(gsapModulunuCoz(NM, 'gsap/ScrollTrigger', 'require'), path.join(NM, 'gsap/dist/ScrollTrigger.js'));
    assert.equal(gsapModulunuCoz(NM, '@gsap/react'), path.join(NM, '@gsap/react/src/index.js'));
    const e = (m, t) => modulBilesenleri(NM, m, t);
    assert.deepEqual(e('gsap'), { bilesenler: ['gsap-core', 'CSSPlugin'], listedeOlmayan: [], cozulemeyen: [] });
    assert.deepEqual(e('gsap/ScrollTrigger'), { bilesenler: ['Observer', 'ScrollTrigger'], listedeOlmayan: [], cozulemeyen: [] });
    assert.deepEqual(e('gsap/ScrollTrigger', 'dinamik'), e('gsap/ScrollTrigger'));
    assert.deepEqual(e('@gsap/react'), { bilesenler: ['gsap-core', 'CSSPlugin', '@gsap/react'], listedeOlmayan: [], cozulemeyen: [] });
    assert.deepEqual(e('gsap/Observer').bilesenler, ['Observer']);
    // Listede olmayan eklentiler (ve geçişli yardımcıları) yakalanır
    assert.deepEqual(e('gsap/Flip').listedeOlmayan, ['gsap/Flip.js', 'gsap/utils/matrix.js']);
    assert.deepEqual(e('gsap/SplitText').listedeOlmayan, ['gsap/SplitText.js']);
    assert.ok(e('gsap/Draggable').listedeOlmayan.includes('gsap/Draggable.js'));
    assert.ok(e('gsap/all').listedeOlmayan.length > 20, 'gsap/all bütün eklentileri getirir');
    assert.deepEqual(e('gsap/Flip', 'require').listedeOlmayan, ['gsap/dist/Flip.js'], 'require → UMD dağıtımı');
    assert.deepEqual(e('gsap/dist/gsap').listedeOlmayan, ['gsap/dist/gsap.js']);
    assert.deepEqual(e('gsap/YokBoyle').cozulemeyen, ['gsap/YokBoyle']);
  });

  test('GT-18 uygulamanın bütün çalışma zamanı GSAP içe aktarımları listede karşılık bulur ve liste fazlalık içermez', () => {
    const d = gsapIceAktarimDenetimi(KOK);
    assert.ok(d.iceAktarimlar.length >= 2, `tarama boş döndü (${JSON.stringify(d.iceAktarimlar)})`);
    assert.ok(d.iceAktarimlar.every((i) => i.dosya.startsWith('src/')));
    assert.deepEqual(d.sorunlar, [], `Listede karşılığı olmayan GSAP içe aktarımı:\n  ${d.sorunlar.join('\n  ')}`);
    assert.deepEqual(d.beklenenBilesenler, GSAP_BILESENLERI.map((b) => b.ad), 'GSAP_BILESENLERI uygulamanın getirdiği bileşenlerle birebir aynı olmalı');
    // Taranmayan kaynak kökü yok: Next kökte app/ ya da pages/ olsaydı onları da derlerdi
    for (const kok of ['app', 'pages']) assert.ok(!existsSync(path.join(KOK, kok)), `${kok}/ kökü var: KAYNAK_KOKLERI'ne ekleyin`);
  });

  test('GT-19 negatif: src\'ye listede olmayan bir eklenti içe aktarımı eklenince denetim dosya:satır, modül ve yapılacak işle düşer', () => {
    const proje = sahteProje({ 'src/a.tsx': "'use client';\n// import { Flip } from 'gsap/Flip' (yorum sayılmaz)\nimport { gsap } from 'gsap';\nimport { Flip } from 'gsap/Flip';\n", 'src/b.ts': "export const x = () => import('gsap/SplitText');\nconst y = 'gsap/Draggable';\n" });
    try {
      const d = gsapIceAktarimDenetimi(proje);
      assert.deepEqual(d.iceAktarimlar.map((i) => `${i.dosya}:${i.satir} ${i.modul}`), ['src/a.tsx:3 gsap', 'src/a.tsx:4 gsap/Flip', 'src/b.ts:1 gsap/SplitText']);
      assert.equal(d.sorunlar.length, 2);
      assert.match(d.sorunlar[0], /^src\/a\.tsx:4 \(statik\) 'gsap\/Flip': GSAP_BILESENLERI'nde karşılığı olmayan GSAP kodu getiriyor → node_modules\/gsap\/Flip\.js, node_modules\/gsap\/utils\/matrix\.js\. Ne yapılmalı: /);
      assert.match(d.sorunlar[1], /^src\/b\.ts:1 \(dinamik\) 'gsap\/SplitText': .*node_modules\/gsap\/SplitText\.js/);
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });
});

describe('GSAP telif bildirimi › çıktı düzeyi (sürüm beyanı)', () => {
  const surum = JSON.parse(oku('node_modules/gsap/package.json')).version;

  test('GT-20 dayanak: GreenSock başlıklı her GSAP eklenti kaynağı sürümünü tam bir kez beyan eder ve GSAP bağlamı taşır (CSSPlugin ve @gsap/react: beyan yok); uygulama kodunda beyan yok', () => {
    const dosyalar = readdirSync(path.join(NM, 'gsap')).filter((f) => f.endsWith('.js'));
    let sayilan = 0;
    for (const f of dosyalar) {
      const metin = readFileSync(path.join(NM, 'gsap', f), 'utf8');
      if (!kaynakBildirimi(metin) || f === 'CSSPlugin.js') continue;
      sayilan++;
      assert.equal(surumBeyaniSayisi(metin, surum), 1, `gsap/${f}: sürüm beyanı sayısı`);
      assert.ok(gsapBaglamiVar(metin), `gsap/${f}: GSAP bağlamı (registerPlugin / window.gsap) yok — beyanı derleme çıktısında sayılmaz`);
    }
    assert.ok(sayilan >= 20, `taranan GSAP eklenti kaynağı az (${sayilan})`);
    for (const k of ['gsap/Flip.js', 'gsap/Draggable.js', 'gsap/SplitText.js']) assert.ok(gsapBaglamiVar(oku(`node_modules/${k}`)), k);
    assert.equal(surumBeyaniSayisi(oku('node_modules/gsap/CSSPlugin.js'), surum), 0);
    assert.equal(surumBeyaniSayisi(oku('node_modules/@gsap/react/src/index.js'), surum), 0);
    assert.deepEqual(modulBilesenleri(NM, 'gsap/CSSPlugin').bilesenler, ['gsap-core', 'CSSPlugin'], 'CSSPlugin çekirdeği getirir');
    const tara = (dizin) => readdirSync(dizin, { withFileTypes: true }).flatMap((g) => (g.isDirectory() ? tara(path.join(dizin, g.name)) : [path.join(dizin, g.name)]));
    for (const dosya of tara(path.join(KOK, 'src'))) assert.equal(surumBeyaniSayisi(readFileSync(dosya, 'utf8'), surum), 0, `${path.relative(KOK, dosya)} GSAP sürüm beyanı (version: "${surum}") içeriyor`);
  });

  test('GT-20b sürüm beyanı küçültülmüş biçimleri sayar; serbest dize, JSON anahtarı, başka ad ve karşılaştırma sayılmaz', () => {
    const v = surum;
    assert.equal(surumBeyaniSayisi(`a.version=b.version=c.version="${v}",F.version="${v}";let o={name:"x",version:'${v}'};`, v), 3);
    assert.equal(surumBeyaniSayisi(`X.version = "${v}";`, v), 1);
    for (const yok of [`"data-surum":"${v}"`, `data-surum="${v}"`, `{"version":"${v}"}`, `appVersion:"${v}"`, `e.version==="${v}"`, `version:"${v}.1"`, `version:"1${v}"`, `version:\`${v}\``, `let s="${v}"`]) {
      assert.equal(surumBeyaniSayisi(yok, v), 0, yok);
    }
  });

  test('GT-21 listedeki bileşenlerle açıklanamayan sürüm beyanı taşıyan parça raporlanır (yeni eklenti ayrı ya da aynı parçada); GSAP bağlamı olmayan ya da beyan olmayan parça raporlanmaz', () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'gsap-telif-'));
    mkdirSync(path.join(dist, 'static', 'chunks'), { recursive: true });
    const v = `version:"${surum}"`;
    writeFileSync(path.join(dist, 'static/chunks/a.js'), `${sahteParca('gsap-core', 'CSSPlugin', '@gsap/react')}let a={${v}};`); // çekirdek: 1 beklenir
    writeFileSync(path.join(dist, 'static/chunks/b.js'), `${sahteParca('Observer', 'ScrollTrigger')}let a={${v}},b={${v}};`); // 2 beklenir
    writeFileSync(path.join(dist, 'static/chunks/c.js'), `let f={${v},getState(){}};f.core=window.gsap;`); // yeni eklenti, ayrı parça
    writeFileSync(path.join(dist, 'static/chunks/d.js'), `${sahteParca('gsap-core', 'CSSPlugin')}let a={${v}},f={${v}};`); // aynı parçada fazladan
    writeFileSync(path.join(dist, 'static/chunks/e.js'), `(0,t.gsap).registerPlugin(s);let j=(0,r.jsx)("span",{"data-surum":"${surum}",children:"${surum}"});`); // uygulama: serbest dize
    writeFileSync(path.join(dist, 'static/chunks/f.js'), `n.version="${surum}";let p={name:"baska-paket",${v}};`); // GSAP dışı paket, aynı sürüm numarası, GSAP bağlamı yok
    writeFileSync(path.join(dist, 'static/chunks/g.js'), `g.registerPlugin(x);let pkg={"name":"x","version":"${surum}"};`); // JSON anahtarı
    try {
      const r = gsapBildirimleriniIsle({ projectDir: KOK, distDir: dist, yaz: false });
      assert.deepEqual(r.aciklanamayan.map((a) => [a.dosya, a.surumBeyani, a.beklenen]), [['static/chunks/c.js', 1, 0], ['static/chunks/d.js', 2, 1]]);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});

/** Geçici proje: verilen kaynak dosyaları + node_modules (varsayılan: gerçek node_modules'a bağlantı) */
function sahteProje(kaynaklar, { nodeModules = 'bag' } = {}) {
  const proje = mkdtempSync(path.join(tmpdir(), 'gsap-proje-'));
  for (const [ad, metin] of Object.entries(kaynaklar)) {
    mkdirSync(path.dirname(path.join(proje, ad)), { recursive: true });
    writeFileSync(path.join(proje, ad), metin);
  }
  if (nodeModules === 'bag') symlinkSync(NM, path.join(proje, 'node_modules'), 'dir');
  if (nodeModules === 'kopya') {
    for (const d of ['gsap/package.json', 'gsap/index.js', '@gsap/react/package.json', ...GSAP_BILESENLERI.map((b) => b.kaynak)]) {
      mkdirSync(path.dirname(path.join(proje, 'node_modules', d)), { recursive: true });
      cpSync(path.join(NM, d), path.join(proje, 'node_modules', d));
    }
  }
  return proje;
}

describe('GSAP telif bildirimi › derleme kancası hata verir (derleme düşer)', () => {
  const surum = JSON.parse(oku('node_modules/gsap/package.json')).version;
  const KULLANAN = { 'src/m.ts': "import { gsap } from 'gsap';\nimport { useGSAP } from '@gsap/react';\nexport const s = () => import('gsap/ScrollTrigger');\n" };
  /** Bütün bileşenleri doğru dağılımla taşıyan sahte çıktı */
  const ciktiYaz = (proje, dosyalar) => {
    mkdirSync(path.join(proje, '.next', 'static', 'chunks'), { recursive: true });
    mkdirSync(path.join(proje, '.next', 'server'), { recursive: true });
    for (const [ad, metin] of Object.entries(dosyalar)) writeFileSync(path.join(proje, '.next', ad), metin);
  };
  const v = `version:"${surum}"`;
  const tamCikti = { 'static/chunks/a.js': `${sahteParca('gsap-core', 'CSSPlugin', '@gsap/react')}let a={${v}};`, 'static/chunks/b.js': `${sahteParca('Observer', 'ScrollTrigger')}let a={${v}},b={${v}};` };
  const calistir = (proje) => gsapTelifKancasi({ projectDir: proje, distDir: '.next' });

  test('GT-22 olağan durum: başlıklar eklenir, özet döner (hata yok)', () => {
    const proje = sahteProje(KULLANAN);
    try {
      ciktiYaz(proje, tamCikti);
      assert.match(calistir(proje), /^GSAP telif bildirimi: 2 GSAP parçası \(2 istemci \+ 0 sunucu: static\/chunks\/a\.js: gsap-core\+CSSPlugin\+@gsap\/react; static\/chunks\/b\.js: Observer\+ScrollTrigger\), 5 başlık eklendi; taranan \.js: 2 istemci \(static\/chunks\) \+ 0 sunucu\.$/);
      assert.match(calistir(proje), /, 0 başlık eklendi; /, 'ikinci çalıştırma yinelenebilir');
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-23 meşru durum: çıktıda GSAP yok → hata yok (paket kurulu olsa da olmasa da)', () => {
    for (const [nodeModules, beklenen] of [['bag', /^GSAP telif bildirimi: 1 parçada GSAP kodu yok; yapılacak iş yok\.$/], ['yok', /^GSAP telif bildirimi: GSAP paketi kurulu değil .*yapılacak iş yok\.$/]]) {
      const proje = sahteProje({ 'src/a.ts': "export const gsapEase = 'x'; // gsap yok\n" }, { nodeModules });
      try {
        ciktiYaz(proje, { 'static/chunks/a.js': 'e.s(["x",0,()=>1]);' });
        assert.match(calistir(proje), beklenen, nodeModules);
      } finally {
        rmSync(proje, { recursive: true, force: true });
      }
    }
  });

  test('GT-24 (iii) bir bileşenin başlık kaynağı yok ya da biçimi değişmiş → hata bileşeni ve dosyayı adlandırır', () => {
    const proje = sahteProje(KULLANAN, { nodeModules: 'kopya' });
    try {
      ciktiYaz(proje, tamCikti);
      rmSync(path.join(proje, 'node_modules/gsap/Observer.js'));
      assert.throws(() => calistir(proje), /GSAP telif bildirimi: \d+ sorun — derleme durduruldu[\s\S]*\[işlenemedi\] GSAP başlığı okunamadı: Observer → node_modules\/gsap\/Observer\.js dosyası yok/);
      cpSync(path.join(NM, 'gsap/Observer.js'), path.join(proje, 'node_modules/gsap/Observer.js'));
      const st = path.join(proje, 'node_modules/gsap/ScrollTrigger.js');
      writeFileSync(st, readFileSync(st, 'utf8').replace('/*!', '/*'));
      assert.throws(() => calistir(proje), /\[işlenemedi\] GSAP başlığı okunamadı: ScrollTrigger → node_modules\/gsap\/ScrollTrigger\.js içinde "GreenSock" geçen \/\*! … \*\/ başlığı yok/);
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-25 (iv) çıktıda GSAP kodu var ama bileşen izleri eşleşmiyor (izler bozulmuş) → hata parçayı, sayıları ve olası nedeni adlandırır', () => {
    const proje = sahteProje(KULLANAN);
    try {
      // Çekirdek kodu (sürüm beyanı + registerPlugin) var ama iz metni değişmiş: hiçbir bileşen tanınmaz
      ciktiYaz(proje, { 'static/chunks/a.js': `let g={registerPlugin(){}};g.v=g.version="${surum}";` });
      assert.throws(() => calistir(proje), (e) => /\[tanınmayan GSAP kodu\] static\/chunks\/a\.js \(istemci\): 1 GSAP sürüm beyanı .*saptanan bileşenler \(yok\) yalnız 0 tanesini açıklıyor → bu parçadaki GSAP kodunun başlığı eklenemez\. Olası neden: \(1\) listede olmayan .*\(2\) GSAP güncellemesiyle bir bileşenin iz metni değişmiş/.test(e.message));
      // ScrollTrigger'ın izi değişmiş: parçada yalnız Observer tanınır, ikinci beyan açıklanamaz
      rmSync(path.join(proje, '.next/static/chunks/a.js'));
      ciktiYaz(proje, { 'static/chunks/a.js': tamCikti['static/chunks/a.js'], 'static/chunks/b.js': `${sahteParca('Observer')}let a={${v}},b={${v}};` });
      assert.throws(() => calistir(proje), (e) => /\[tanınmayan GSAP kodu\] static\/chunks\/b\.js \(istemci\): 2 GSAP sürüm beyanı .*saptanan bileşenler \(Observer\) yalnız 1 tanesini/.test(e.message) && !/static\/chunks\/a\.js/.test(e.message));
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-26 (iv) listede olmayan GSAP eklentisi pakete girmiş (ayrı parça, beyan + window.gsap) → hata parçayı adlandırır; kaynak taraması kancada yok', () => {
    const proje = sahteProje({ ...KULLANAN, 'src/f.tsx': "import { Flip } from 'gsap/Flip';\n" });
    try {
      ciktiYaz(proje, { ...tamCikti, 'static/chunks/f.js': `let f={${v}};f.core=window.gsap;` });
      assert.throws(() => calistir(proje), (e) => /^GSAP telif bildirimi: 1 sorun — derleme durduruldu/.test(e.message) && /\[tanınmayan GSAP kodu\] static\/chunks\/f\.js \(istemci\): 1 GSAP sürüm beyanı/.test(e.message) && !/\[listede yok\]|\[iz bulunamadı\]/.test(e.message));
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-28 yanlış alarm yok: derlemeye girmeyen src dosyası (listede olmayan ya da listedeki eklenti), uygulamadaki serbest sürüm dizesi, yorum/dizedeki modül adı, src içe aktarıp çıktıda GSAP olmaması', () => {
    const proje = sahteProje({
      ...KULLANAN,
      'src/olu-draggable.ts': "export const d = () => import('gsap/Draggable');\n",
      'src/olu-scrolltrigger.ts': "import { ScrollTrigger } from 'gsap/ScrollTrigger';\nexport { ScrollTrigger };\n",
      'src/yorum.tsx': `// 'gsap/Flip'\nexport const a = <i data-surum="${surum}">{'gsap/Flip'}</i>;\n`,
    });
    try {
      ciktiYaz(proje, { ...tamCikti, 'static/chunks/c.js': `(0,t.gsap).registerPlugin(s);let j=(0,r.jsx)("i",{"data-surum":"${surum}",children:"gsap/Flip"});` });
      assert.match(calistir(proje), /^GSAP telif bildirimi: 2 GSAP parçası \(2 istemci \+ 0 sunucu: static\/chunks\/a\.js: gsap-core\+CSSPlugin\+@gsap\/react; static\/chunks\/b\.js: Observer\+ScrollTrigger\), 5 başlık eklendi; taranan \.js: 3 istemci \(static\/chunks\) \+ 0 sunucu\.$/);
      // src GSAP içe aktarıyor ama çıktıda hiç GSAP yok (içe aktaranlar derlemeye girmiyor) → hata yok
      for (const f of ['a.js', 'b.js']) rmSync(path.join(proje, '.next/static/chunks', f));
      assert.match(calistir(proje), /^GSAP telif bildirimi: 1 parçada GSAP kodu yok; yapılacak iş yok\.$/);
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-29 (v) sürüm beyanı taşımayan bileşenin (CSSPlugin, @gsap/react) birincil izi değişmiş ama ikincil izi parçada → hata bileşeni ve parçayı adlandırır; parça bölünmesi yanlış alarm üretmez', () => {
    const yedek = (ad) => GSAP_BILESENLERI.find((b) => b.ad === ad).yedekIzler.join(';');
    const proje = sahteProje(KULLANAN);
    try {
      // CSSPlugin ve @gsap/react kodu çekirdekle aynı parçada, birincil izleri değişmiş
      ciktiYaz(proje, { ...tamCikti, 'static/chunks/a.js': `${sahteParca('gsap-core')}let a={${v}},y="${yedek('CSSPlugin')};${yedek('@gsap/react')}";` });
      assert.throws(
        () => calistir(proje),
        (e) =>
          /^GSAP telif bildirimi: 2 sorun — derleme durduruldu/.test(e.message) &&
          /\[iz değişmiş\] CSSPlugin: static\/chunks\/a\.js \(istemci\) parçasında CSSPlugin kodu var \(ikincil iz: "data-svg-origin" \+ .*\) ama birincil iz \("smoothOrigin" \+ "svgOrigin"\) yok → başlığı eklenemedi\. .*node_modules\/gsap\/CSSPlugin\.js/.test(e.message) &&
          /\[iz değişmiş\] @gsap\/react: static\/chunks\/a\.js \(istemci\) .*node_modules\/@gsap\/react\/src\/index\.js/.test(e.message),
      );
      // Ayrı parçaya düşen (sunucu) @gsap/react: yalnız o parça adlandırılır
      rmSync(path.join(proje, '.next/static/chunks/a.js'));
      ciktiYaz(proje, { ...tamCikti, 'server/r.js': `let r="${yedek('@gsap/react')}";` });
      assert.throws(() => calistir(proje), (e) => /^GSAP telif bildirimi: 1 sorun/.test(e.message) && /\[iz değişmiş\] @gsap\/react: server\/r\.js \(sunucu\)/.test(e.message));
      // Bileşenler ayrı parçalara bölünmüş ama tanınıyor; yalnız çekirdek (CSSPlugin'siz) parça → hata yok
      rmSync(path.join(proje, '.next/server/r.js'));
      ciktiYaz(proje, { 'static/chunks/a.js': `${sahteParca('gsap-core')}let a={${v}};`, 'static/chunks/c.js': `${sahteParca('CSSPlugin')}let y="${yedek('CSSPlugin')}";`, 'static/chunks/r.js': `${sahteParca('@gsap/react')}let y="${yedek('@gsap/react')}";` });
      assert.match(calistir(proje), /^GSAP telif bildirimi: 4 GSAP parçası/);
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-30 [tanınmayan GSAP kodu] iletisi beyanların alıntısını ve üçüncü olası nedeni (uygulama/başka paket beyanı) verir', () => {
    const proje = sahteProje(KULLANAN);
    try {
      ciktiYaz(proje, { ...tamCikti, 'static/chunks/u.js': `t.registerPlugin(s);window.__k={name:"gsap",version:"${surum}"};` });
      assert.throws(() => calistir(proje), (e) => /\[tanınmayan GSAP kodu\] static\/chunks\/u\.js .*\(3\) uygulama kodu ya da başka bir paket aynı parçada aynı biçimde sürüm beyan ediyor .*Parçadaki beyanlar: "….*window\.__k=\{name:\\"gsap\\",version:\\"3\.15\.1\\"\}.*…"$/m.test(e.message));
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-32 (vi) sunucu parçasında tanınan bileşen hiçbir istemci parçasında yoksa (istemci parçaları taranmayan bir yerde) hata: bileşen, sunucu parçası, taranan istemci .js sayısı ve klasörleri', () => {
    const sunucu = `module.exports=["${iz('gsap-core')};${iz('CSSPlugin')};${iz('@gsap/react')}"];`;
    const proje = sahteProje(KULLANAN);
    try {
      // İstemci GSAP parçaları static dışında (taranmaz); static altında yalnız GSAP'siz bir parça var
      mkdirSync(path.join(proje, '.next/baska-klasor'), { recursive: true });
      writeFileSync(path.join(proje, '.next/baska-klasor/a.js'), tamCikti['static/chunks/a.js']);
      mkdirSync(path.join(proje, '.next/static/x'), { recursive: true });
      ciktiYaz(proje, { 'static/x/y.js': 'e.s(["x",0,()=>1]);', 'server/s.js': sunucu });
      assert.throws(
        () => calistir(proje),
        (e) =>
          /^GSAP telif bildirimi: 3 sorun — derleme durduruldu/.test(e.message) &&
          ['gsap-core', 'CSSPlugin', '@gsap/react'].every((ad) =>
            e.message.includes(`[istemcide yok] ${ad}: sunucu parçasında (server/s.js) GSAP kodu var ama taranan 1 istemci .js dosyasının (.next/static altı; klasörler: static/x) hiçbirinde bulunamadı → tarayıcıya giden parçanın başlığı eklenmemiş olabilir.`),
          ) &&
          !/\[istemcide yok\] (Observer|ScrollTrigger)/.test(e.message),
      );
      // static altında hiç .js yoksa da düşer ("klasörler: yok")
      rmSync(path.join(proje, '.next/static/x'), { recursive: true });
      assert.throws(() => calistir(proje), (e) => e.message.includes('[istemcide yok] gsap-core: sunucu parçasında (server/s.js) GSAP kodu var ama taranan 0 istemci .js dosyasının (.next/static altı; klasörler: yok)'));
      // Bileşen istemcide de varsa hata yok; dinamik eklentilerin (Observer, ScrollTrigger) sunucuda olmaması olağandır
      // (sunucu parçasının 3 başlığı önceki, hata veren çağrılarda zaten eklendi: yalnız istemcinin 5 başlığı eklenir)
      ciktiYaz(proje, tamCikti);
      assert.match(calistir(proje), /^GSAP telif bildirimi: 3 GSAP parçası \(2 istemci \+ 1 sunucu: static\/chunks\/a\.js: gsap-core\+CSSPlugin\+@gsap\/react; static\/chunks\/b\.js: Observer\+ScrollTrigger; server\/s\.js: gsap-core\+CSSPlugin\+@gsap\/react\), 5 başlık eklendi; taranan \.js: 2 istemci \(static\/chunks\) \+ 1 sunucu\.$/);
      // Yalnız sunucuda olan dinamik eklenti (ScrollTrigger) istemcide yoksa yine düşer: yön sunucu → istemci
      rmSync(path.join(proje, '.next/static/chunks/b.js'));
      writeFileSync(path.join(proje, '.next/server/t.js'), `module.exports=["${iz('ScrollTrigger')}"];`);
      assert.throws(() => calistir(proje), (e) => /^GSAP telif bildirimi: 1 sorun/.test(e.message) && e.message.includes('[istemcide yok] ScrollTrigger: sunucu parçasında (server/t.js)'));
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });

  test('GT-27 (i) işleme sırasında istisna (ör. bozuk node_modules/gsap/package.json) hata olur ve dosyayı adlandırır', () => {
    const proje = sahteProje(KULLANAN, { nodeModules: 'kopya' });
    try {
      ciktiYaz(proje, tamCikti);
      writeFileSync(path.join(proje, 'node_modules/gsap/package.json'), '{ bozuk');
      assert.throws(() => calistir(proje), /\[işlenemedi\] .*node_modules\/gsap\/package\.json: geçersiz JSON/);
    } finally {
      rmSync(proje, { recursive: true, force: true });
    }
  });
});

describe('GSAP telif bildirimi › immutable varlık düzeni kapalı (Vercel başlıkları sunsun)', () => {
  /**
   * Kanca parçaları Turbopack içerik özetini hesapladıktan SONRA değiştirir. Immutable düzende Vercel parçayı bu (başlıksız
   * içeriğin) özetinden türeyen, dağıtımlar arası paylaşılan adla sunar → başlıklar yayına ulaşmaz. Bu yüzden düzen kapalı
   * olmalı ve Vercel benzeri bir bağdaştırıcı varken de kapalı KALMALI. Karar, kurulu Next'in kendi yapılandırma
   * yükleyicisiyle (loadConfig: kullanıcı yapılandırması → bağdaştırıcı modifyConfig → finalizeConfig) sınanır.
   */
  const ADAPTOR = path.join(KOK, 'tests/build/vercel-duzeni-adaptoru.mjs');
  // Next, NEXT_ADAPTER_PATH'i yapılandırma modülü yüklenirken bir kez okur (varsayılan adapterPath): bu yüzden her
  // yükleme, değişken baştan verilmiş AYRI bir süreçte yapılır (Vercel derlemesindeki gibi).
  const YUKLE = [
    "import { createRequire } from 'node:module';",
    "const istek = createRequire(process.argv[2] + '/package.json');", // Next her zaman uygulamanın node_modules'undan
    "const loadConfig = istek('next/dist/server/config.js').default;",
    "const { PHASE_PRODUCTION_BUILD } = istek('next/dist/shared/lib/constants.js');",
    "const c = await loadConfig(PHASE_PRODUCTION_BUILD, process.argv[1], { silent: true });",
    "process.stdout.write('\\nSONUC ' + JSON.stringify({ ust: c.supportsImmutableAssets ?? null, deneysel: c.experimental?.supportsImmutableAssets ?? null, adaptor: c.adapterPath ?? null }) + '\\n');",
  ].join('\n');
  const bagdastiriciyla = (dizin) => {
    const cikti = execFileSync(process.execPath, ['--input-type=module', '-e', YUKLE, dizin, KOK], {
      cwd: KOK,
      env: { ...process.env, NEXT_ADAPTER_PATH: ADAPTOR },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const satir = cikti.split('\n').find((s) => s.startsWith('SONUC '));
    assert.ok(satir, `yapılandırma yüklenemedi: ${cikti.slice(-500)}`);
    return JSON.parse(satir.slice('SONUC '.length));
  };

  test('GT-33 next.config.ts üst düzeyde supportsImmutableAssets: false verir (experimental altında değil, true hiç yok)', () => {
    const yapilandirma = oku('next.config.ts');
    assert.match(yapilandirma, /^ {2}supportsImmutableAssets: false,$/m);
    assert.equal((yapilandirma.match(/supportsImmutableAssets\s*:/g) ?? []).length, 1, 'supportsImmutableAssets yalnız bir kez (üst düzeyde) verilmeli');
  });

  test('GT-34 Vercel benzeri bağdaştırıcı varken Next son yapılandırmada immutable düzeni KAPALI tutar; ayarsız projede aynı bağdaştırıcı düzeni AÇAR (negatif kontrol)', () => {
    const proje = bagdastiriciyla(KOK);
    assert.equal(proje.adaptor, ADAPTOR, 'test bağdaştırıcısı yüklenmedi');
    // Bağdaştırıcı gerçekten çalıştı (Vercel'deki gibi experimental değeri true yaptı) ama son karar kullanıcınınki:
    assert.equal(proje.deneysel, true, 'bağdaştırıcının modifyConfig\'i uygulanmadı: denetim anlamsız yeşil olurdu');
    assert.equal(proje.ust, false, 'bağdaştırıcı kullanıcı vazgeçmesini ezdi: parçalar static/immutable altına gider, başlıklar Vercel\'de sunulmaz');
    const bos = mkdtempSync(path.join(tmpdir(), 'immutable-kontrol-'));
    try {
      writeFileSync(path.join(bos, 'next.config.js'), 'module.exports = {};\n');
      const kontrol = bagdastiriciyla(bos);
      assert.equal(kontrol.ust, true, 'test bağdaştırıcısı etkisiz: GT-34\'ün ilk denetimi anlamsız yeşil olurdu');
    } finally {
      rmSync(bos, { recursive: true, force: true });
    }
  });
});
