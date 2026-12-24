/**
 * Ofis kısa adı aynı zamanda alt alan adıdır: platforma ve DNS'e ait adlar yeni ofise verilmez (src/modules/platform/org-schema.ts).
 * Çalıştırma: npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orgSchema, RESERVED_SLUGS } from '@/modules/platform/org-schema';

const input = (slug) => ({ name: 'Örnek Emlak', slug, prefix: 'ORN', plan: 'starter', owner_email: 'sahip@example.test', owner_name: 'Örnek Sahip' });
const MESSAGE = 'Bu kısa ad sistem tarafından kullanılıyor.';

test('AYR-01 platform, hizmet ve e-posta DNS adları reddedilir', () => {
  for (const name of ['www', 'mail', 'send', 'smtp', 'api', 'admin', 'panel', 'platform', 'app', 'karay', 'karays', 'destek', 'support', 'status', 'demo', 'test', 'rsend', 'resend']) {
    assert.ok(RESERVED_SLUGS.has(name), name);
    const r = orgSchema.safeParse(input(name));
    assert.equal(r.success, false, name);
    assert.deepEqual(r.error.issues.map((i) => [i.path.join('.'), i.message]), [['slug', MESSAGE]], name);
  }
});

test('AYR-02 yazım farkı (büyük harf, boşluk, Türkçe harf) kuralı aşmaz', () => {
  for (const name of ['KARAYS', ' Destek ', 'www.', 'Demo!', 'TEST']) assert.equal(orgSchema.safeParse(input(name)).success, false, name);
});

test('AYR-03 ayrılmış adı yalnız içeren ofis adları kabul edilir', () => {
  for (const name of ['karaysehir-emlak', 'demo-emlak', 'testere-emlak', 'mailoglu', 'elvankent']) assert.equal(orgSchema.parse(input(name)).slug, name);
});

test('AYR-04 site oluşturma sihirbazı aynı listeyi ilk adımda denetler', () => {
  const wizard = readFileSync(new URL('../../src/components/platform/site-wizard/site-wizard.tsx', import.meta.url), 'utf8');
  assert.match(wizard, /RESERVED_SLUGS\.has\(account\.slug\)\) next\.slug = /);
});
