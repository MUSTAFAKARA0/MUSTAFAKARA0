/**
 * Elle dönem uzatmanın türü ("ücretsiz" / "havaleyle ödendi"): zorunlu seçim, kaydın yeri, geçmişteki etiket.
 * Veritabanı: tests/security/extension-type.test.mjs · ekran: tests/e2e/billing-pages.spec.ts PAY-1, PAY-4 · silme: tests/security/ofis-teslim.test.mjs
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyExtension } from '@/modules/billing/extension-apply';
import { fillExtensionTypes } from '@/modules/billing/extension-types-read';
import { EXTENSION_TYPES, extensionTypeNotice, parseExtensionType } from '@/modules/billing/manual-extension';
import { eventLabel } from '@/modules/billing/payment-admin';
import { extensionTypeAvailable } from '@/modules/billing/rpc-probe';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ORG = '11111111-1111-4111-8111-111111111111';
const END = '2027-04-01T20:59:59.000Z';
const APPLIED = { result: 'applied', event_id: 'manual-ext-1', period_end: END, status: 'active' };
const GIRDI = { orgId: ORG, periodEnd: END, type: 'free', note: null };

/** Fonksiyon adına göre yanıt veren istemci; çağrılar sırasıyla tutulur */
function istemci(yanit) {
  const calls = [];
  return { calls, rpc: async (fn, args) => (calls.push([fn, args]), yanit[fn]) };
}

