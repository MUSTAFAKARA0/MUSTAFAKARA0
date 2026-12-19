/**
 * D "Gün Işığı" yazı tipleri (Plus Jakarta Sans, DM Sans, Geist Mono): depodaki OFL woff2 dosyaları, next/font/local modülleri,
 * Türkçe glifler (ğ Ğ ş Ş ı İ ç Ç ö Ö ü Ü) ve yüzey izolasyonu. Dosyalar scripts/fonts/build-ui2-fonts.mjs ile üretilir.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';

const ROOT = new URL('../..', import.meta.url).pathname;
const FONTS = path.join(ROOT, 'src/platform/branding/fonts');
const require = createRequire(import.meta.url);
const { getFallbackFontOverrideMetrics } = require('next/dist/compiled/@next/font/dist/google/get-fallback-font-override-metrics.js');

const FAMILIES = [
  { id: 'jakarta', family: 'PlusJakartaSans', label: 'Plus Jakarta Sans', variable: '--font-jakarta', ofl: 'PlusJakartaSans', author: 'Plus Jakarta Sans' },
  { id: 'dmsans', family: 'DMSans', label: 'DM Sans', variable: '--font-dmsans', ofl: 'DMSans', author: 'DM Sans' },
  { id: 'geistmono', family: 'GeistMono', label: 'Geist Mono', variable: '--font-geistmono', ofl: 'GeistMono', author: 'Geist', noLira: true },
  // APEX + SIGNATURE (2027): başlık Manrope, gövde Inter (src/platform/branding/system-fonts.ts)
  { id: 'manrope', family: 'ApexManrope', label: 'Manrope', variable: '--font-apex-manrope', ofl: 'Manrope', author: 'Manrope' },
  { id: 'inter', family: 'ApexInter', label: 'Inter', variable: '--font-apex-inter', ofl: 'Inter', author: 'Inter' },
];
const SUBSETS = ['latin-ext', 'latin'];
const TURKISH = [...'ğĞşŞıİçÇöÖüÜ'];

function readModule(file) {
  const text = readFileSync(file, 'utf8');
  return {
    text,
    exportName: text.match(/export const (\w+) = localFont\(\{/)?.[1],
    usesLocal: /^import localFont from 'next\/font\/local';$/m.test(text),
    files: [...text.matchAll(/\{ path: '([^']+)', weight: '([^']+)', style: '([^']+)' \}/g)].map((m) => ({ file: path.resolve(path.dirname(file), m[1]), weight: m[2], style: m[3] })),
    range: text.match(/prop: 'unicode-range', value: '([^']+)'/)?.[1],
    display: text.match(/display: '(\w+)'/)?.[1],
    preload: text.match(/preload: (true|false)/)?.[1],
    noAutoFallback: /adjustFontFallback: false,/.test(text),
    variable: text.match(/variable: '([^']+)'/)?.[1] ?? null,
    fallback: text.match(/fallback: \['([^']+)'\]/)?.[1] ?? null,
  };
}

/** unicode-range dizgesi -> [başlangıç, bitiş][] */
const parseRange = (r) => r.split(',').map((p) => p.trim().replace(/^U\+/, '').split('-').map((h) => parseInt(h, 16))).map(([a, b]) => [a, b ?? a]);
const inRange = (cp, ranges) => ranges.some(([a, b]) => cp >= a && cp <= b);

