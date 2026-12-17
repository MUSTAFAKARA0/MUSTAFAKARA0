#!/usr/bin/env node
/**
 * D "Gün Işığı" yazı tipleri (Plus Jakarta Sans, DM Sans, Geist Mono) — tekrar üretilebilir paketleme.
 *
 * Yalnızca geliştirici çalıştırır, build çalıştırmaz (build Google Fonts'a ya da ağa bağlanmaz, K-13).
 * Kaynak: design-lab/karays-2/shared/fonts (fontsource değişken woff2, OFL; zaten yalnızca latin + latin-ext: Türkçe ğ ş ı İ ç ö ü).
 * Çıktı:
 *   src/platform/branding/fonts/ui2/<özet>.woff2     içerik özetli dosyalar
 *   src/platform/branding/fonts/ui2/OFL-<Aile>.txt   lisans (dosyaların yanında); assets/fonts/OFL-<Aile>.txt kopyası
 *   src/platform/branding/fonts/<id>-<alt-küme>.ts   next/font/local modülleri (latin-ext önce, latin en sonda: birincil)
 *   src/platform/branding/fonts/<id>-fallback.css    yedek yazı tipi metrikleri (next/font/google tablosundaki değerler)
 *   src/platform/branding/fonts/<id>.ts              dizin modülü
 * Yazı tipi yükleme: display 'optional' + metrik uyumlu yedek (CLS), yalnızca birincil (latin) alt küme ön yüklenir; latin-ext
 * (ğ ş İ ...) karakter sayfada geçerse iner. Geist Mono yalnızca etiketlerde kullanılır: ön yüklenmez.
 * Kullanım: node scripts/fonts/build-ui2-fonts.mjs [kaynak-klasör]
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SRC = path.resolve(process.argv[2] ?? path.join(ROOT, '../design-lab/karays-2/shared/fonts'));
const OUT = path.join(ROOT, 'src/platform/branding/fonts');
const FILES = path.join(OUT, 'ui2');
const { getFallbackFontOverrideMetrics } = require(path.join(ROOT, 'node_modules/next/dist/compiled/@next/font/dist/google/get-fallback-font-override-metrics.js'));

/*
 * "latin-ext" dosyası YALNIZCA Türkçe'nin latin-dışı harflerini (Ğ ğ İ Ş ş) ve ₺ simgesini taşır (pyftsubset ile kaynak latin-ext dosyasından
 * üretilir; aile başına ~3 KB, tam dosya 15-22 KB idi). Sayfa metni bu harfleri içerdiğinden tarayıcı bu dosyayı indirir:
 * üç aile için ~46 KB daha az bayt (mobil LCP). Başka latin-ext karakterleri (ł, ő ...) sistem yedeğine düşer: içerik Türkçe.
 */
