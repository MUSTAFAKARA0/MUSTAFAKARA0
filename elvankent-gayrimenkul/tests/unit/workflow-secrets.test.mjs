// KI-41: hassas sırların (canlı veritabanı, Supabase Storage S3, R2 yedek anahtarları) hangi iş akışında, hangi onay
// ortamıyla kullanıldığının envanteri. Yeni bir iş akışı bu sırları kullanırsa ya da bir iş ortamını bırakırsa test kırmızı olur.
// Kötü niyetli değişikliği ENGELLEMEZ (push eden testi de değiştirebilir); asıl sınır GitHub ortam sırları ve onaylarıdır.
// Amaç dürüst hataların sessizce geçmesini önlemek ve plan ilerledikçe durumu sabitlemek.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = new URL('../../../', import.meta.url).pathname;
const dir = path.join(root, '.github/workflows');
const HASSAS = /^(SUPABASE_DB_URL|SUPABASE_S3_[A-Z_]+|BACKUP_S3_[A-Z_]+|RESTORE_S3_[A-Z_]+)$/;
const code = (t) => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

/** iş akışı → { işler: { ad: { ortam, sırlar[] } }, olaylar[] } (YAML'ı girintiyle okur; bu depodaki biçim için yeterli) */
function envanter(file) {
  const src = code(readFileSync(path.join(dir, file), 'utf8'));
  const on = src.slice(src.indexOf('\non:\n') + 5, src.search(/\n(permissions|concurrency|jobs|env):/));
  const olaylar = [...on.matchAll(/^ {2}([a-z_]+):/gm)].map((m) => m[1]);
  const jobs = src.slice(src.indexOf('\njobs:\n') + 7);
  const isler = {};
  for (const parca of jobs.split(/\n(?= {2}[a-z0-9_-]+:\n)/)) {
    const ad = parca.match(/^ {2}([a-z0-9_-]+):/)?.[1];
    if (!ad) continue;
    const sirlar = [...new Set([...parca.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]).filter((s) => HASSAS.test(s)))].sort();
    isler[ad] = { ortam: parca.match(/^ {4}environment: ([a-z0-9-]+)$/m)?.[1] ?? null, sirlar };
  }
  const ust = src.slice(0, src.indexOf('\njobs:\n'));
  assert.doesNotMatch(ust, /secrets\./, `${file}: sır iş düzeyinin dışında (tüm işlere) verilmemeli`);
  return { olaylar, isler };
}

