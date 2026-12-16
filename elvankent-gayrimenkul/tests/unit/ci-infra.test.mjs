// CI altyapı betikleri: sınırlı yeniden deneme, tarayıcı doğrulaması ve kapıların korunması.
// Betikler sahte `supabase`, `npx` ve `node` komutlarıyla (PATH'in başına konan geçici klasör) gerçekten ÇALIŞTIRILIR;
// ağ, Docker ve tarayıcı kullanılmaz.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = path.resolve(ROOT, '..');
const read = (p) => readFileSync(p, 'utf8');

/** Sahte komut: her çağrıyı günlüğe yazar; `<ad>.<alt komut>.codes` dosyasındaki sıradaki çıkış kodunu döndürür (yoksa 0). */
function stubDir(names) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-infra-'));
  for (const name of names) {
    const file = path.join(dir, name);
    writeFileSync(
      file,
      `#!/usr/bin/env bash
d="${dir}"
key="${name}"
case "${name}" in npx) key="npx.$2" ;; supabase) key="supabase.$1" ;; esac
echo "${name} $*" | head -n1 >> "$d/calls.log"
f="$d/$key.codes"
if [ -s "$f" ]; then code=$(head -n1 "$f"); tail -n +2 "$f" > "$f.tmp"; mv "$f.tmp" "$f"; exit "$code"; fi
exit 0
`,
    );
    chmodSync(file, 0o755);
  }
  return dir;
}
const codes = (dir, key, list) => writeFileSync(path.join(dir, `${key}.codes`), list.join('\n') + '\n');
const calls = (dir) => (existsSync(path.join(dir, 'calls.log')) ? read(path.join(dir, 'calls.log')).trim().split('\n') : []);
function run(script, dir, env = {}) {
  return spawnSync('bash', [path.join(ROOT, 'scripts', script), '-x', 'studio'], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, CI_SUPABASE_BACKOFF_SECONDS: '0', CI_PLAYWRIGHT_RETRY_SECONDS: '0', ...env },
  });
}

describe('ci-supabase-start.sh — sınırlı, artan beklemeli deneme', () => {
  test('CI-S01 ilk denemede başarı: tek başlatma, durdurma yok', () => {
    const d = stubDir(['supabase']);
    const r = run('ci-supabase-start.sh', d);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(calls(d), ['supabase start -x studio']);
  });

  test('CI-S02 iki başarısızlıktan sonra başarı: üç başlatma, aralarda iki temizlik, çıkış 0', () => {
    const d = stubDir(['supabase']);
    codes(d, 'supabase.start', [1, 1, 0]);
    const r = run('ci-supabase-start.sh', d);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(calls(d), [
      'supabase start -x studio',
      'supabase stop --no-backup',
      'supabase start -x studio',
      'supabase stop --no-backup',
      'supabase start -x studio',
    ]);
  });

  test('CI-S03 hepsi başarısız: tam üç deneme, sonsuz döngü yok, çıkış 1 ve hata bildirimi', () => {
    const d = stubDir(['supabase']);
    codes(d, 'supabase.start', [1, 1, 1, 1, 1, 1]);
    const r = run('ci-supabase-start.sh', d);
    assert.equal(r.status, 1);
    assert.equal(calls(d).filter((c) => c.startsWith('supabase start')).length, 3);
    assert.match(r.stderr, /::error title=Yerel Supabase başlatılamadı::3 denemenin hepsi başarısız/);
  });

  test('CI-S04 deneme sayısı ortamdan gelir ve doğrulanır', () => {
    const d = stubDir(['supabase']);
    codes(d, 'supabase.start', [1, 1, 1]);
    assert.equal(run('ci-supabase-start.sh', d, { CI_SUPABASE_ATTEMPTS: '1' }).status, 1);
    assert.equal(calls(d).filter((c) => c.startsWith('supabase start')).length, 1);
    for (const bad of ['0', 'abc', '-1']) assert.equal(run('ci-supabase-start.sh', stubDir(['supabase']), { CI_SUPABASE_ATTEMPTS: bad }).status, 2, bad);
    assert.equal(run('ci-supabase-start.sh', stubDir(['supabase']), { CI_SUPABASE_BACKOFF_SECONDS: 'x' }).status, 2);
  });
});

