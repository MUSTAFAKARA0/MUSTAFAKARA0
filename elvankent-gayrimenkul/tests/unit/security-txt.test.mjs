/**
 * Güvenlik bildirim dosyası (RFC 9116): public/.well-known/security.txt
 *
 *  GB-01  zorunlu alanlar: yayındaki iletişim adresi ve geçerli bitiş tarihi (dosyanın son değiştiği andan en çok bir yıl sonra)
 *  GB-02  proxy dosyayı her alan adında site sayfasına çevirmeden geçirir; benzer adres geçmez
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { KARAYS_COMPANY } from '../../src/modules/karay/legal.ts';

// Gerçek src/proxy.ts'i yüklemek için uzantısız 'next/server' ESM'de next/server.js'e eşlenir (karay-dizinleme.test.mjs'deki gibi)
register('data:text/javascript,' + encodeURIComponent("export async function resolve(s, c, n) { return n(/^next\\/(server|headers|cache)$/.test(s) ? s + '.js' : s, c); }"), import.meta.url);
const { NextRequest } = await import('next/server.js');
const { proxy } = await import('../../src/proxy.ts');

const text = readFileSync(new URL('../../public/.well-known/security.txt', import.meta.url), 'utf8');
const field = (name) => [...text.matchAll(new RegExp(`^${name}: (.+)$`, 'gm'))].map((m) => m[1]);

describe('güvenlik bildirim dosyası', () => {
  test('GB-01 alanlar', () => {
    assert.deepEqual(field('Contact'), [`mailto:${KARAYS_COMPANY.eposta}`]);
    assert.equal(field('Expires').length, 1);
    assert.match(field('Expires')[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    const expires = Date.parse(field('Expires')[0]);
    assert.ok(expires > Date.parse('2026-12-30T00:00:00Z') && expires - Date.now() <= 366 * 86_400_000);
    for (const line of text.trim().split('\n')) assert.match(line, /^(#|(Contact|Expires|Preferred-Languages): )/);
  });

  test('GB-02 proxy', async () => {
    const go = async (path) => {
      const url = `http://ofis.example.test${path}`;
      return proxy(new NextRequest(url, { headers: { host: 'ofis.example.test' } }));
    };
    const file = await go('/.well-known/security.txt');
    assert.equal(file.headers.get('x-middleware-next'), '1');
    assert.equal(file.headers.get('x-middleware-rewrite'), null);
    assert.match((await go('/.well-known/security.txt/x')).headers.get('x-middleware-rewrite') ?? '', /\/t\//);
  });
});
