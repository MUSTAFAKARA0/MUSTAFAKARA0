/**
 * GSAP telif / lisans bildirimi (scripts/gsap-telif-bildirimi.ts): saf işlevler ve derleme kancası.
 * Gerçek derleme çıktısını tests/build/gsap-telif-ciktisi.test.mjs denetler (derlemeden SONRA koşar).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GSAP_BILESENLERI,
  bildirimEkle,
  bildirimleriOku,
  eksikBildirimler,
  gsapBildirimleriniIsle,
  kaynakBildirimi,
  parcadakiBilesenler,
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
    assert.deepEqual(rapor, { taranan: 0, parcalar: [] });
  });
});

describe('GSAP telif bildirimi › bağlantılar', () => {
  test('GT-13 next.config.ts derleme sonrası kancasında bildirimleri ekler ve hata derlemeyi düşürmez', () => {
    const config = oku('next.config.ts');
    const kanca = config.slice(config.indexOf('runAfterProductionCompile'));
    assert.match(config, /import \{ gsapBildirimleriniIsle \} from '\.\/scripts\/gsap-telif-bildirimi'/);
    assert.match(kanca, /gsapBildirimleriniIsle\(\{ projectDir, distDir, yaz: true \}\)/);
    assert.match(kanca.slice(0, kanca.indexOf('gsapBildirimleriniIsle(')), /try \{/, 'kanca try/catch içinde çalışmalı');
    assert.match(kanca, /\} catch \(/);
  });

  test('GT-14 derleme çıktısı denetimi CI\'da "Production build" adımının hemen ardından koşar', () => {
    const ci = readFileSync(path.join(KOK, '..', '.github', 'workflows', 'elvankent-ci.yml'), 'utf8');
    assert.match(ci, /- name: Production build\n {8}run: npm run build\n {6}- name: [^\n]*GSAP[^\n]*\n {8}run: npm run test:build\n/);
    assert.equal(JSON.parse(oku('package.json')).scripts['test:build'], 'node --test tests/build/*.test.mjs');
  });

  test('GT-15 GSAP sürümü ve bağımlılık listesi bu düzeltmeyle değişmez (yeni paket yok)', () => {
    const pkg = JSON.parse(oku('package.json'));
    assert.equal(pkg.dependencies.gsap, '^3.15.1');
    assert.equal(pkg.dependencies['@gsap/react'], '^2.1.2');
    assert.equal(pkg.scripts.build, 'next build');
    assert.equal(pkg.scripts.postbuild, undefined);
  });
});