// ---- WOFF2 -> cmap (tablo dizini ve brotli akışı; cmap dönüştürülmez) ----
const KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function base128(buf, pos) {
  let acc = 0;
  for (let i = 0; i < 5; i++) {
    const b = buf[pos + i];
    acc = acc * 128 + (b & 0x7f);
    if (!(b & 0x80)) return [acc, pos + i + 1];
  }
  throw new Error('UIntBase128 hatalı');
}
function woff2Table(buf, wanted) {
  assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2');
  const numTables = buf.readUInt16BE(12);
  const compressedSize = buf.readUInt32BE(20);
  let pos = 48;
  const tables = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[pos++];
    const idx = flags & 0x3f;
    let tag;
    if (idx === 63) {
      tag = buf.toString('latin1', pos, pos + 4);
      pos += 4;
    } else tag = KNOWN_TAGS[idx];
    const version = flags >> 6;
    let len;
    [len, pos] = base128(buf, pos);
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0;
    if (transformed) [len, pos] = base128(buf, pos);
    tables.push({ tag, len });
  }
  const data = brotliDecompressSync(buf.subarray(pos, pos + compressedSize));
  let off = 0;
  for (const t of tables) {
    if (t.tag === wanted) return data.subarray(off, off + t.len);
    off += t.len;
  }
  throw new Error(`${wanted} tablosu yok`);
}
/** cmap alt tablolarından (biçim 4 ve 12) kod noktası -> glif kimliği */
function cmapLookup(cmap) {
  const n = cmap.readUInt16BE(2);
  const subs = [];
  for (let i = 0; i < n; i++) subs.push(cmap.readUInt32BE(4 + i * 8 + 4));
  return (cp) => {
    for (const o of subs) {
      const fmt = cmap.readUInt16BE(o);
      if (fmt === 12) {
        const groups = cmap.readUInt32BE(o + 12);
        for (let g = 0; g < groups; g++) {
          const [s, e, gid] = [0, 4, 8].map((k) => cmap.readUInt32BE(o + 16 + g * 12 + k));
          if (cp >= s && cp <= e && gid + (cp - s) !== 0) return gid + (cp - s);
        }
      } else if (fmt === 4) {
        const segX2 = cmap.readUInt16BE(o + 6);
        const endBase = o + 14;
        const startBase = endBase + segX2 + 2;
        const deltaBase = startBase + segX2;
        const rangeBase = deltaBase + segX2;
        for (let s = 0; s < segX2 / 2; s++) {
          const end = cmap.readUInt16BE(endBase + s * 2);
          if (cp > end) continue;
          const start = cmap.readUInt16BE(startBase + s * 2);
          if (cp < start) break;
          const delta = cmap.readInt16BE(deltaBase + s * 2);
          const ro = cmap.readUInt16BE(rangeBase + s * 2);
          let gid = cp + delta;
          if (ro !== 0) {
            gid = cmap.readUInt16BE(rangeBase + s * 2 + ro + (cp - start) * 2);
            if (gid !== 0) gid += delta;
          }
          gid &= 0xffff;
          if (gid !== 0) return gid;
        }
      }
    }
    return 0;
  };
}

