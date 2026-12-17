// Yazı tipi lisansları (SIL OFL 1.1): her dağıtılan aile lisans metniyle birlikte gelir.
// OFL'nin şartı: lisans ve telif bildirimi yazı tipiyle birlikte dağıtılır. Yeni aile eklenip lisansı unutulursa bu test düşer.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const isOfl = (text) => /^Copyright .+/m.test(text) && text.includes('SIL OPEN FONT LICENSE Version 1.1') && text.includes('PERMISSION & CONDITIONS');

// build-site-fonts.mjs FONTS listesindeki next/font adı → assets/fonts/OFL-<Ad>.txt
const siteFonts = [...read('scripts/fonts/build-site-fonts.mjs').matchAll(/^\s*\['([a-z-]+)', '([A-Za-z_]+)', '--font-/gm)].map((m) => ({
  id: m[1],
  name: m[2].replace(/_/g, ''),
}));

describe('FL yazı tipi lisansları', () => {
  test('FL-01 site yazı tipi listesi okunur ve public/fonts/site klasörleriyle birebir aynıdır', () => {
    assert.ok(siteFonts.length >= 10, `beklenen en az 10 aile, bulunan ${siteFonts.length}`);
    const dirs = readdirSync(path.join(root, 'public/fonts/site')).filter((d) => statSync(path.join(root, 'public/fonts/site', d)).isDirectory());
    assert.deepEqual(dirs.sort(), siteFonts.map((f) => f.id).sort());
  });

  test('FL-02 her site ailesinin lisansı hem assets/fonts içinde hem yazı tipinin yanında, aynı metinle', () => {
    for (const f of siteFonts) {
      const src = `assets/fonts/OFL-${f.name}.txt`;
      const dist = `public/fonts/site/${f.id}/OFL.txt`;
      assert.ok(existsSync(path.join(root, src)), `${src} yok`);
      assert.ok(existsSync(path.join(root, dist)), `${dist} yok`);
      assert.ok(isOfl(read(src)), `${src} SIL OFL 1.1 metni değil ya da telif satırı yok`);
      assert.equal(read(dist), read(src), `${dist} kaynak lisansla aynı değil`);
      assert.ok(
        readdirSync(path.join(root, 'public/fonts/site', f.id)).some((n) => n.endsWith('.woff2')),
        `${f.id}: yazı tipi dosyası yok`,
      );
    }
  });

  test('FL-03 panel ve KARAYS yazı tipleri (Poppins, DM Sans, Geist Mono, Plus Jakarta Sans, DM Serif Display) lisanslı', () => {
    for (const name of ['Poppins', 'DMSans', 'GeistMono', 'PlusJakartaSans', 'DMSerifDisplay', 'Manrope', 'Fraunces']) {
      assert.ok(isOfl(read(`assets/fonts/OFL-${name}.txt`)), `assets/fonts/OFL-${name}.txt`);
    }
    for (const name of ['DMSans', 'GeistMono', 'PlusJakartaSans', 'Manrope', 'Inter']) {
      assert.ok(isOfl(read(`src/platform/branding/fonts/ui2/OFL-${name}.txt`)), `ui2/OFL-${name}.txt`);
    }
  });

  test('FL-04 assets/fonts içindeki her lisans dosyası geçerli bir OFL metni; ayrılmış yazı tipi adları korunur', () => {
    const files = readdirSync(path.join(root, 'assets/fonts')).filter((n) => /^OFL-.+\.txt$/.test(n));
    assert.ok(files.length >= 14, `beklenen en az 14 lisans, bulunan ${files.length}`);
    for (const n of files) assert.ok(isOfl(read(`assets/fonts/${n}`)), n);
    assert.match(read('assets/fonts/OFL-Lora.txt'), /Reserved Font Name "Lora"/);
    assert.match(read('assets/fonts/OFL-PlayfairDisplay.txt'), /Reserved Font Name "Playfair Display"/);
  });

  test('FL-05 üretim betiği lisansı kopyalar ve lisans yoksa durur', () => {
    const src = read('scripts/fonts/build-site-fonts.mjs');
    assert.match(src, /lisans dosyası yok/);
    assert.match(src, /copyFileSync\(license, path\.join\(dir, 'OFL\.txt'\)\)/);
  });
});
