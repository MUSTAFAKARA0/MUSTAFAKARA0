/**
 * S-11: /api/monitoring/client-error kimlik doğrulamasız kalır (herkese açık sayfalardaki hatalar da raporlanır) ama kötüye
 * kullanıma karşı sınırlanır: gövde baştan (Content-Length) ve okunurken bayt sınırıyla kesilir, alan uzunlukları sınırlı,
 * istek aynı kaynaktan gelmeli (Origin, yoksa Referer, yoksa Sec-Fetch-Site: same-origin), IP özeti başına dakikada 20 rapor.
 *   CE-01… kaynak denetimi, CE-10… gövde sınırı, CE-20… alan sınırları, CE-30… hız sınırı, CE-40… rota sırası
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLIENT_ERROR_MAX_BYTES,
  CLIENT_ERROR_RATE,
  clientErrorOriginAllowed,
  clientErrorSchema,
  createFixedWindowLimiter,
  readBodyLimited,
} from '@/modules/monitoring/client-error-guard';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const h = (o) => new Headers(o);

describe('kaynak denetimi', () => {
  test('CE-01 aynı kaynaktan Origin kabul; farklı alan adı, port ya da biçimsiz Origin ret', () => {
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', origin: 'https://ornekemlak.com' })), true);
    assert.equal(clientErrorOriginAllowed(h({ host: 'localhost:3000', origin: 'http://localhost:3000' })), true);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', origin: 'https://saldirgan.com' })), false);
    assert.equal(clientErrorOriginAllowed(h({ host: 'localhost:3000', origin: 'http://localhost:4000' })), false);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', origin: 'null' })), false);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', origin: 'https://ornekemlak.com.saldirgan.com' })), false);
  });
  test('CE-02 Origin yoksa Referer aynı kaynaktan olmalı', () => {
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', referer: 'https://ornekemlak.com/ilan/1?x=2' })), true);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', referer: 'https://saldirgan.com/ornekemlak.com' })), false);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', referer: 'bozuk' })), false);
  });
  test('CE-03 ikisi de yoksa yalnız Sec-Fetch-Site: same-origin; hiçbir işaret yoksa ret', () => {
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', 'sec-fetch-site': 'same-origin' })), true);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com' })), false);
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', 'sec-fetch-site': 'none' })), false);
  });
  test('CE-04 çapraz site her durumda ret; Host yoksa ret', () => {
    assert.equal(clientErrorOriginAllowed(h({ host: 'ornekemlak.com', origin: 'https://ornekemlak.com', 'sec-fetch-site': 'cross-site' })), false);
    assert.equal(clientErrorOriginAllowed(h({ origin: 'https://ornekemlak.com' })), false);
  });
});

const req = (body, headers = {}) => new Request('http://localhost/api/monitoring/client-error', { method: 'POST', body, headers });

describe('gövde sınırı', () => {
  test('CE-10 sınır içindeki gövde aynen okunur', async () => {
    const body = JSON.stringify({ message: 'çalışmadı' });
    assert.equal(await readBodyLimited(req(body), CLIENT_ERROR_MAX_BYTES), body);
  });
  test('CE-11 bildirilen Content-Length sınırı aşıyorsa gövde okunmadan ret', async () => {
    let pulled = 0;
    const stream = new ReadableStream(
      {
        pull(c) {
          pulled += 1;
          c.enqueue(new Uint8Array(10));
          c.close();
        },
      },
      { highWaterMark: 0 },
    );
    const r = new Request('http://localhost/x', {
      method: 'POST',
      body: stream,
      duplex: 'half',
      headers: { 'content-length': String(CLIENT_ERROR_MAX_BYTES + 1) },
    });
    assert.equal(await readBodyLimited(r, CLIENT_ERROR_MAX_BYTES), null);
    assert.equal(pulled, 0, 'akış hiç okunmadı');
  });
  test('CE-12 Content-Length yok / yalan: okuma bayt sınırında kesilir (bellek tüketimi yok)', async () => {
    let chunks = 0;
    const stream = new ReadableStream({
      pull(c) {
        chunks += 1;
        c.enqueue(new Uint8Array(4096).fill(65));
        if (chunks > 1000) c.close();
      },
    });
    const r = new Request('http://localhost/x', { method: 'POST', body: stream, duplex: 'half' });
    assert.equal(await readBodyLimited(r, CLIENT_ERROR_MAX_BYTES), null);
    assert.ok(chunks < 10, `sınırı aşınca okuma durur (okunan parça: ${chunks})`);
  });
  test('CE-13 çok baytlı karakterler bayt olarak sayılır', async () => {
    const body = 'ğ'.repeat(CLIENT_ERROR_MAX_BYTES / 2 + 1);
    assert.equal(await readBodyLimited(req(body), CLIENT_ERROR_MAX_BYTES), null);
  });
});

describe('alan sınırları', () => {
  test('CE-20 tarayıcının gönderdiği biçim kabul; uzun alanlar ve bilinmeyen kaynak ret', () => {
    const ok = { message: 'x', name: 'TypeError', stack: 'at a', digest: '123', path: '/ilan', source: 'window' };
    assert.equal(clientErrorSchema.safeParse(ok).success, true);
    for (const [k, n] of [
      ['message', 1001],
      ['name', 101],
      ['stack', 4001],
      ['digest', 101],
      ['path', 501],
    ]) {
      assert.equal(clientErrorSchema.safeParse({ ...ok, [k]: 'a'.repeat(n) }).success, false, k);
    }
    assert.equal(clientErrorSchema.safeParse({ ...ok, source: 'server' }).success, false);
    assert.equal(clientErrorSchema.safeParse({ message: 1 }).success, false);
  });
  test('CE-21 bilinmeyen alanlar rapora taşınmaz', () => {
    const parsed = clientErrorSchema.parse({ message: 'x', cookie: 'sb-access-token=abc' });
    assert.equal('cookie' in parsed, false);
  });
});

describe('hız sınırı', () => {
  test('CE-30 pencere başına izin verilen sayı; pencere dolunca yeniden açılır; anahtarlar bağımsız', () => {
    const limited = createFixedWindowLimiter({ max: 3, windowMs: 1000, maxKeys: 100 });
    assert.deepEqual(
      [1, 2, 3, 4].map(() => limited('a', 0)),
      [false, false, false, true],
    );
    assert.equal(limited('b', 10), false);
    assert.equal(limited('a', 1001), false);
  });
  test('CE-31 anahtar tablosu sınırsız büyümez', () => {
    const limited = createFixedWindowLimiter({ max: 1, windowMs: 60_000, maxKeys: 10 });
    for (let i = 0; i < 1000; i += 1) limited(`k${i}`, 0);
    assert.ok(limited.size() <= 11);
  });
  test('CE-33 farklı anahtar seli mevcut sayacı sıfırlamaz; tablo canlı kayıtla doluysa yeni anahtar reddedilir', () => {
    const limited = createFixedWindowLimiter({ max: 1, windowMs: 60_000, maxKeys: 10 });
    assert.equal(limited('kurban', 0), false);
    assert.equal(limited('kurban', 1), true);
    for (let i = 0; i < 1000; i += 1) limited(`sel${i}`, 2);
    assert.equal(limited('kurban', 3), true, 'sel sayacı sıfırlamamalı');
    assert.equal(limited('yeni', 4), true, 'tablo doluyken yeni anahtar sınırlı');
    assert.equal(limited('yeni', 60_010), false, 'pencere dolunca süresi geçen kayıtlar atılır');
  });
  test('CE-34 Türkçe ve kaçışlı alanlarla en büyük gerçek rapor gövde sınırına sığar', () => {
    // İstemci (src/modules/monitoring/client.ts) alanları karakterle keser: message 1000, name 100, stack 4000, path 500
    const big = JSON.stringify({ message: 'ğ'.repeat(1000), name: 'ş'.repeat(100), stack: 'ç'.repeat(4000), path: '/ö'.repeat(250), digest: 'x'.repeat(64) });
    assert.ok(Buffer.byteLength(big) <= CLIENT_ERROR_MAX_BYTES, `gövde ${Buffer.byteLength(big)} bayt`);
  });
  test('CE-32 üretim sınırı: IP özeti başına dakikada 20', () => {
    assert.deepEqual(CLIENT_ERROR_RATE, { max: 20, windowMs: 60_000, maxKeys: 5000 });
  });
});

describe('rota (src/app/api/monitoring/client-error/route.ts)', () => {
  const route = read('src/app/api/monitoring/client-error/route.ts');
  test('CE-40 sıra: kaynak → hız sınırı → sınırlı gövde → şema → rapor; kimlik doğrulama yok', () => {
    const order = [
      'clientErrorOriginAllowed(request.headers)',
      'limited(ipHash)',
      'readBodyLimited(request, CLIENT_ERROR_MAX_BYTES)',
      'clientErrorSchema.safeParse',
      'reportError(',
    ];
    const idx = order.map((s) => route.indexOf(s));
    assert.ok(
      idx.every((i) => i >= 0),
      `eksik: ${order[idx.indexOf(-1)]}`,
    );
    assert.deepEqual(
      [...idx].sort((a, b) => a - b),
      idx,
    );
    assert.doesNotMatch(route, /request\.text\(\)|request\.json\(\)/, 'gövde sınırsız okunmaz');
    assert.doesNotMatch(route, /getSessionUser|requirePermission|requireSession/);
  });
});
