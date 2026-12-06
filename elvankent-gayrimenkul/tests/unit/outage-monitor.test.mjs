/**
 * P1-D: kesinti izleme iş akışı (.github/workflows/elvankent-kesinti-izleme.yml) — yalnız okur, sır kullanmaz,
 * zamanlanmış çalışır, yanlış alarma karşı yeniden dener ve sorunda kırmızı biter (GitHub sahibine e-posta gönderir).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const wf = readFileSync(new URL('../../../.github/workflows/elvankent-kesinti-izleme.yml', import.meta.url), 'utf8');

describe('kesinti izleme iş akışı', () => {
  test('zamanlanmış (30 dk) ve elle; pull_request/push tetiği yok', () => {
    assert.match(wf, /schedule:\n {4}- cron: '7,37 \* \* \* \*'/);
    assert.match(wf, /workflow_dispatch: \{\}/);
    assert.doesNotMatch(wf.slice(0, wf.indexOf('permissions:')), /pull_request|push:/);
  });
  test('yalnız okuma: sır yok, yazma yetkisi yok, POST yok', () => {
    assert.match(wf, /permissions:\n {2}contents: read\n/);
    assert.doesNotMatch(wf, /secrets\.|environment:|-X POST|--data|-d '/);
  });
  test('karays.com sağlık ve ana sayfa; 3 deneme; status ve db alanları denetlenir; sorunda kırmızı', () => {
    assert.match(wf, /SITE: https:\/\/karays\.com/);
    assert.match(wf, /dene "\$SITE\/api\/health"/);
    assert.match(wf, /dene "\$SITE\/"/);
    assert.match(wf, /for i in 1 2 3; do/);
    assert.match(wf, /\[ "\$1" != ok \] \|\| \[ "\$2" != ok \]/);
    assert.match(wf, /exit \$fail/);
  });
  test('betik sözdizimi geçerli', () => {
    const run = wf.split('        run: |\n')[1].split('\n').map((l) => l.replace(/^ {10}/, '')).join('\n');
    assert.equal(spawnSync('bash', ['-n'], { input: run, encoding: 'utf8' }).status, 0);
  });
});
