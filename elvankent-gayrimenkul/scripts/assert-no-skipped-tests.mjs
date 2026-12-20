#!/usr/bin/env node
/**
 * G-SEC-03 · CI'da birim + güvenlik testleri sessizce atlanamaz.
 *
 * Güvenlik testlerinin çoğu ortam (Supabase anahtarları, DB_URL) eksikse `skip` ile atlanır. Yerelde bu
 * istenen davranıştır; CI'da ise ortam bozulursa testler "geçti" görünür ama hiçbiri koşmamış olur.
 * Bu betik `npm test` çıktısındaki node:test özetlerini okur ve şu durumlarda KIRMIZI döner:
 *   - beklenen sayıda özet yok (birim + güvenlik = en az 2),
 *   - herhangi bir özette test sayısı 0,
 *   - herhangi bir özette atlanan (skipped) ya da yapılacak (todo) test var,
 *   - herhangi bir özette başarısız test var.
 * Kullanım: node scripts/assert-no-skipped-tests.mjs <günlük-dosyası> [--min-summaries N]
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function parseSummaries(text) {
  const summaries = [];
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\S*Z\s+/, '').trim(); // CI zaman damgası varsa atılır
    const m = /^# (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) ([\d.]+)$/.exec(line);
    if (!m) continue;
    if (m[1] === 'tests') {
      current = { tests: Number(m[2]) };
      summaries.push(current);
    } else if (current) current[m[1]] = Number(m[2]);
  }
  return summaries;
}

export function checkSummaries(summaries, minSummaries = 2) {
  const problems = [];
  if (summaries.length < minSummaries) problems.push(`beklenen en az ${minSummaries} test özeti, bulunan ${summaries.length}`);
  summaries.forEach((s, i) => {
    const n = i + 1;
    if (!(s.tests > 0)) problems.push(`özet ${n}: hiç test koşmadı`);
    if ((s.skipped ?? 0) > 0) problems.push(`özet ${n}: ${s.skipped} test atlandı`);
    if ((s.todo ?? 0) > 0) problems.push(`özet ${n}: ${s.todo} test 'todo'`);
    if ((s.fail ?? 0) > 0) problems.push(`özet ${n}: ${s.fail} test başarısız`);
    if ((s.cancelled ?? 0) > 0) problems.push(`özet ${n}: ${s.cancelled} test iptal`);
  });
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, ...rest] = process.argv.slice(2);
  if (!file) {
    console.error('kullanım: node scripts/assert-no-skipped-tests.mjs <günlük-dosyası> [--min-summaries N]');
    process.exit(2);
  }
  const at = rest.indexOf('--min-summaries');
  const min = at >= 0 ? Number(rest[at + 1]) : 2;
  const summaries = parseSummaries(readFileSync(file, 'utf8'));
  const problems = checkSummaries(summaries, min);
  for (const [i, s] of summaries.entries()) console.log(`test özeti ${i + 1}: ${s.tests} test, ${s.pass ?? 0} geçti, ${s.skipped ?? 0} atlandı`);
  if (problems.length) {
    console.error(`atlanan test kapısı: KIRMIZI — ${problems.join('; ')}`);
    process.exit(1);
  }
  console.log('atlanan test kapısı: YEŞİL — hiçbir test atlanmadı');
}