describe('UI2 yazı tipleri: modüller ve dosyalar', () => {
  for (const f of FAMILIES) {
    test(`UF-01 ${f.label}: next/font/local, birincil modül latin, dosyalar diskte ve içerik özetiyle adlandırılmış`, () => {
      const index = readFileSync(path.join(FONTS, `${f.id}.ts`), 'utf8');
      assert.match(index, new RegExp(`import './${f.id}-fallback.css';`));
      assert.match(index, new RegExp(`export \\{ ${f.family} as ${f.id} \\} from './${f.id}-latin';`));
      assert.ok(index.indexOf(`${f.id}-latin-ext`) > 0 && index.indexOf(`${f.id}-latin-ext`) < index.indexOf(`from './${f.id}-latin'`), 'latin-ext, latin önünde içe aktarılır (çakışan aralıkta sonraki önceliklidir)');
      for (const sub of SUBSETS) {
        const m = readModule(path.join(FONTS, `${f.id}-${sub}.ts`));
        assert.ok(m.usesLocal, `${f.id}-${sub}: next/font/local`);
        assert.equal(m.exportName, f.family, 'bütün alt kümeler aynı bileşik aile adı');
        assert.equal(m.display, 'optional');
        assert.ok(m.noAutoFallback, 'yedek metrikleri CSS dosyasından');
        assert.ok(m.range && /^U\+[0-9A-F]/.test(m.range), 'unicode-range');
        assert.equal(m.files.length, 1);
        const [file] = m.files;
        assert.equal(file.style, 'normal');
        assert.match(file.weight, /^\d+ \d+$/, 'değişken ağırlık aralığı');
        assert.ok(existsSync(file.file), `dosya yok: ${file.file}`);
        const buf = readFileSync(file.file);
        assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2');
        assert.equal(path.basename(file.file), `${createHash('sha256').update(buf).digest('hex').slice(0, 16)}.woff2`, 'içerik özeti adı');
        assert.ok(buf.length < 60_000, `${path.basename(file.file)}: ${buf.length} B (dosya başına 60 KB bütçesi)`);
        // Yalnızca birincil (latin) alt küme CSS değişkenini ve yedeği taşır; latin-ext karakter görününce iner (ön yüklenmez)
        assert.equal(m.variable, sub === 'latin' ? f.variable : null);
        assert.equal(m.fallback, sub === 'latin' ? `${f.label} Fallback` : null);
        assert.equal(m.preload, sub === 'latin' && f.id !== 'geistmono' ? 'true' : 'false', `${f.id}-${sub}: ön yükleme politikası`);
      }
    });

    test(`UF-02 ${f.label}: yedek yazı tipi metrikleri next/font tablosuyla aynı (CLS)`, () => {
      const css = readFileSync(path.join(FONTS, `${f.id}-fallback.css`), 'utf8');
      const m = getFallbackFontOverrideMetrics(f.label);
      assert.match(css, new RegExp(`font-family: '${f.label} Fallback';`));
      assert.match(css, new RegExp(`src: local\\('${m.fallbackFont}'\\);`));
      for (const [prop, value] of [['ascent-override', m.ascentOverride], ['descent-override', m.descentOverride], ['line-gap-override', m.lineGapOverride], ['size-adjust', m.sizeAdjust]]) assert.ok(css.includes(`${prop}: ${value};`), `${prop} ${value}`);
    });

    test(`UF-03 ${f.label}: Türkçe glifler (ğ Ğ ş Ş ı İ ç Ç ö Ö ü Ü) fontta var ve unicode-range'e düşen dosyada`, () => {
      const lookups = SUBSETS.map((sub) => {
        const m = readModule(path.join(FONTS, `${f.id}-${sub}.ts`));
        return { sub, ranges: parseRange(m.range), has: cmapLookup(woff2Table(readFileSync(m.files[0].file), 'cmap')) };
      });
      for (const ch of TURKISH) {
        const cp = ch.codePointAt(0);
        // Tarayıcı karakter için unicode-range'i kapsayan dosyayı indirir: o dosyada glif olmalı
        const owner = lookups.filter((l) => inRange(cp, l.ranges));
        assert.ok(owner.length > 0, `${f.label}: U+${cp.toString(16)} (${ch}) hiçbir unicode-range'de değil`);
        assert.ok(owner.some((l) => l.has(cp) !== 0), `${f.label}: ${ch} (U+${cp.toString(16)}) ilgili dosyada glif yok`);
      }
      // ayrıca temel ASCII ve tırnak/çizgi işaretleri (Geist Mono yalnızca etiket/sayı: ₺ glifi yok, sayfada mono ile ₺ yazılmaz)
      for (const ch of [...`AZaz09.,:;!?€—–“”${f.noLira ? '' : '₺'}`]) {
        const cp = ch.codePointAt(0);
        const owner = lookups.filter((l) => inRange(cp, l.ranges));
        if (owner.length) assert.ok(owner.some((l) => l.has(cp) !== 0), `${f.label}: ${ch} glifi yok`);
      }
    });

    test(`UF-04 ${f.label}: OFL lisansı yazı tipi dosyalarının yanında ve assets/fonts altında`, () => {
      for (const file of [path.join(FONTS, 'ui2', `OFL-${f.ofl}.txt`), path.join(ROOT, 'assets/fonts', `OFL-${f.ofl}.txt`)]) {
        assert.ok(existsSync(file), `${file} yok`);
        const text = readFileSync(file, 'utf8');
        assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/);
        assert.match(text, new RegExp(`^Copyright \\d{4} The ${f.author} Project Authors`, 'm'));
      }
    });
  }

  test('UF-05 ui2 klasöründe başka dosya yok (her woff2 bir modülden kullanılıyor)', () => {
    const used = new Set(FAMILIES.flatMap((f) => SUBSETS.map((s) => path.basename(readModule(path.join(FONTS, `${f.id}-${s}.ts`)).files[0].file))));
    const present = readdirSync(path.join(FONTS, 'ui2')).filter((n) => n.endsWith('.woff2'));
    assert.deepEqual([...present].sort(), [...used].sort());
  });
});

