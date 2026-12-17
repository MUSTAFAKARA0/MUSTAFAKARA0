/**
 * S-9: şifre sıfırlama / davet bağlantılarının kök adresi. Üretimde (VERCEL_ENV=production ya da SITE_ENV=production)
 * istekteki Host bir IP, localhost ya da *.vercel.app önizleme adresiyse bağlantı o adrese ÜRETİLMEZ; yalnız ortamda tanımlı
 * kanonik adresler ve veritabanında kayıtlı kiracı alan adları kullanılır. Geliştirme / önizleme davranışı değişmez.
 *   EO-01… ortam algısı, EO-10… üretim kararları, EO-20… geliştirme kararları, EO-30… kanonik adres denetimi, EO-40… kaynak
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canonicalSiteUrlProblem, emailLinkHostDecision, isProductionDeployment } from '@/platform/tenant/host';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const karay = { karayHosts: ['karays.com.tr', 'localhost'], platformRootDomain: 'karays.app' };
const defaultHosts = ['ornekemlak.com', 'www.ornekemlak.com'];
const prod = (raw) => emailLinkHostDecision(raw, { production: true, karay, defaultHosts });
const dev = (raw) => emailLinkHostDecision(raw, { production: false, karay, defaultHosts });

describe('ortam', () => {
  test('EO-01 üretim: VERCEL_ENV=production ya da SITE_ENV=production', () => {
    assert.equal(isProductionDeployment({ VERCEL_ENV: 'production' }), true);
    assert.equal(isProductionDeployment({ SITE_ENV: 'production' }), true);
    assert.equal(isProductionDeployment({ SITE_ENV: 'Production' }), true);
    assert.equal(isProductionDeployment({ VERCEL_ENV: 'preview' }), false);
    assert.equal(isProductionDeployment({ SITE_ENV: 'demo' }), false);
    assert.equal(isProductionDeployment({}), false);
    // Vercel dışı kurulum: ortam etiketi yoksa NODE_ENV=production üretim sayılır (kapalı başarısızlık)
    assert.equal(isProductionDeployment({ NODE_ENV: 'production' }), true);
    assert.equal(isProductionDeployment({ NODE_ENV: 'production', SITE_ENV: 'demo' }), false);
    assert.equal(isProductionDeployment({ NODE_ENV: 'production', VERCEL_ENV: 'preview' }), false);
    assert.equal(isProductionDeployment({ NODE_ENV: 'development' }), false);
  });
});

describe('üretim', () => {
  test('EO-10 IP, localhost ve *.vercel.app ASLA bağlantı kökü olmaz (kanonik adrese düşülür)', () => {
    for (const raw of [
      '127.0.0.1',
      '10.0.0.5:3000',
      '203.0.113.9',
      '[::1]:3000',
      'localhost',
      'localhost:3000',
      'app.localhost',
      'elvankent-git-main-ekip.vercel.app',
      'saldirgan.vercel.app',
    ]) {
      assert.deepEqual(prod(raw), { kind: 'fallback' }, raw);
    }
  });
  test('EO-11 KARAY_HOSTS içinde localhost olsa da üretimde güvenilmez; gerçek KARAY alan adı güvenilir', () => {
    assert.deepEqual(prod('localhost'), { kind: 'fallback' });
    assert.deepEqual(prod('karays.com.tr'), { kind: 'origin', origin: 'https://karays.com.tr' });
  });
  test('EO-12 ortamda tanımlı kök / varsayılan alan adları https ile güvenilir', () => {
    assert.deepEqual(prod('karays.app'), { kind: 'origin', origin: 'https://karays.app' });
    assert.deepEqual(prod('www.karays.app'), { kind: 'origin', origin: 'https://www.karays.app' });
    assert.deepEqual(prod('ornekemlak.com'), { kind: 'origin', origin: 'https://ornekemlak.com' });
    assert.deepEqual(prod('WWW.ornekemlak.com:443'), { kind: 'origin', origin: 'https://www.ornekemlak.com' });
  });
  test('EO-13 diğer alan adları (özel alan adı, {slug}.{kök}) yalnız veritabanında kiracıya çözülürse kullanılır', () => {
    assert.deepEqual(prod('ofis.karays.app'), { kind: 'lookup', host: 'ofis.karays.app' });
    assert.deepEqual(prod('kiraci-emlak.com'), { kind: 'lookup', host: 'kiraci-emlak.com' });
  });
  test('EO-14 boş ya da biçimsiz Host → kanonik adres', () => {
    for (const raw of ['', '   ', 'evil.com/path', 'evil.com@x', 'a b.com', 'evil.com\r\nx: y'])
      assert.deepEqual(prod(raw), { kind: 'fallback' }, JSON.stringify(raw));
  });
});

describe('geliştirme / önizleme (davranış değişmez)', () => {
  test('EO-20 localhost ve IP http, *.vercel.app https ile kullanılır (port korunur)', () => {
    assert.deepEqual(dev('localhost:3000'), { kind: 'origin', origin: 'http://localhost:3000' });
    assert.deepEqual(dev('127.0.0.1:3000'), { kind: 'origin', origin: 'http://127.0.0.1:3000' });
    assert.deepEqual(dev('[::1]:3000'), { kind: 'origin', origin: 'http://[::1]:3000' });
    assert.deepEqual(dev('pr-12-ekip.vercel.app'), { kind: 'origin', origin: 'https://pr-12-ekip.vercel.app' });
  });
  test('EO-21 tanımlı alan adları ve kiracı araması geliştirmede de aynı', () => {
    assert.deepEqual(dev('karays.com.tr'), { kind: 'origin', origin: 'https://karays.com.tr' });
    assert.deepEqual(dev('kiraci-emlak.com'), { kind: 'lookup', host: 'kiraci-emlak.com' });
  });
});

describe('kanonik adres (NEXT_PUBLIC_SITE_URL)', () => {
  test('EO-30 üretimde localhost / IP / önizleme / http kanonik adres yapılandırma hatasıdır', () => {
    assert.equal(canonicalSiteUrlProblem('http://localhost:3000', true), 'dev_or_preview');
    assert.equal(canonicalSiteUrlProblem('https://192.168.1.10', true), 'dev_or_preview');
    assert.equal(canonicalSiteUrlProblem('https://x.vercel.app', true), 'dev_or_preview');
    assert.equal(canonicalSiteUrlProblem('http://ornekemlak.com', true), 'insecure');
    assert.equal(canonicalSiteUrlProblem('bozuk', true), 'invalid');
    assert.equal(canonicalSiteUrlProblem('https://ornekemlak.com', true), null);
  });
  test('EO-31 geliştirmede kanonik adres denetlenmez', () => {
    assert.equal(canonicalSiteUrlProblem('http://localhost:3000', false), null);
  });
});

describe('kaynak (src/platform/tenant/tenant.ts)', () => {
  const t = read('src/platform/tenant/tenant.ts');
  const body = t.slice(t.indexOf('export async function trustedRequestOrigin'));
  const fn = body.slice(0, body.indexOf('\n}\n'));
  test('EO-40 trustedRequestOrigin kararı saf fonksiyona bırakır; üretim bilgisi ortamdan gelir', () => {
    assert.match(fn, /isProductionDeployment\(process\.env\)/);
    assert.match(
      fn,
      /emailLinkHostDecision\(raw, \{ production, karay: karayHostConfigFromEnv\(process\.env\), defaultHosts: tenantHostConfig\(\)\.defaultHosts \}\)/,
    );
    assert.match(fn, /canonicalSiteUrlProblem\(fallback, production\)/);
    // Eski doğrudan dal (üretimde de IP / önizleme Host'una güvenen) kalmadı
    assert.doesNotMatch(fn, /isDevOrPreviewHost\(host\)/);
    assert.doesNotMatch(fn, /x-forwarded/i);
  });
});
