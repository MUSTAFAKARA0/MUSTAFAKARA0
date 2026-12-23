// Playwright JSON sonucundan: (1) düşen dosyalar proje başına satır; (2) --tablo: dosya × profil özeti ve düşenlerin Chromium sonucu
import { existsSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const tablo = args[0] === '--tablo';
const rows = [];
for (const f of tablo ? args.slice(1) : args) {
  if (!existsSync(f)) continue;
  const walk = (s) => {
    for (const sp of s.specs ?? []) for (const t of sp.tests) rows.push({ file: sp.file, title: sp.title, project: t.projectName, status: t.status, ran: t.results.at(-1)?.status });
    (s.suites ?? []).forEach(walk);
  };
  JSON.parse(readFileSync(f, 'utf8')).suites.forEach(walk);
}
const durum = (r) => (r.status === 'expected' ? 'geçti' : r.status === 'skipped' ? 'atlandı' : 'DÜŞTÜ');
if (!tablo) {
  for (const p of ['masaustu', 'iphone']) {
    const files = [...new Set(rows.filter((r) => r.project === `safari-${p}` && durum(r) === 'DÜŞTÜ').map((r) => r.file))];
    if (files.length) console.log(`chromium-${p}`, files.join(' '));
  }
} else {
  const key = {};
  for (const r of rows) ((key[`${r.file}|${r.project}`] ??= { geçti: 0, DÜŞTÜ: 0, atlandı: 0 })[durum(r)] += 1);
  for (const [k, v] of Object.entries(key).sort()) console.log(`TABLO|${k}|${v.geçti}|${v.DÜŞTÜ}|${v.atlandı}`);
  for (const r of rows.filter((x) => x.project.startsWith('safari') && durum(x) === 'DÜŞTÜ')) {
    const c = rows.find((x) => x.project === r.project.replace('safari', 'chromium') && x.file === r.file && x.title === r.title);
    console.log(`DUSEN|${r.project}|${r.file}|${r.title}|chromium: ${c ? durum(c) : 'koşmadı'}`);
  }
}
