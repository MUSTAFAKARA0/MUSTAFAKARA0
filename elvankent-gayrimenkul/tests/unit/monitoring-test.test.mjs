/**
 * P1-D: hata bildirimi testi (sendMonitoringTest + runMonitoringTest). Ağ çağrısı sahte fetch ile; gerçek Sentry'ye gidilmez.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sendMonitoringTest } from '@/modules/monitoring/report';

const realFetch = globalThis.fetch;
const env = { ...process.env };
afterEach(() => {
  globalThis.fetch = realFetch;
  process.env = { ...env };
});

describe('sendMonitoringTest', () => {
  test('hedef tanımlı değilse "tanımlı değil", ağ çağrısı yok', async () => {
    delete process.env.SENTRY_DSN;
    delete process.env.ERROR_WEBHOOK_URL;
    let called = 0;
    globalThis.fetch = async () => (called++, new Response(null, { status: 200 }));
    assert.deepEqual(await sendMonitoringTest(), [
      { target: 'sentry', status: 'not_configured' },
      { target: 'webhook', status: 'not_configured' },
    ]);
    assert.equal(called, 0);
  });
  test('Sentry envelope uç noktasına sahte olay; sonuç hedef başına; adres/anahtar sonuçta yok', async () => {
    process.env.SENTRY_DSN = 'https://publickey123@o1.ingest.de.sentry.io/4500';
    delete process.env.ERROR_WEBHOOK_URL;
    const calls = [];
    globalThis.fetch = async (url, init) => (calls.push({ url: String(url), init }), new Response(null, { status: 200 }));
    const res = await sendMonitoringTest();
    assert.deepEqual(res, [{ target: 'sentry', status: 'ok' }, { target: 'webhook', status: 'not_configured' }]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://o1.ingest.de.sentry.io/api/4500/envelope/');
    assert.match(calls[0].init.body, /KaraysMonitoringTest/);
    assert.match(calls[0].init.body, /gerçek hata değil/);
    assert.doesNotMatch(JSON.stringify(res), /publickey123|sentry\.io/);
  });
  test('ulaşmazsa yalnız HTTP kodu döner; DSN bozuksa "DSN çözülemedi"', async () => {
    process.env.SENTRY_DSN = 'https://k@o1.ingest.sentry.io/1';
    process.env.ERROR_WEBHOOK_URL = 'https://hooks.example.test/x';
    globalThis.fetch = async (url) => new Response(null, { status: String(url).includes('sentry') ? 403 : 500 });
    assert.deepEqual(await sendMonitoringTest(), [
      { target: 'sentry', status: 'failed', detail: 'HTTP 403' },
      { target: 'webhook', status: 'failed', detail: 'HTTP 500' },
    ]);
    process.env.SENTRY_DSN = 'bozuk';
    delete process.env.ERROR_WEBHOOK_URL;
    assert.deepEqual((await sendMonitoringTest())[0], { target: 'sentry', status: 'failed', detail: 'DSN çözülemedi' });
  });
});

describe('runMonitoringTest sunucu eylemi', () => {
  const src = readFileSync(new URL('../../src/app/actions/platform-monitoring.ts', import.meta.url), 'utf8');
  test('yalnız süper admin (MFA dahil requireSuperAdmin), dakikada bir, denetim kaydı', () => {
    assert.match(src, /^'use server';/);
    assert.match(src, /const session = await requireSuperAdmin\(\);/);
    assert.match(src, /Date\.now\(\) - lastRun < 60_000/);
    assert.match(src, /action: 'monitoring\.test'/);
  });
});