// Bugünkü durum. Hassas sır kullanan her iş bir ortamda.
const BEKLENEN = {
  'elvankent-backup.yml': { backup: { ortam: 'uretim-yedek', sirlar: ['BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_ENDPOINT', 'BACKUP_S3_REGION', 'BACKUP_S3_SECRET_ACCESS_KEY', 'SUPABASE_DB_URL', 'SUPABASE_S3_ACCESS_KEY_ID', 'SUPABASE_S3_ENDPOINT', 'SUPABASE_S3_REGION', 'SUPABASE_S3_SECRET_ACCESS_KEY'] } },
  'elvankent-r2-diagnose.yml': {
    r2: { ortam: 'uretim-yedek', sirlar: ['BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_ENDPOINT', 'BACKUP_S3_REGION', 'BACKUP_S3_SECRET_ACCESS_KEY'] },
    'storage-probe': { ortam: 'uretim-yedek', sirlar: ['BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_ENDPOINT', 'BACKUP_S3_REGION', 'BACKUP_S3_SECRET_ACCESS_KEY', 'SUPABASE_S3_ACCESS_KEY_ID', 'SUPABASE_S3_ENDPOINT', 'SUPABASE_S3_REGION', 'SUPABASE_S3_SECRET_ACCESS_KEY'] },
  },
  'elvankent-restore-drill.yml': { 'restore-drill': { ortam: 'restore-drill', sirlar: ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_REGION', 'RESTORE_S3_ACCESS_KEY_ID', 'RESTORE_S3_SECRET_ACCESS_KEY'] } },
  'elvankent-ki23-canli-denetim.yml': { denetim: { ortam: 'ki23-canli-denetim', sirlar: ['SUPABASE_DB_URL'] } },
};

describe('KI-41 hassas sır envanteri (.github/workflows)', () => {
  const dosyalar = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort();
  const hepsi = Object.fromEntries(dosyalar.map((f) => [f, envanter(f)]));
  test('hassas sır kullanan işler yalnız bilinen iş akışlarında ve beklenen ortamla', () => {
    const gercek = {};
    for (const [f, { isler }] of Object.entries(hepsi)) {
      for (const [ad, is] of Object.entries(isler)) if (is.sirlar.length) (gercek[f] ??= {})[ad] = is;
    }
    assert.deepEqual(gercek, BEKLENEN);
  });
  test('pull_request / pull_request_target / workflow_run ile çalışan iş akışı hassas sır kullanmaz', () => {
    for (const [f, { olaylar, isler }] of Object.entries(hepsi)) {
      if (!olaylar.some((o) => /^(pull_request|pull_request_target|workflow_run)$/.test(o))) continue;
      for (const [ad, is] of Object.entries(isler)) assert.deepEqual(is.sirlar, [], `${f}/${ad}`);
    }
  });
  test('canlı veritabanı adresi yalnız iki okuyan işte (yedek, denetim); hassas sır kullanan her iş bir ortamda', () => {
    const dbIsleri = Object.entries(hepsi).flatMap(([f, { isler }]) =>
      Object.entries(isler).filter(([, is]) => is.sirlar.includes('SUPABASE_DB_URL')).map(([ad, is]) => `${f}/${ad} · ${is.ortam}`));
    assert.deepEqual(dbIsleri, ['elvankent-backup.yml/backup · uretim-yedek', 'elvankent-ki23-canli-denetim.yml/denetim · ki23-canli-denetim'], 'başka iş canlı veritabanına bağlanmaz');
    const ortamsizDb = Object.entries(hepsi).flatMap(([f, { isler }]) =>
      Object.entries(isler).filter(([, is]) => is.sirlar.includes('SUPABASE_DB_URL') && !is.ortam).map(([ad]) => `${f}/${ad}`));
    assert.deepEqual(ortamsizDb, [], 'ortamsız veritabanı erişimi yok (KI-41 Aşama 1)');
    const ortamsiz = Object.entries(hepsi).flatMap(([f, { isler }]) => Object.entries(isler).filter(([, is]) => is.sirlar.length && !is.ortam).map(([ad]) => `${f}/${ad}`));
    assert.deepEqual(ortamsiz, [], 'hassas sır kullanan her iş bir ortamda');
    assert.match(readFileSync(path.join(dir, 'elvankent-backup.yml'), 'utf8'), /\n {4}if: \$\{\{ vars\.ELVANKENT_BACKUP_ENABLED == 'true' \}\}\n[\s\S]*?\n {4}environment: uretim-yedek\n/, 'yedek işi ortamda; açma anahtarı depo değişkeni (iş koşulu ortamdan önce değerlendirilir)');
  });
  test('pull_request_target hiç yok; ortamlı (sır taşıyan) iş akışları workflow_run / workflow_call ile tetiklenmez', () => {
    for (const [f, { olaylar, isler }] of Object.entries(hepsi)) {
      assert.ok(!olaylar.includes('pull_request_target'), `${f}: pull_request_target`);
      if (Object.values(isler).some((is) => is.ortam)) {
        assert.deepEqual(olaylar.filter((o) => /^(workflow_run|workflow_call|pull_request)$/.test(o)), [], `${f}: ortamlı iş akışı`);
      }
    }
  });
});

describe('KI-41 H2: yedek saklama süresi alt sınırı (değişkenle yedekler silinemez)', () => {
  const wf = readFileSync(path.join(dir, 'elvankent-backup.yml'), 'utf8');
  const i = wf.indexOf('          gun=$RETENTION_DAYS');
  const blok = wf.slice(i, wf.indexOf('          rclone delete "dest:$BUCKET/db"', i)).split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
  const gun = (v) => spawnSync('bash', ['-c', `set -euo pipefail\nRETENTION_DAYS='${v}'\n${blok}\necho "$gun"`], { encoding: 'utf8' }).stdout.trim().split('\n').pop();
  test('silme komutu sınırlanmış değeri kullanır; 0, 7, boş ve geçersiz değer 14/30 olur; 14 ve üstü aynen kalır', () => {
    assert.ok(i > 0);
    assert.match(wf, /rclone delete "dest:\$BUCKET\/db" --min-age "\$\{gun\}d"/);
    assert.doesNotMatch(wf, /--min-age "\$\{RETENTION_DAYS\}d"/);
    assert.equal(gun('0'), '14');
    assert.equal(gun('7'), '14');
    assert.equal(gun('14'), '14');
    assert.equal(gun('30'), '30');
    assert.equal(gun(''), '30');
    assert.equal(gun('1d'), '30');
    assert.equal(gun('-5'), '30');
  });
});

describe('CI: yerel yığın portları geçici port aralığından ayrılır (#184, #195 kök nedeni)', () => {
  test('her iki veritabanı işinde yığın başlamadan önce 543xx ve 553xx ayrılır', () => {
    const ci = readFileSync(path.join(dir, 'elvankent-ci.yml'), 'utf8');
    const ayir = 'run: sudo sysctl -w net.ipv4.ip_local_reserved_ports=54320-54329,55320-55329';
    assert.equal(ci.split(ayir).length - 1, 2);
    for (const ad of ["- name: Yerel Supabase (migration'lar sıfırdan uygulanır)", '- name: Yerel Supabase (PENDING=none; supabase/pending UYGULANMAZ)']) {
      const i = ci.indexOf(ad);
      assert.ok(i > 0 && ci.lastIndexOf(ayir, i) > ci.lastIndexOf('\n  ', ci.lastIndexOf('runs-on:', i)), `${ad}: önce port ayırma`);
    }
    // İşin ilk adımıdır: indirme ve kurulum bağlantıları portlardan birini önceden alırsa ayırma onu geri vermez (30.12)
    for (const is of ['database', 'database-legacy-schema']) {
      const j = ci.indexOf('    steps:\n', ci.indexOf(`\n  ${is}:\n`));
      assert.ok(ci.slice(j + '    steps:\n'.length).startsWith('      - name: Yerel yığın portları'), `${is}: port ayırma ilk adım`);
    }
    const live = readFileSync(path.join(root, 'elvankent-gayrimenkul/scripts/live-like-stack.sh'), 'utf8');
    assert.match(live, /s\/= 543\(\[0-9\]\{2\}\)\$\/= 553\\1\//, 'canlı benzeri yığın 553xx kullanır (ayrılan aralık)');
  });

  test('checkout öncesi komut adımları kendi klasörünü yazar (uygulama klasörü o anda yoktur, adım başlayamaz)', () => {
    let sayi = 0;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.yml'))) {
      const wf = readFileSync(path.join(dir, f), 'utf8');
      if (!/^ {4,8}working-directory: elvankent-gayrimenkul$/m.test(wf)) continue;
      for (const is of wf.split(/^    steps:\n/m).slice(1)) {
        const adimlar = is.split(/^(?=  \S)/m)[0].split(/^(?=      - )/m).filter((x) => x.startsWith('      - '));
        const checkout = adimlar.findIndex((x) => x.includes('uses: actions/checkout@'));
        for (const adim of checkout < 0 ? [] : adimlar.slice(0, checkout)) {
          if (!/^(?:      - |        )run:/m.test(adim)) continue;
          sayi++;
          assert.match(adim, /^        working-directory: \.$/m, `${f}: ${adim.split('\n')[0].trim()}`);
        }
      }
    }
    assert.ok(sayi >= 3, `denetlenen adım: ${sayi}`);
  });
});
