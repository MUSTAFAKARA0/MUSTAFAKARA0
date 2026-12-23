/**
 * Giriş ve doğrulama kodu denemesi sınırı uygulamada da denetlenir (src/lib/attempt-throttle.ts, src/platform/sign-in-throttle.ts).
 * Sınır dolunca deneme kimlik hizmetine hiç gitmez; başarılı giriş sayılmaz; kayıt okunamazsa örnek içi sayaç devreye girer.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAttemptThrottle } from '@/lib/attempt-throttle';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const WINDOW = 60_000;

describe('deneme sınırı', () => {
  test('AT-01 sınırın altında deneme çalışır, sınırda hiç çalışmaz', async () => {
    const throttle = createAttemptThrottle({ max: 3, windowMs: WINDOW });
    let calls = 0;
    const attempt = async () => ++calls;
    assert.deepEqual(await throttle('a', async () => 2, attempt), { limited: false, value: 1 });
    assert.deepEqual(await throttle('a', async () => 3, attempt), { limited: true });
    assert.equal(calls, 1);
  });

  test('AT-02 eşzamanlı denemeler sınırı birlikte aşamaz; başka anahtar etkilenmez', async () => {
    const throttle = createAttemptThrottle({ max: 3, windowMs: WINDOW });
    let calls = 0;
    const attempt = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 5));
    };
    const results = await Promise.all([...Array.from({ length: 10 }, () => throttle('a', async () => 0, attempt)), throttle('b', async () => 0, attempt)]);
    assert.equal(calls, 4);
    assert.equal(results.at(-1).limited, false);
    // Bitenler yer açar: ardışık başarılı girişler (ortak ofis bağlantısı) sınıra takılmaz
    for (let i = 0; i < 20; i++) assert.equal((await throttle('a', async () => 0, attempt)).limited, false);
  });

  test('AT-03 deneme hata fırlatsa da yer geri verilir', async () => {
    const throttle = createAttemptThrottle({ max: 1, windowMs: WINDOW });
    await assert.rejects(throttle('a', async () => 0, async () => { throw new Error('ağ'); }), /ağ/);
    assert.equal((await throttle('a', async () => 0, async () => 1)).limited, false);
  });

  test('AT-04 kayıt okunamazsa giriş kapanmaz ama sınırsız da kalmaz', async () => {
    for (const count of [async () => null, async () => { throw new Error('db'); }]) {
      const throttle = createAttemptThrottle({ max: 3, windowMs: WINDOW });
      const out = [];
      for (let i = 0; i < 5; i++) out.push((await throttle('a', count, async () => 1)).limited);
      assert.deepEqual(out, [false, false, false, true, true]);
      assert.equal((await throttle('b', count, async () => 1)).limited, false);
    }
  });

  test('AT-05 örnek içi tablo dolduğunda yeni kişiler engellenmez', async () => {
    const throttle = createAttemptThrottle({ max: 1, windowMs: WINDOW, maxKeys: 2 });
    for (const key of ['a', 'b', 'c', 'd']) assert.equal((await throttle(key, async () => null, async () => 1)).limited, false, key);
    // Tabloda sayılan anahtarın sınırı tablo doluyken de sürer
    assert.equal((await throttle('a', async () => null, async () => 1)).limited, true);
  });
});

describe('kullanım yerleri', () => {
  test('AT-10 giriş, doğrulama kodu ve davetteki şifre denetimi sınırın içinden geçer', () => {
    assert.match(read('src/app/actions/auth.ts'), /throttleSignIn\(ipHash, async \(\) => \{\s*const result = await supabase\.auth\.signInWithPassword/);
    assert.match(read('src/app/actions/mfa.ts'), /throttleMfa\(s\.user\.id, ipHash, async \(\) => \{\s*const result = await s\.supabase\.auth\.mfa\.challengeAndVerify/);
    assert.match(read('src/modules/platform/invitations/member-accept.ts'), /throttleSignIn\(ipHash, async \(\) => \{\s*const result = await probe\.auth\.signInWithPassword/);
  });
});
