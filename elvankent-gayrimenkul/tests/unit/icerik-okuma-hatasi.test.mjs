// Ofisin sayfası okunamazsa yerine hazır şablon metin gösterilmez; kayıt gerçekten yoksa şablon gösterilir.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const { getContentPage } = await import('@/modules/content/queries');
const { defaultSettings } = await import('@/platform/tenant/default-settings');
const TENANT = { id: uuid(1), name: 'Deneme Ofisi', settings: defaultSettings(uuid(1), 'Deneme Ofisi'), siteOnlyConfirmed: false };

async function read(key, answer) {
  const original = globalThis.fetch;
  globalThis.fetch = postgrestFake(answer).fetch;
  try {
    return await getContentPage(TENANT, key);
  } finally {
    globalThis.fetch = original;
  }
}

test('okuma hatası: yasal sayfa ve hakkımızda şablona düşmez, hata verir', async () => {
  for (const key of ['kvkk', 'about']) await assert.rejects(read(key, () => ({ status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout' } })), /Sayfa metni yüklenemedi/, key);
});

test('kayıt yoksa şablon; kayıt varsa ofisin metni', async () => {
  assert.equal((await read('kvkk', () => [])).isTemplate, true);
  const page = await read('kvkk', () => [{ title: 'KVKK', body: 'Ofisin kendi metni.', seo_title: null, seo_description: null, updated_at: '2026-12-01T00:00:00Z', legal_reviewed: true }]);
  assert.equal(page.isTemplate, false);
  assert.match(page.body, /Ofisin kendi metni/);
});