describe('UT-U seçim zorunlu', () => {
  test('UT-U1 yalnız iki değer kabul edilir; seçilmemiş ya da tanınmayan değer null', () => {
    assert.deepEqual([...EXTENSION_TYPES], ['free', 'bank_transfer']);
    for (const v of EXTENSION_TYPES) assert.equal(parseExtensionType(v), v);
    for (const v of [undefined, null, '', ' free', 'FREE', 'cash', 0, true, ['free'], { toString: () => 'free' }]) assert.equal(parseExtensionType(v), null, String(v));
  });

  test('UT-U2 eylem türü uzatmadan önce denetler; formda önceden seçili tür yok', () => {
    const actions = read('src/app/actions/billing.ts');
    const body = actions.slice(actions.indexOf('export async function extendSubscription'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    assert.ok(fn.indexOf('parseExtensionType(') > 0 && fn.indexOf('parseExtensionType(') < fn.indexOf('applyExtension('), 'tür denetimi önce');
    assert.match(fn, /extension_type_required/);
    assert.match(fn, /logSecurityEventStrict\(\{ orgId, action: 'subscription\.extension_type', actorId: session\.user\.id,/);
    assert.match(read('src/components/platform/extension-form.tsx'), /useState<ExtensionType \| null>\(null\)/);
  });
});

describe('UT-U türün yazıldığı yer', () => {
  test('UT-U3 yeni fonksiyon varsa tür satıra yazılır; işlem kaydını veritabanı yazar', async () => {
    const c = istemci({ platform_extend_subscription_typed: { data: { ...APPLIED, extension_type: 'bank_transfer' }, error: null } });
    const kayit = [];
    const r = await applyExtension(c, async (e) => (kayit.push(e), true), { ...GIRDI, type: 'bank_transfer', note: 'dekont' });
    assert.equal(r.saved, 'row');
    assert.deepEqual(c.calls, [['platform_extend_subscription_typed', { p_org: ORG, p_period_end: END, p_type: 'bank_transfer', p_note: 'dekont' }]]);
    assert.deepEqual(kayit, []);
  });

  test('UT-U4 yeni fonksiyon yoksa uzatma eski yoldan yapılır, tür olay kimliğiyle işlem kaydına yazılır', async () => {
    const c = istemci({ platform_extend_subscription_typed: { data: null, error: { code: 'PGRST202' } }, platform_extend_subscription: { data: APPLIED, error: null } });
    const kayit = [];
    const r = await applyExtension(c, async (e) => (kayit.push(e), true), GIRDI);
    assert.equal(r.saved, 'audit');
    assert.deepEqual(c.calls.map((x) => x[0]), ['platform_extend_subscription_typed', 'platform_extend_subscription']);
    assert.deepEqual(kayit, [{ event_id: 'manual-ext-1', extension_type: 'free' }]);
  });

  test('UT-U5 işlem kaydı yazılamazsa bir kez daha denenir; yine olmazsa sonuç "none" ve ileti açıkça söyler', async () => {
    const yanit = { platform_extend_subscription_typed: { data: null, error: { code: 'PGRST202' } }, platform_extend_subscription: { data: APPLIED, error: null } };
    let n = 0;
    assert.equal((await applyExtension(istemci(yanit), async () => ++n === 2, GIRDI)).saved, 'audit');
    n = 0;
    const r = await applyExtension(istemci(yanit), async () => (n++, false), GIRDI);
    assert.equal(r.saved, 'none');
    assert.equal(n, 2);
    assert.match(extensionTypeNotice('free', 'none'), /KAYDEDİLEMEDİ/);
    assert.match(extensionTypeNotice('free', 'none'), /Ücretsiz/);
    assert.match(extensionTypeNotice('bank_transfer', 'audit'), /Havaleyle ödendi.*işlem kaydına/);
    assert.equal(extensionTypeNotice('bank_transfer', 'row'), null);
  });

  test('UT-U6 uzatma uygulanmadıysa ya da hata varsa tür kaydı yazılmaz; başka hatada eski yola düşülmez', async () => {
    const yok = { data: null, error: { code: 'PGRST202' } };
    for (const eski of [{ data: { result: 'org_not_active' }, error: null }, { data: null, error: { code: '22023', message: 'not_forward' } }, { data: { result: 'applied' }, error: null }]) {
      const kayit = [];
      const r = await applyExtension(istemci({ platform_extend_subscription_typed: yok, platform_extend_subscription: eski }), async (e) => (kayit.push(e), true), GIRDI);
      // Olay kimliği gelmeden tür bağlanamaz: uygulanmış uzatmada bu "none"dır
      assert.equal(r.saved, eski.data?.result === 'applied' ? 'none' : null);
      assert.deepEqual(kayit, []);
    }
    const c = istemci({ platform_extend_subscription_typed: { data: null, error: { code: '42501', message: 'forbidden' } } });
    const r = await applyExtension(c, async () => true, GIRDI);
    assert.equal(r.error.message, 'forbidden');
    assert.equal(c.calls.length, 1);
  });

  test('UT-U7 yoklama salt okunur (GET) ve geçersiz türle yapılır', async () => {
    const seen = [];
    const client = (code) => ({ rpc: async (...a) => (seen.push(a), { error: { code } }) });
    assert.equal(await extensionTypeAvailable(client('PGRST202')), false);
    assert.equal(await extensionTypeAvailable(client('42501')), true);
    const [fn, args, options] = seen[0];
    assert.equal(fn, 'platform_extend_subscription_typed');
    assert.equal(parseExtensionType(args.p_type), null);
    assert.deepEqual(options, { get: true });
  });
});

describe('UT-U ödeme geçmişi', () => {
  const ext = { kind: 'payment_succeeded', status: 'succeeded', provider: 'manual', provider_event_id: 'manual-ext-1', organization_id: ORG };
  test('UT-U8 tür etiketi; türü seçilmemiş eski uzatma için iddia yok', () => {
    assert.deepEqual(eventLabel({ ...ext, extension_type: 'free' }), { label: 'Ücretsiz uzatma', tone: 'info' });
    assert.deepEqual(eventLabel({ ...ext, extension_type: 'bank_transfer' }), { label: 'Havaleyle ödendi', tone: 'success' });
    for (const t of [null, undefined, 'baska']) assert.equal(eventLabel({ ...ext, extension_type: t }).label, 'Dönem uzatıldı');
  });

  test('UT-U9 satırda tür yoksa işlem kaydından okunur; çelişen, başka ofisin ya da tanınmayan kayıt kullanılmaz', async () => {
    const sorgular = [];
    const db = (data) => ({
      from: (t) => {
        const q = { select: () => q, eq: (...a) => (sorgular.push([t, ...a]), q), in: (...a) => (sorgular.push([t, ...a]), q), order: () => q, limit: async () => ({ data, error: null }) };
        return q;
      },
    });
    const kayit = (event_id, extension_type, organization_id = ORG) => ({ organization_id, metadata: { event_id, extension_type } });
    const satir = (n, tur) => ({ ...ext, provider_event_id: `manual-ext-${n}`, ...(tur ? { extension_type: tur } : {}) });
    const out = await fillExtensionTypes(
      db([kayit('manual-ext-1', 'free'), kayit('manual-ext-2', 'free', 'baska'), kayit('manual-ext-3', 'free'), kayit('manual-ext-3', 'bank_transfer'), kayit('manual-ext-4', 'x'), kayit('manual-ext-5', 'free')]),
      [satir(1), satir(2), satir(3), satir(4), satir(5, 'bank_transfer'), { ...ext, provider: 'iyzico', provider_event_id: 'manual-ext-1' }],
    );
    assert.deepEqual(out.map((r) => r.extension_type), ['free', null, null, null, 'bank_transfer', null]);
    assert.ok(sorgular.some((s) => s[0] === 'audit_logs' && s[1] === 'action' && s[2] === 'subscription.extension_type'));
    // Bütün uzatmaların türü satırdaysa işlem kaydı okunmaz
    sorgular.length = 0;
    await fillExtensionTypes(db([]), [satir(5, 'free')]);
    assert.deepEqual(sorgular, []);
  });
});
