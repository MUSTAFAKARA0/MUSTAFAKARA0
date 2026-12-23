/**
 * Gösterim ofisi betiği canlıda çalışamaz (scripts/demo-guard.mjs).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demoRefusal } from '../../scripts/demo-guard.mjs';

const jwt = (iss) => `e30.${Buffer.from(JSON.stringify({ iss, role: 'service_role' })).toString('base64url')}.imza`;
const LOCAL = { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: jwt('supabase-demo') };

describe('DVG: gösterim ofisi yalnız yerelde', () => {
  test('DVG-01 · yerel adres ve yerel anahtar kabul edilir', () => {
    assert.equal(demoRefusal(LOCAL), null);
    assert.equal(demoRefusal({ ...LOCAL, NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321/' }), null);
  });

  test('DVG-02 · uzak ya da yerele benzeyen adres reddedilir', () => {
    for (const url of ['https://ornek.supabase.co', 'http://ornek.supabase.co', 'http://127.0.0.1.ornek.test', 'http://localhost.ornek.test:54321', 'http://localhost@ornek.test', 'http://localhost:54321@ornek.test', 'https://127.0.0.1:54321'])
      assert.ok(demoRefusal({ ...LOCAL, NEXT_PUBLIC_SUPABASE_URL: url }), url);
  });

  test('DVG-03 · yerel porta tünellenmiş canlı veritabanı: barındırılan anahtar reddedilir', () => {
    for (const key of [jwt('supabase'), 'sb_secret_ornek', 'a.b.c', 'x']) assert.ok(demoRefusal({ ...LOCAL, SUPABASE_SERVICE_ROLE_KEY: key }), key);
  });

  test('DVG-04 · üretim ortamı ve eksik değişken reddedilir', () => {
    for (const extra of [{ VERCEL: '1' }, { SITE_ENV: 'production' }, { NODE_ENV: 'production' }, { NEXT_PUBLIC_SUPABASE_URL: '' }, { SUPABASE_SERVICE_ROLE_KEY: '' }])
      assert.ok(demoRefusal({ ...LOCAL, ...extra }), JSON.stringify(extra));
  });

  test('DVG-05 · betik reddedilince hiçbir bağlantı kurmadan 2 ile çıkar (silme kipi dahil)', () => {
    const script = fileURLToPath(new URL('../../scripts/seed-vitrin.mjs', import.meta.url));
    for (const args of [[], ['--purge']]) {
      const run = spawnSync(process.execPath, [script, ...args], { env: { PATH: process.env.PATH, ...LOCAL, NEXT_PUBLIC_SUPABASE_URL: 'https://ornek.supabase.co' }, encoding: 'utf8' });
      assert.equal(run.status, 2);
      assert.match(run.stderr, /kurulmadı/);
    }
  });

  test('DVG-06 · yeni tür anahtar: yalnız Supabase CLI\'nin yerel gizli anahtarı; adres ve ortam koşulları onda da geçerli', () => {
    // CLI anahtarının değeri depoya yazılmaz: örnek bir değerin özetiyle sınanır; betik özet parametresi vermez
    const cli = `sb_secret_${'ornek'.repeat(5)}`;
    const digest = createHash('sha256').update(cli).digest('hex');
    const local = { ...LOCAL, SUPABASE_SERVICE_ROLE_KEY: cli };
    assert.equal(demoRefusal(local, digest), null);
    assert.ok(demoRefusal(local), 'gerçek özetle: yerel olmayan sb_secret_ anahtarı durur');
    assert.match(readFileSync(new URL('../../scripts/seed-vitrin.mjs', import.meta.url), 'utf8'), /demoRefusal\(process\.env\);/);
    // Barındırılan proje anahtarı (rastgele), bir karakter farkı, yayımlanabilir anahtar, ekli metin: hepsi durur
    for (const key of [`${cli.slice(0, -1)}y`, `${cli}x`, ` ${cli}`, cli.toUpperCase(), cli.replace('secret', 'publishable'), `sb_secret_${'A'.repeat(22)}_${'B'.repeat(8)}`, 'sb_secret_', `sb_secret_x.${jwt('supabase-demo').split('.')[1]}.y`])
      assert.ok(demoRefusal({ ...local, SUPABASE_SERVICE_ROLE_KEY: key }, digest), key);
    for (const extra of [{ NEXT_PUBLIC_SUPABASE_URL: 'https://ornek.supabase.co' }, { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1.ornek.test' }, { VERCEL: '1' }, { SITE_ENV: 'production' }, { NODE_ENV: 'production' }])
      assert.ok(demoRefusal({ ...local, ...extra }, digest), JSON.stringify(extra));
  });
});
