/**
 * YK-xx · Tek komutluk kurulum betikleri (scripts/bos-kurulum.sh, scripts/yerel-kurulum.sh); gerçek veritabanı kullanılmaz.
 *
 *   YK-01  boş kurulum betiği uzak adresi açık seçenek olmadan, sorgu parametreli adresi her durumda reddeder
 *   YK-02  boş kurulum betiği dolu veritabanında hiçbir dosya uygulamadan durur
 *   YK-05  boş kurulum varsayılan tablo erişimini ilk dosyadan önce açar (yeni Supabase projelerinde kapalı gelir)
 *   YK-03  yerel kurulum, .env.local başka bir projeyi gösterirken hiçbir şey başlatmaz
 *   YK-04  yerel durdurma, veritabanı kapatılamadıysa "kaldırıldı" demez ve hata koduyla çıkar
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** Sahte psql ve supabase ile çalıştırır; çağrılar günlüğe düşer */
function kos(betik, args, { env = {}, nesne = '0', supabase = 'echo 2.121.0', hazirla } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'yk-'));
  try {
    const kutu = path.join(dir, 'bin');
    const app = path.join(dir, 'uygulama');
    mkdirSync(kutu);
    mkdirSync(path.join(app, 'scripts'), { recursive: true });
    mkdirSync(path.join(app, 'supabase/pending'), { recursive: true });
    mkdirSync(path.join(app, 'supabase/ops'), { recursive: true });
    writeFileSync(path.join(app, 'supabase/pending/1_deneme.sql'), 'select 1;\n');
    cpSync(path.join(root, 'scripts', betik), path.join(app, 'scripts', betik));
    const gunluk = path.join(dir, 'gunluk');
    const sahte = (ad, govde) => { const p = path.join(kutu, ad); writeFileSync(p, `#!/bin/bash\necho "${ad} $*" >> "${gunluk}"\n${govde}\n`); chmodSync(p, 0o755); };
    sahte('psql', `case "$*" in *pg_class*) echo ${nesne} ;; *kurulum_son_kontrol.sql*) echo '1 · SONUÇ · TAMAM' ;; esac`);
    sahte('supabase', supabase);
    sahte('docker', '');
    hazirla?.(app);
    const r = spawnSync('bash', [path.join(app, 'scripts', betik), ...args], { env: { PATH: `${kutu}:${process.env.PATH}`, TMPDIR: dir, ...env }, encoding: 'utf8', timeout: 30_000 });
    return { kod: r.status, cikti: r.stdout + r.stderr, cagri: existsSync(gunluk) ? readFileSync(gunluk, 'utf8') : '' };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const YEREL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const UZAK = 'postgresql://postgres:x@db.ornek.example:5432/postgres';

test('YK-01 boş kurulum: uzak adres yalnız --uzak ile; sorgu parametresi hiç kabul edilmez', () => {
  for (const [url, args] of [[UZAK, []], [`${YEREL}?host=db.ornek.example`, []], [`${YEREL}?host=db.ornek.example`, ['--uzak']]]) {
    const r = kos('bos-kurulum.sh', args, { env: { DB_URL: url } });
    assert.equal(r.kod, 2, r.cikti);
    assert.equal(r.cagri, '', 'veritabanına hiç bağlanılmaz');
  }
  assert.equal(kos('bos-kurulum.sh', ['--uzak'], { env: { DB_URL: UZAK } }).kod, 0);
});

test('YK-02 boş kurulum: dolu veritabanında durur, hiçbir dosya uygulanmaz', () => {
  const dolu = kos('bos-kurulum.sh', [], { env: { DB_URL: YEREL }, nesne: '7' });
  assert.equal(dolu.kod, 3);
  assert.match(dolu.cikti, /DURDU: veritabanı boş değil/);
  assert.doesNotMatch(dolu.cagri, /db push|-f /);
  const bos = kos('bos-kurulum.sh', [], { env: { DB_URL: YEREL } });
  assert.equal(bos.kod, 0, bos.cikti);
  assert.match(bos.cagri, /db push[\s\S]*1_deneme\.sql[\s\S]*kurulum_son_kontrol\.sql/);
});

test('YK-05 boş kurulum: varsayılan tablo erişimi ilk veritabanı dosyasından önce açılır, dolu veritabanında dokunulmaz', () => {
  const bos = kos('bos-kurulum.sh', [], { env: { DB_URL: YEREL } });
  assert.match(bos.cagri, /default privileges[^\n]*on tables to[\s\S]*default privileges[^\n]*on sequences to[\s\S]*default privileges[^\n]*on functions to[\s\S]*db push/);
  assert.doesNotMatch(kos('bos-kurulum.sh', [], { env: { DB_URL: YEREL }, nesne: '7' }).cagri, /default privileges/);
});

test('YK-03 yerel kurulum: .env.local başka projeyi gösterirken hiçbir şey başlatılmaz', () => {
  const r = kos('yerel-kurulum.sh', ['--yalniz-veritabani'], { hazirla: (app) => writeFileSync(path.join(app, '.env.local'), "NEXT_PUBLIC_SUPABASE_URL='https://ornek.example'\n") });
  assert.equal(r.kod, 1);
  assert.match(r.cikti, /\.env\.local bu yerel yığını/);
  assert.doesNotMatch(r.cagri, /supabase (init|start|db)/);
});

test('YK-04 yerel durdurma: Supabase komutu yoksa ya da durdurma düşerse açık hata; "kaldırıldı" yazılmaz', () => {
  const hazirla = (app) => writeFileSync(path.join(app, 'supabase/config.toml'), 'project_id = "deneme"\n');
  for (const secenek of [{ env: { SUPABASE_BIN: '/olmayan/supabase' } }, { supabase: 'exit 1' }]) {
    const r = kos('yerel-kurulum.sh', ['durdur'], { ...secenek, hazirla });
    assert.equal(r.kod, 1, r.cikti);
    assert.match(r.cikti, /yerel veritabanı/);
    assert.doesNotMatch(r.cikti, /kaldırıldı/);
  }
  const iyi = kos('yerel-kurulum.sh', ['durdur'], { hazirla });
  assert.equal(iyi.kod, 0, iyi.cikti);
  assert.match(iyi.cagri, /supabase stop --no-backup/);
  assert.equal(kos('yerel-kurulum.sh', ['durdur'], { env: { SUPABASE_BIN: '/olmayan/supabase' } }).kod, 0, 'hiç kurulmamışsa kapatılacak yığın da yoktur');
});