describe('ci-playwright-chromium.sh — apt’siz kurulum, açılış doğrulaması, yedek yol', () => {
  test('CI-P01 kurulum ve açılış başarılı: apt yolu (install-deps) hiç çağrılmaz', () => {
    const d = stubDir(['npx', 'node']);
    const r = run('ci-playwright-chromium.sh', d);
    assert.equal(r.status, 0, r.stderr);
    const c = calls(d);
    assert.equal(c[0], 'npx playwright install chromium');
    assert.ok(c[1].startsWith('node -e'));
    assert.equal(c.filter((x) => x.includes('install-deps')).length, 0);
    assert.match(r.stdout, /sistem bağımlılıkları koşucuda MEVCUT/);
  });

  test('CI-P02 tarayıcı açılmazsa yedek yol: install-deps, sonra yeniden doğrulama', () => {
    const d = stubDir(['npx', 'node']);
    codes(d, 'node', [1, 0]);
    const r = run('ci-playwright-chromium.sh', d);
    assert.equal(r.status, 0, r.stderr);
    const kind = (x) => (x.startsWith('node') ? 'açılış' : x.includes('install-deps') ? 'install-deps' : 'install');
    assert.deepEqual(calls(d).map(kind), ['install', 'açılış', 'install-deps', 'açılış']);
    assert.match(r.stdout, /::warning title=Playwright::Chromium açılmadı/);
  });

  test('CI-P03 yedek yoldan sonra da açılmıyorsa çıkış 1 (E2E adımı koşmaz)', () => {
    const d = stubDir(['npx', 'node']);
    codes(d, 'node', [1, 1]);
    const r = run('ci-playwright-chromium.sh', d);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Chromium bağımlılıklar kurulduktan sonra da açılmadı/);
  });

  test('CI-P04 install-deps iki kez başarısızsa çıkış 1; bir kez başarısızsa yeniden denenir', () => {
    const d = stubDir(['npx', 'node']);
    codes(d, 'node', [1, 0]);
    codes(d, 'npx.install-deps', [100, 100]);
    assert.equal(run('ci-playwright-chromium.sh', d).status, 1);
    const d2 = stubDir(['npx', 'node']);
    codes(d2, 'node', [1, 0]);
    codes(d2, 'npx.install-deps', [100, 0]);
    assert.equal(run('ci-playwright-chromium.sh', d2).status, 0);
    assert.equal(calls(d2).filter((x) => x.includes('install-deps')).length, 2);
  });

  test('CI-P05 tarayıcı ikilisi iki kez indirilemezse çıkış 1; açılış denenmez', () => {
    const d = stubDir(['npx', 'node']);
    codes(d, 'npx.install', [1, 1]);
    const r = run('ci-playwright-chromium.sh', d);
    assert.equal(r.status, 1);
    assert.equal(calls(d).filter((x) => x.startsWith('node')).length, 0);
  });
});

describe('İş akışı — kapılar ve kapsam değişmedi', () => {
  const ci = read(path.join(REPO, '.github', 'workflows', 'elvankent-ci.yml'));
  const olcum = read(path.join(REPO, '.github', 'workflows', 'elvankent-ci-olcum.yml'));

  test('CI-W01 ci-gate dört işin hepsine bağlı ve her durumda koşuyor', () => {
    const gate = ci.slice(ci.indexOf('\n  ci-gate:'));
    assert.match(gate, /if: \$\{\{ always\(\) \}\}/);
    assert.match(gate, /needs: \[changes, quality, database, database-legacy-schema\]/);
    assert.match(gate, /run: bash scripts\/ci-gate\.sh/);
  });

  test('CI-W02 iki veritabanı işi de betikleri kullanıyor; hata yutan yapı yok', () => {
    assert.equal(ci.split('bash scripts/ci-supabase-start.sh -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor').length - 1, 2);
    assert.equal(ci.split('bash scripts/ci-playwright-chromium.sh').length - 1, 2);
    assert.doesNotMatch(ci, /^\s+supabase start /m);
    assert.doesNotMatch(ci, /playwright install --with-deps/);
    assert.doesNotMatch(ci, /continue-on-error/);
    for (const line of ci.split('\n').filter((l) => /ci-supabase-start|ci-playwright-chromium/.test(l) && !l.trim().startsWith('#'))) {
      assert.doesNotMatch(line, /\|\|/, line);
    }
  });

  test('CI-W03 Playwright E2E adımları ve test komutları yerinde', () => {
    assert.match(ci, /run: npx playwright test\n/);
    assert.match(ci, /run: npx playwright test tests\/e2e\/admin\.spec\.ts tests\/e2e\/acceptance\.spec\.ts tests\/e2e\/customer-legacy\.spec\.ts/);
    assert.match(ci, /timeout-minutes: 55/);
  });

  test('CI-W04 eylemler commit kimliğiyle sabit; Supabase CLI sürümü sabit', () => {
    for (const file of [ci, olcum]) {
      for (const m of file.matchAll(/uses: ([^\s]+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, m[1]);
      assert.match(file, /version: 2\.121\.0/);
    }
    assert.equal(ci.split('version: 2.121.0').length - 1, 2);
  });

  test('CI-W05 ölçüm iş akışı ayrı: test çalıştırmaz, ci-gate onu beklemez', () => {
    assert.doesNotMatch(ci, /elvankent-ci-olcum|ci-imaj-onbellek-olcum/);
    const code = olcum
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    assert.doesNotMatch(code, /playwright test|npm (run )?test|ci-gate/);
    assert.match(olcum, /paths:\n\s+- \.github\/workflows\/elvankent-ci-olcum\.yml\n\s+- elvankent-gayrimenkul\/scripts\/ci-imaj-onbellek-olcum\.sh/);
  });
});