const TR_UNICODES = 'U+011E,U+011F,U+0130,U+015E,U+015F,U+20BA';
const RANGES = {
  'latin-ext': 'U+011E-011F, U+0130, U+015E-015F, U+20BA',
  latin:
    'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};
const FAMILIES = [
  { id: 'jakarta', family: 'PlusJakartaSans', label: 'Plus Jakarta Sans', dir: 'plus-jakarta-sans', weight: '200 800', variable: '--font-jakarta', license: 'Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans)' },
  { id: 'dmsans', family: 'DMSans', label: 'DM Sans', dir: 'dm-sans', weight: '100 1000', variable: '--font-dmsans', license: 'Copyright 2014 The DM Sans Project Authors (https://github.com/googlefonts/dm-fonts)' },
  { id: 'geistmono', family: 'GeistMono', label: 'Geist Mono', dir: 'geist-mono', weight: '100 900', variable: '--font-geistmono', license: 'Copyright 2023 The Geist Project Authors (https://github.com/vercel/geist-font)' },
  // APEX + SIGNATURE (2027): başlık Manrope, gövde Inter
  { id: 'manrope', family: 'ApexManrope', label: 'Manrope', dir: 'manrope', weight: '200 800', variable: '--font-apex-manrope', license: 'Copyright 2018 The Manrope Project Authors (https://github.com/googlefonts/manrope)' },
  { id: 'inter', family: 'ApexInter', label: 'Inter', dir: 'inter', weight: '100 900', variable: '--font-apex-inter', license: 'Copyright 2020 The Inter Project Authors (https://github.com/rsms/inter)' },
];
const SUBSETS = ['latin-ext', 'latin'];
const HEADER = '// OTOMATİK ÜRETİLİR — elle düzenlemeyin: node scripts/fonts/build-ui2-fonts.mjs';
const q = (s) => `'${s}'`;

rmSync(FILES, { recursive: true, force: true });
mkdirSync(FILES, { recursive: true });
const oflTemplate = readFileSync(path.join(ROOT, 'assets/fonts/OFL-Poppins.txt'), 'utf8').split('\n').slice(1).join('\n');

for (const f of FAMILIES) {
  const local = new Map();
  for (const sub of SUBSETS) {
    const file = path.join(SRC, f.dir, `${f.dir}-${sub}-wght-normal.woff2`);
    if (!existsSync(file)) throw new Error(`kaynak yok: ${file}`);
    let buf = readFileSync(file);
    if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error(`woff2 değil: ${file}`);
    if (sub === 'latin-ext') {
      // Gerekli: fonttools + brotli (pip install fonttools brotli); pyftsubset PATH'te olmalı
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'ui2-font-'));
      const out = path.join(tmp, 'tr.woff2');
      const r = spawnSync('pyftsubset', [file, `--unicodes=${TR_UNICODES}`, "--layout-features=*", '--flavor=woff2', `--output-file=${out}`], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`pyftsubset çalışmadı (pip install fonttools brotli): ${r.stderr || r.error}`);
      buf = readFileSync(out);
      rmSync(tmp, { recursive: true, force: true });
    }
    const name = `${createHash('sha256').update(buf).digest('hex').slice(0, 16)}.woff2`;
    writeFileSync(path.join(FILES, name), buf);
    local.set(sub, `./ui2/${name}`);
  }
  for (const old of readdirSync(OUT).filter((n) => n.startsWith(`${f.id}-`) && n.endsWith('.ts'))) rmSync(path.join(OUT, old));
  for (const sub of SUBSETS) {
    const primary = sub === 'latin';
    const opts = [
      `  src: [{ path: ${q(local.get(sub))}, weight: ${q(f.weight)}, style: 'normal' }],`,
      `  display: 'optional',`,
      `  preload: ${primary && f.id !== 'geistmono'},`,
      `  adjustFontFallback: false,`,
      `  declarations: [{ prop: 'unicode-range', value: ${q(RANGES[sub])} }],`,
      ...(primary ? [`  variable: ${q(f.variable)},`, `  fallback: [${q(`${f.label} Fallback`)}],`] : []),
    ];
    const role = primary ? 'birincil alt küme: CSS değişkeni, sınıf ve yedek yazı tipi bu modülden' : 'yalnızca @font-face (aile adı birincil modülle aynı)';
    writeFileSync(path.join(OUT, `${f.id}-${sub}.ts`), `${HEADER}\nimport localFont from 'next/font/local';\n\n/** ${f.label} · ${sub} — ${role} */\nexport const ${f.family} = localFont({\n${opts.join('\n')}\n});\n`);
  }
  const m = getFallbackFontOverrideMetrics(f.label);
  if (!m) throw new Error(`${f.label}: yedek yazı tipi metrikleri yok`);
  writeFileSync(
    path.join(OUT, `${f.id}-fallback.css`),
    `/* ${HEADER.slice(3)} */\n/* ${f.label} yedeği: next/font'un Google yazı tipleri için önceden hesapladığı metrikler (düzen kayması olmaz) */\n` +
      `@font-face {\n  font-family: '${f.label} Fallback';\n  src: local('${m.fallbackFont}');\n  ascent-override: ${m.ascentOverride};\n  descent-override: ${m.descentOverride};\n  line-gap-override: ${m.lineGapOverride};\n  size-adjust: ${m.sizeAdjust};\n}\n`,
  );
  writeFileSync(
    path.join(OUT, `${f.id}.ts`),
    `${HEADER}\n// ${f.label}: latin-ext önce, latin (birincil) en sonda: çakışan aralıklarda sonraki tanım önceliklidir\nimport './${f.id}-fallback.css';\nimport './${f.id}-latin-ext';\n\nexport { ${f.family} as ${f.id} } from './${f.id}-latin';\n`,
  );
  const ofl = `${f.license}\n${oflTemplate}`;
  writeFileSync(path.join(FILES, `OFL-${f.label.replace(/ /g, '')}.txt`), ofl);
  writeFileSync(path.join(ROOT, 'assets/fonts', `OFL-${f.label.replace(/ /g, '')}.txt`), ofl);
  console.log(`${f.label}: ${SUBSETS.length} dosya, ${SUBSETS.join(', ')}`);
}
