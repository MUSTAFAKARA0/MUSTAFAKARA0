#!/usr/bin/env node
/**
 * Birim testlerinin kod kapsamı (Node'un yerleşik ölçümü; ek paket yok). Sınır koymaz, CI'da koşmaz.
 *
 *   npm run test:kapsam                 özet (alan alan)
 *   npm run test:kapsam -- --dosyalar   ek olarak yüklenen her dosyanın oranı, düşükten yükseğe
 *
 * Yalnız birim testlerini ölçer: güvenlik (tests/security) ve tarayıcı (tests/e2e) testlerinin çalıştırdığı kod sayılmaz.
 * Node .tsx dosyasını çalıştıramaz: bileşen ve sayfalar "yüklenmeyen" sayılır. Satır sayısına boş ve yorum satırları dahildir.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'kapsam-'));
const testler = readdirSync(path.join(root, 'tests/unit')).filter((f) => f.endsWith('.test.mjs'));

/** Tek test dosyasını koşar, lcov çıktısını döndürür; test geçmezse null */
const olc = (test) => new Promise((coz) => {
  const lcov = path.join(tmp, `${test}.info`);
  spawn(
    process.execPath,
    ['--import', './tests/unit/register-alias.mjs', '--conditions=react-server', '--experimental-test-coverage', '--test-coverage-include=src/**',
      '--test-reporter=lcov', `--test-reporter-destination=${lcov}`, '--test', `tests/unit/${test}`],
    { cwd: root, stdio: 'ignore' },
  ).on('close', (kod) => coz(kod === 0 ? readFileSync(lcov, 'utf8') : null));
});

/**
 * dosya → (satır → çalıştı mı). Bütün testler tek koşuda ölçülünce Node'un birleştirdiği sonuç yanlış çıkıyor (çalışan satır
 * çalışmamış, çalışmayan satır çalışmış görünebiliyor); bu yüzden her test dosyası ayrı ölçülür, satırlar burada birleştirilir.
 */
const satirlar = new Map();
const gecmeyen = [];
const sira = [...testler];
await Promise.all(Array.from({ length: os.availableParallelism() }, async () => {
  for (let test = sira.shift(); test; test = sira.shift()) {
    const lcov = await olc(test);
    if (lcov === null) gecmeyen.push(test);
    for (const kayit of (lcov ?? '').split('end_of_record')) {
      const ad = kayit.match(/^SF:(.+)$/m)?.[1];
      if (!ad) continue;
      const dosya = path.relative(root, path.resolve(root, ad));
      const kume = satirlar.get(dosya) ?? new Map();
      for (const [, no, sayi] of kayit.matchAll(/^DA:(\d+),(\d+)/gm)) kume.set(no, kume.get(no) || Number(sayi) > 0);
      satirlar.set(dosya, kume);
    }
  }
}));
rmSync(tmp, { recursive: true });
if (gecmeyen.length) {
  console.error(`Testler geçmedi (${gecmeyen.sort().join(', ')}); kapsam yazılmadı. Önce: npm run test:unit`);
  process.exit(1);
}
const yuklenen = new Map([...satirlar].map(([f, k]) => [f, { satir: k.size, calisan: [...k.values()].filter(Boolean).length }]));

const hepsi = readdirSync(path.join(root, 'src'), { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts')).map((f) => path.join('src', f));
const satirSay = (f) => readFileSync(path.join(root, f), 'utf8').split('\n').length - 1;
const yuzde = (a, b) => (b ? `%${((a / b) * 100).toFixed(1).replace('.', ',')}` : '-');

const alanlar = new Map();
for (const f of hepsi) {
  const alan = f.split('/').slice(0, 2).join('/');
  const a = alanlar.get(alan) ?? { dosya: 0, yuklenen: 0, satir: 0, yuklenenSatir: 0, calisan: 0 };
  const y = yuklenen.get(f);
  a.dosya += 1;
  a.satir += y?.satir ?? satirSay(f);
  if (y) {
    a.yuklenen += 1;
    a.yuklenenSatir += y.satir;
    a.calisan += y.calisan;
  }
  alanlar.set(alan, a);
}
const toplam = [...alanlar.values()].reduce((t, a) => Object.fromEntries(Object.keys(t).map((k) => [k, t[k] + a[k]])), { dosya: 0, yuklenen: 0, satir: 0, yuklenenSatir: 0, calisan: 0 });
const yaz = (ad, a) => console.log(`${ad.padEnd(20)} ${`${a.yuklenen}/${a.dosya}`.padStart(9)} ${yuzde(a.calisan, a.yuklenenSatir).padStart(14)} ${yuzde(a.calisan, a.satir).padStart(12)}`);
if (process.argv.includes('--dosyalar')) {
  for (const [f, y] of [...yuklenen].sort((a, b) => a[1].calisan / a[1].satir - b[1].calisan / b[1].satir || (a[0] < b[0] ? -1 : 1))) console.log(`${yuzde(y.calisan, y.satir).padStart(7)}  ${f}`);
  console.log('');
}
console.log(`${'alan'.padEnd(20)} ${'dosya'.padStart(9)} ${'yüklenende'.padStart(14)} ${'bütün kod'.padStart(12)}`);
for (const [ad, a] of [...alanlar].sort()) yaz(ad, a);
yaz('TOPLAM', toplam);
