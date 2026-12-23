/**
 * S-10: istemci IP adresi tek yardımcıdan okunur (src/lib/client-ip.ts) — öncelik, ayrıştırma ve kaynak denetimi.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT_IP_HEADERS, UNKNOWN_CLIENT_IP, clientIp, networkKey, parseClientIp } from '@/lib/client-ip';

const h = (obj) => new Headers(obj);

describe('clientIp: ayrıştırma', () => {
  test('tek IPv4 adresi', () => {
    assert.equal(clientIp(h({ 'x-forwarded-for': '203.0.113.7' })), '203.0.113.7');
  });
  test('boşluklu liste: ilk adres istemcidir', () => {
    assert.equal(clientIp(h({ 'x-forwarded-for': '  203.0.113.7 ,  10.0.0.1,198.51.100.2 ' })), '203.0.113.7');
  });
  test('IPv6 (yazım korunur), köşeli parantez ve bağlantı noktası', () => {
    assert.equal(clientIp(h({ 'x-forwarded-for': '2001:db8::1' })), '2001:db8::1');
    assert.equal(clientIp(h({ 'x-forwarded-for': '2001:DB8::A, 10.0.0.1' })), '2001:DB8::A');
    assert.equal(clientIp(h({ 'x-forwarded-for': '[2001:db8::1]:443' })), '2001:db8::1');
    assert.equal(clientIp(h({ 'x-forwarded-for': '203.0.113.7:5678' })), '203.0.113.7');
  });
  test('boş / çöp başlık sonraki kaynağa düşer', () => {
    for (const bad of ['', '   ', ',', ' , 203.0.113.9', 'unknown', 'abc', '<script>', '999.1.1.1', '1.2.3', '1.2.3.4.5', '::g', '[::1', 'x'.repeat(5000)]) {
      assert.equal(parseClientIp(bad), null, JSON.stringify(bad).slice(0, 40));
      assert.equal(clientIp(h({ 'x-forwarded-for': bad, 'x-real-ip': '198.51.100.4' })), '198.51.100.4', JSON.stringify(bad).slice(0, 40));
    }
    assert.equal(parseClientIp(null), null);
    assert.equal(parseClientIp(undefined), null);
  });
  test('yalnız x-real-ip', () => {
    assert.equal(clientIp(h({ 'x-real-ip': '198.51.100.4' })), '198.51.100.4');
  });
  test("hiçbiri yoksa (veya hepsi geçersizse) belgelenen yedek: 'unknown'", () => {
    assert.equal(UNKNOWN_CLIENT_IP, 'unknown');
    assert.equal(clientIp(h({})), 'unknown');
    assert.equal(clientIp(h({ 'x-vercel-forwarded-for': 'çöp', 'x-forwarded-for': '', 'x-real-ip': 'yok' })), 'unknown');
    assert.equal(clientIp({ get: () => null }), 'unknown');
  });
});

describe('clientIp: öncelik', () => {
  test('sıra: x-forwarded-for → x-real-ip → x-vercel-forwarded-for (belgede taklit koruması olan başlık önce)', () => {
    assert.deepEqual([...CLIENT_IP_HEADERS], ['x-forwarded-for', 'x-real-ip', 'x-vercel-forwarded-for']);
    const all = { 'x-vercel-forwarded-for': '192.0.2.1', 'x-forwarded-for': '192.0.2.2', 'x-real-ip': '192.0.2.3' };
    assert.equal(clientIp(h(all)), '192.0.2.2');
    // İstemci x-vercel-forwarded-for gönderse de Vercel'in yazdığı x-forwarded-for kazanır
    assert.equal(clientIp(h({ ...all, 'x-vercel-forwarded-for': '198.51.100.9' })), '192.0.2.2');
    assert.equal(clientIp(h({ ...all, 'x-forwarded-for': '' })), '192.0.2.3');
    assert.equal(clientIp(h({ 'x-vercel-forwarded-for': '192.0.2.1' })), '192.0.2.1');
    assert.equal(clientIp(h({ 'x-real-ip': '192.0.2.3' })), '192.0.2.3');
  });
  test('Vercel (üç başlık aynı) → eski getRequestFingerprint ile aynı IP', () => {
    const v = '203.0.113.50';
    const legacy = (x) => x.get('x-forwarded-for')?.split(',')[0]?.trim() || x.get('x-real-ip') || 'unknown';
    const req = h({ 'x-vercel-forwarded-for': v, 'x-forwarded-for': v, 'x-real-ip': v });
    assert.equal(clientIp(req), legacy(req));
  });
});

describe('networkKey: hız sınırı anahtarı', () => {
  test('IPv4 ve yedek değer aynen kalır (özetler değişmez)', () => {
    for (const ip of ['203.0.113.7', UNKNOWN_CLIENT_IP]) assert.equal(networkKey(ip), ip);
  });
  test('aynı IPv6 ağındaki (/64) adresler ve farklı yazımlar tek anahtardır', () => {
    const key = networkKey('2001:db8:1:2::1');
    for (const ip of ['2001:db8:1:2:ffff:1:2:3', '2001:DB8:0001:0002::A', '2001:db8:1:2:0:0:0:9', '2001:db8:1:2::192.0.2.1']) assert.equal(networkKey(ip), key, ip);
    for (const ip of ['2001:db8:1:3::1', '2001:db8::1', '2001:db8:1::2', '::1']) assert.notEqual(networkKey(ip), key, ip);
    assert.equal(networkKey('fe80::1%eth0'), networkKey('fe80::2'));
  });
  test('IPv4 eşlemeli IPv6 adresi IPv4 sayılır', () => {
    for (const ip of ['::ffff:203.0.113.7', '::FFFF:cb00:7107', '0:0:0:0:0:ffff:203.0.113.7']) assert.equal(networkKey(ip), '203.0.113.7', ip);
  });
});

describe('kaynak denetimi', () => {
  const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(?:[cm]?[jt]sx?)$/.test(name)) files.push(p);
    }
  };
  walk(SRC);

  test('src/ altında IP başlıklarını yalnız src/lib/client-ip.ts okur', () => {
    assert.ok(files.length > 50, 'kaynak dosyaları bulundu');
    const offenders = [];
    for (const f of files) {
      const rel = relative(SRC, f).split(sep).join('/');
      if (rel === 'lib/client-ip.ts') continue;
      const text = readFileSync(f, 'utf8');
      if (/['"`]x-(?:vercel-)?forwarded-for['"`]|['"`]x-real-ip['"`]/i.test(text)) offenders.push(rel);
    }
    assert.deepEqual(offenders, []);
  });
  test('IP özeti ağ anahtarından, günlük oturum özeti tam adresten üretilir', () => {
    const text = readFileSync(join(SRC, 'lib/request.ts'), 'utf8');
    assert.match(text, /const ipHash = .*\$\{salt\}:\$\{networkKey\(ip\)\}`/);
    assert.match(text, /const sessionHash = .*\$\{salt\}:\$\{ip\}:/);
  });
  test('getRequestFingerprint ve sunum ziyaretçi anahtarı yardımcıyı kullanır', () => {
    for (const rel of ['lib/request.ts', 'modules/presentations/server.ts']) {
      const text = readFileSync(join(SRC, rel), 'utf8');
      assert.match(text, /import \{ clientIp(?:, networkKey)? \} from '@\/lib\/client-ip';/, rel);
      assert.match(text, /const ip = clientIp\(h\);/, rel);
    }
  });
});