describe('UI2 yazı tipleri: yüzey izolasyonu', () => {
  const walk = (dir, out = []) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(ts|tsx|css)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  test('UF-06 yeni yazı tipleri yalnızca KARAY kök layout\'u ve ofis paneli kök layout\'u (kendi modülleri üzerinden) tarafından içe aktarılır; platform ve kiracı kökleri yüklemez', () => {
    const importers = [];
    for (const file of walk(path.join(ROOT, 'src'))) {
      if (file.startsWith(FONTS + path.sep) && !file.endsWith('karay-fonts.ts')) continue;
      const src = readFileSync(file, 'utf8');
      if (/branding\/fonts\/(jakarta|dmsans|geistmono)|karay-fonts/.test(src)) importers.push(path.relative(ROOT, file));
    }
    // PR-3 (UI-08): ofis paneli yazı tiplerini panel-fonts.ts üzerinden yükler (yalnızca admin kök layout'u). APEX + SIGNATURE
    // (2027): panel-fonts.ts artık eski Jakarta/DM Sans dosyalarını değil tasarım sisteminin system-fonts.ts'ini kullanır
    // (Manrope + Inter + Geist Mono); system-fonts.ts Geist Mono'yu aynı yerel modülden alır
    // 17.12.2026: karays.com Manrope + Inter'e geçti (system-fonts.ts); karay-fonts.ts (Plus Jakarta Sans + DM Sans) kaldırıldı
    assert.deepEqual(importers.sort(), ['src/platform/branding/system-fonts.ts']);
    const panelUsers = walk(path.join(ROOT, 'src'))
      .filter((f) => /branding\/panel-fonts/.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(ROOT, f));
    assert.deepEqual(panelUsers.sort(), ['src/app/admin/layout.tsx']);
  });
  test('UF-06b tasarım sistemi yazı tipleri (Manrope, Inter) yalnız system-fonts.ts üzerinden yüklenir; yalnız KARAYS yüzeylerinin kök layout\'ları içe aktarabilir, kiracı kökleri asla', () => {
    const files = walk(path.join(ROOT, 'src')).filter((f) => !f.startsWith(FONTS + path.sep));
    const direct = files.filter((f) => /branding\/fonts\/(manrope|inter)\b/.test(readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f));
    assert.deepEqual(direct, ['src/platform/branding/system-fonts.ts']);
    // Yüzeyler yeni yazı tiplerine kendi PR'larında geçer; izinli kökler bunlardır (liste yalnız bu köklerle büyüyebilir)
    const ALLOWED = new Set(['src/app/admin/layout.tsx', 'src/app/platform/layout.tsx', 'src/app/karay/layout.tsx', 'src/platform/branding/panel-fonts.ts', 'src/platform/branding/karay-fonts.ts', 'src/platform/branding/platform-font.ts']);
    const users = files.filter((f) => /from '@\/platform\/branding\/system-fonts'/.test(readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f));
    assert.deepEqual(users.filter((f) => !ALLOWED.has(f)), []);
  });
  test('UF-07 yeni modüllerde next/font/google, Google adresi ve dış adres yok', () => {
    for (const f of readdirSync(FONTS).filter((n) => /^(jakarta|dmsans|geistmono|manrope|inter)/.test(n))) {
      const text = readFileSync(path.join(FONTS, f), 'utf8');
      assert.doesNotMatch(text, /next\/font\/google|fonts\.googleapis|fonts\.gstatic|https?:\/\//, f);
    }
  });
});
