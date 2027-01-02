/**
 * MK-xx · Müşteri kartı kaydı ve yinelenen müşteri denetimi (src/app/actions/admin-crm.ts): eylem gerçekten çalıştırılır,
 * ağ sahtedir (tests/support/eylem-ortami.mjs).
 * Çalıştırma: npm run test:unit
 */
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { eylemOrtami, ORG, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const e = await import('@/app/actions/admin-crm');

const M = uuid(10);
const KART = { full_name: 'Deneme Müşteri', phone: '0532 000 00 00', email: null, notes: null };
const cagri = (yontem) => ortam.ag.calls.filter((c) => c.method === yontem && c.table === 'customers');

beforeEach(() => {
  ortam.sifirla({ izinler: ['leads.create', 'leads.update'] });
  ortam.cevap['GET crm_settings'] = [{ agent_scope: 'own' }];
});

test('MK-01 kişisel bilgileri silinmiş karta kayıt yazılmaz: istek koşulludur ve eşleşme yoksa başarı dönmez', async () => {
  ortam.cevap['GET customers'] = [{ id: M, organization_id: ORG }];
  ortam.cevap['PATCH customers'] = [];
  const r = await e.saveCustomer(M, KART);
  assert.equal(cagri('PATCH')[0].params.get('anonymized_at'), 'is.null');
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.code, 'conflict');
  assert.deepEqual(ortam.tazelenen, []);
});

test('MK-02 olağan kart kaydı başarı döner', async () => {
  ortam.cevap['GET customers'] = [{ id: M, organization_id: ORG }];
  ortam.cevap['PATCH customers'] = [{ id: M }];
  const r = await e.saveCustomer(M, KART);
  assert.equal(r.ok, true, JSON.stringify(r));
});

test('MK-04 müşteri yönetimi paketi kurulu olmayan şemada kayıt koşulsuz çalışır', async () => {
  ortam.cevap['GET crm_settings'] = { status: 404, body: { code: 'PGRST205', message: 'yok', details: null, hint: null } };
  ortam.cevap['GET customers'] = [{ id: M, organization_id: ORG }];
  ortam.cevap['PATCH customers'] = [{ id: M }];
  const r = await e.saveCustomer(M, KART);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(cagri('PATCH')[0].params.has('anonymized_at'), false);
});

test('MK-03 aynı telefonda birden çok kart varsa yeni müşteri yine "kayıtlı" diye reddedilir', async () => {
  // Gerçek sunucu gibi: tek nesne istenir ve birden çok satır eşleşirse 406 PGRST116
  ortam.cevap['GET customers'] = ({ params }) =>
    params.get('limit') === '1' ? [{ id: M }] : { status: 406, body: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 2 rows', hint: null } };
  const r = await e.saveCustomer(null, KART);
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.code, 'duplicate');
  assert.equal(cagri('POST').length, 0);
});
