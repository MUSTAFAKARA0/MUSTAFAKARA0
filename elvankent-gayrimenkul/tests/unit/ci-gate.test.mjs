/**
 * Yayın kapısı (P0): scripts/ci-gate.sh karar tablosu ve elvankent-ci.yml'deki bağlantısı.
 * Kapı yalnız açıkça başarılı koşuda yeşildir; başarısız, iptal edilmiş, beklenmedik biçimde atlanmış ya da bilinmeyen
 * her sonuç kırmızıdır (fail-closed). Ruleset'te zorunlu tutulan tek denetim bu iştir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const script = fileURLToPath(new URL('scripts/ci-gate.sh', root));
const gate = (env) => spawnSync('bash', ['--noprofile', '--norc', script], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
const ok = { R_CHANGES: 'success', APP: 'true', R_QUALITY: 'success', R_DATABASE: 'success', R_LEGACY: 'success' };
const skipped = { R_CHANGES: 'success', APP: 'false', R_QUALITY: 'skipped', R_DATABASE: 'skipped', R_LEGACY: 'skipped' };

describe('ci-gate.sh karar tablosu', () => {
  test('uygulama değişti + üç iş başarılı → YEŞİL', () => {
    const r = gate(ok);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /YEŞİL/);
  });
  test('uygulama değişmedi + üç iş beklenen biçimde atlandı → YEŞİL', () => {
    assert.equal(gate(skipped).status, 0);
  });
  for (const job of ['R_QUALITY', 'R_DATABASE', 'R_LEGACY']) {
    for (const res of ['failure', 'cancelled', 'skipped', '', 'neutral', 'timed_out']) {
      test(`uygulama değişti, ${job}=${res || 'boş'} → KIRMIZI`, () => {
        const r = gate({ ...ok, [job]: res });
        assert.equal(r.status, 1, r.stdout);
        assert.match(r.stdout, /KIRMIZI/);
      });
    }
  }
  test('database atlandı (ELVANKENT_CI_DB_TESTS kapalı) → KIRMIZI: güvenlik testleri koşmadan yeşil yok', () => {
    const r = gate({ ...ok, R_DATABASE: 'skipped', R_LEGACY: 'skipped' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /database sonucu 'skipped'/);
  });
  for (const res of ['failure', 'cancelled', 'skipped', '']) {
    test(`changes işi ${res || 'boş'} → KIRMIZI`, () => assert.equal(gate({ ...ok, R_CHANGES: res }).status, 1));
  }
  for (const app of ['', 'TRUE', 'yes', 'null']) {
    test(`APP='${app}' (bilinmeyen) → KIRMIZI`, () => assert.equal(gate({ ...ok, APP: app }).status, 1));
  }
  test('uygulama değişmedi ama bir iş koşup düştü → KIRMIZI', () => {
    assert.equal(gate({ ...skipped, R_QUALITY: 'failure' }).status, 1);
    assert.equal(gate({ ...skipped, R_DATABASE: 'success' }).status, 1);
  });
});

describe('elvankent-ci.yml bağlantısı', () => {
  const wf = readFileSync(new URL('../.github/workflows/elvankent-ci.yml', root), 'utf8');
  const job = (name) => wf.split(new RegExp(`\\n {2}${name}:\\n`))[1]?.split(/\n {2}[a-z][\w-]*:\n/)[0] ?? '';
  test('tetikleyicilerde yol filtresi yok (zorunlu denetim her PR\'da sonuç üretir)', () => {
    const on = wf.slice(wf.indexOf('\non:\n'), wf.indexOf('\npermissions:'));
    assert.doesNotMatch(on, /paths/);
    assert.match(on, /push:/);
    assert.match(on, /pull_request:/);
  });
  test('ci-gate her durumda çalışır, dört işe bağlıdır ve betiği çağırır', () => {
    const g = job('ci-gate');
    assert.match(g, /if: \$\{\{ always\(\) \}\}/);
    assert.match(g, /needs: \[changes, quality, database, database-legacy-schema\]/);
    assert.match(g, /run: bash scripts\/ci-gate\.sh/);
    for (const [k, n] of [['R_CHANGES', 'changes'], ['R_QUALITY', 'quality'], ['R_DATABASE', 'database'], ['R_LEGACY', 'database-legacy-schema']]) {
      assert.match(g, new RegExp(`${k}: \\$\\{\\{ needs\\.${n}\\.result \\}\\}`));
    }
    assert.match(g, /APP: \$\{\{ needs\.changes\.outputs\.app \}\}/);
  });
  test('quality changes\'e bağlı; database işleri quality\'ye bağlı kalır (atlanma zincirle ci-gate\'e yansır)', () => {
    assert.match(job('quality'), /needs: changes\n {4}if: \$\{\{ needs\.changes\.outputs\.app == 'true' \}\}/);
    assert.match(job('database'), /needs: quality/);
    assert.match(job('database-legacy-schema'), /needs: quality/);
  });
  test('changes: belirsizlikte app=true (işler koşar), uygulama/.github/kök dosyalar izlenir, dosya adı günlüğe basılmaz', () => {
    const c = job('changes');
    assert.match(c, /app=true\n/);
    assert.ok(c.includes("grep -qE '^(elvankent-gayrimenkul/|\\.github/|[^/]+$)'"), 'izlenen yollar: uygulama, .github/, kök dosyalar');
    assert.doesNotMatch(c, /printf[^\n]*\$files\\"?\n/, 'dosya adları günlüğe basılmaz');
    assert.match(c, /persist-credentials: false/);
  });
});
