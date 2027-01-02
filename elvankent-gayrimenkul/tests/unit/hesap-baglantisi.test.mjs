/** HBU · Hesap bağlantısı: etiket hesabı ve kodu birlikte doğrular, bağlantı sayfaları ölçüme gitmez. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.APP_SIGNING_SECRET = 'x'.repeat(40);
const { accountLinkMatches, accountLinkSuffix, accountLinkTag } = await import('@/platform/auth/account-link');

test('HBU-01 etiket yalnız kendi hesabı ve kendi koduyla eşleşir', () => {
  const tag = accountLinkTag('hesap-1', 'kod-1');
  assert.ok(accountLinkMatches(tag, 'hesap-1', 'kod-1'));
  for (const args of [[tag, 'hesap-2', 'kod-1'], [tag, 'hesap-1', 'kod-2'], [tag, 'hesap-1', null], [null, 'hesap-1', 'kod-1'], ['', 'hesap-1', 'kod-1'], [`${tag}a`, 'hesap-1', 'kod-1']]) assert.equal(accountLinkMatches(...args), false);
  assert.equal(accountLinkSuffix('hesap-1', 'kod-1'), `&hesap=${tag}`);
  assert.equal(accountLinkSuffix(undefined, 'kod-1'), '');
});

test('HBU-02 bağlantı sayfaları ziyaret ölçümüne gitmez', async () => {
  const src = readFileSync(new URL('../../src/components/common/vercel-insights.tsx', import.meta.url), 'utf8');
  assert.match(src, /if \(isAccountLinkUrl\(\(event as \{ url\?: unknown \} \| null\)\?\.url\)\) return null;/);
  const { isAccountLinkUrl } = await import('@/lib/account-link-url');
  for (const u of ['https://ornek.test/admin/auth/onay?token_hash=a', '/admin/auth/callback?code=a']) assert.equal(isAccountLinkUrl(u), true, u);
  for (const u of ['https://ornek.test/ilanlar', '/admin/giris', undefined]) assert.equal(isAccountLinkUrl(u), false, String(u));
});
