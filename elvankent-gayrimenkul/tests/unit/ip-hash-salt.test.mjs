/**
 * N-01: IP özeti tuzu. Üretimde IP_HASH_SALT yoksa kaynak koddaki sabit tuza düşülmez.
 *  - Tanımlı tuz her ortamda aynen kullanılır (boşluklar kırpılır).
 *  - Geliştirme / test / önizleme / demo: tanımsızsa eski sabit yedek (mevcut davranış).
 *  - Üretim (VERCEL_ENV=production, SITE_ENV=production ya da etiketsiz NODE_ENV=production): tanımsızsa örnek başına
 *    rastgele tuz; aynı örnekte kararlı (hız sınırı çalışır), sabit yedekten farklı, bir kez hata loglanır, tuz loga yazılmaz.
 *  - Çağıranlar (request.ts, auth.ts) sabit dizeyi artık doğrudan kullanmaz.
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEV_FALLBACK_IP_HASH_SALT, __resetIpHashSaltForTests, resolveIpHashSalt } from '@/lib/ip-hash-salt';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function collect() {
  const lines = [];
  return { lines, log: (m) => lines.push(m) };
}

beforeEach(() => __resetIpHashSaltForTests());

describe('resolveIpHashSalt (N-01)', () => {
  test('tanımlı tuz her ortamda kullanılır, kırpılır, log yok', () => {
    for (const env of [{ NODE_ENV: 'development' }, { VERCEL_ENV: 'production' }, { SITE_ENV: 'production', NODE_ENV: 'production' }]) {
      const { lines, log } = collect();
      assert.equal(resolveIpHashSalt({ ...env, IP_HASH_SALT: '  gizli-tuz-degeri-1234  ' }, log), 'gizli-tuz-degeri-1234');
      assert.deepEqual(lines, []);
    }
  });

  test('geliştirme, test, önizleme ve demo: tanımsızsa eski sabit yedek korunur, log yok', () => {
    for (const env of [
      {},
      { NODE_ENV: 'development' },
      { NODE_ENV: 'test' },
      { VERCEL_ENV: 'preview', NODE_ENV: 'production' },
      { SITE_ENV: 'demo', NODE_ENV: 'production' },
      { SITE_ENV: 'development', NODE_ENV: 'production' },
      { IP_HASH_SALT: '   ', NODE_ENV: 'development' },
    ]) {
      const { lines, log } = collect();
      assert.equal(resolveIpHashSalt(env, log), DEV_FALLBACK_IP_HASH_SALT, JSON.stringify(env));
      assert.deepEqual(lines, []);
    }
  });

  for (const env of [{ VERCEL_ENV: 'production' }, { SITE_ENV: 'production' }, { SITE_ENV: 'Production ' }, { NODE_ENV: 'production' }, { VERCEL_ENV: 'production', IP_HASH_SALT: '  ' }]) {
    test(`üretim ${JSON.stringify(env)}: sabit yedeğe düşülmez, rastgele ve kararlı tuz, tek hata logu`, () => {
      const { lines, log } = collect();
      const a = resolveIpHashSalt(env, log);
      const b = resolveIpHashSalt(env, log);
      assert.notEqual(a, DEV_FALLBACK_IP_HASH_SALT);
      assert.match(a, /^[0-9a-f]{64}$/);
      assert.equal(a, b, 'aynı örnekte kararlı olmalı (hız sınırı anahtarı)');
      assert.equal(lines.length, 1);
      assert.match(lines[0], /IP_HASH_SALT/);
      assert.ok(!lines[0].includes(a), 'tuz loga yazılmaz');
    });
  }

  test('üretim: yeni örnek (süreç) başka tuz üretir', () => {
    const first = resolveIpHashSalt({ VERCEL_ENV: 'production' }, () => {});
    __resetIpHashSaltForTests();
    const second = resolveIpHashSalt({ VERCEL_ENV: 'production' }, () => {});
    assert.notEqual(first, second);
  });

  test('çağıranlar sabit yedek dizeyi doğrudan kullanmaz', () => {
    for (const file of ['src/lib/request.ts', 'src/app/actions/auth.ts']) {
      const src = read(file);
      assert.doesNotMatch(src, /eg-default-salt/, file);
      assert.match(src, /resolveIpHashSalt\(\)/, file);
    }
    assert.doesNotMatch(read('src/lib/request.ts'), /serverEnv\.ipHashSalt/);
  });
});
