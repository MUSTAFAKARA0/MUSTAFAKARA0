/**
 * OSA-05 · Sabah özeti rotası: bağlantı özetin ait olduğu ofisin panel adresidir; adres okunamazsa e-posta GÖNDERİLMEZ.
 * Gerçek GET işleyicisi çağrılır; yalnız dış bağımlılıklar (Supabase, kiracı çözümü, e-posta, hata bildirimi) sahtedir.
 * Panel adresleri gerçek tenantBaseUrls ile, KARAY_HOSTS tanımlı (canlıdaki yapılandırma) varsayılarak türetilir.
 */
import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { tenantBaseUrls } from '@/platform/tenant/host';

const STUBS = {
  '@/lib/supabase/server': 'export const createServiceClient = () => globalThis.__digest.service;',
  '@/platform/tenant/tenant': 'export const getTenant = (slug) => globalThis.__digest.getTenant(slug);',
  '@/modules/notifications/email': 'export const sendEmail = (m) => globalThis.__digest.sendEmail(m);',
  '@/modules/monitoring/report': 'export const reportError = async () => {};',
};
register(
  'data:text/javascript,' +
    encodeURIComponent(`const S = ${JSON.stringify(STUBS)};
export async function resolve(s, c, n) {
  if (S[s]) return { url: 'data:text/javascript,' + encodeURIComponent(S[s]), shortCircuit: true };
  return n(/^next\\/[a-z]+$/.test(s) ? s + '.js' : s, c);
}`),
);
process.env.CRON_SECRET = 'birim-test-sirri';
process.env.MORNING_DIGEST_ENABLED = '1';
const { GET } = await import('@/app/api/cron/morning-digest/route');

const DEFAULT_SITE = 'https://varsayilan-musteri.example';
const root = (input) => ({ panelBaseUrl: tenantBaseUrls({ siteUrl: DEFAULT_SITE, karayHosts: ['karay.example'], isDefault: false, ...input }).panelBaseUrl });
const ORGS = {
  'org-adresli': { slug: 'adresli', tenant: root({ slug: 'adresli', primaryDomain: 'ofis-a.example' }) },
  'org-adressiz': { slug: 'adressiz', tenant: root({ slug: 'adressiz' }) },
  'org-varsayilan': { slug: 'varsayilan', tenant: root({ slug: 'varsayilan', isDefault: true }) },
};
const COUNTS = { org: 'Ofis', tasks_enabled: true, overdue_tasks: 1, today_tasks: 0, priority_tasks: 0, today_appointments: 0, new_leads: 0, follow_ups: 0 };

/** claims: her digest_claim çağrısında dönecek satırlar */
function setup(claims, getTenant, siteOnly = () => ({ data: false, error: null })) {
  const log = { mails: [], finished: [], tenantCalls: [] };
  globalThis.__digest = {
    service: {
      rpc: async (fn, args) => {
        if (fn === 'digest_claim') return { data: claims.shift() ?? [], error: null };
        if (fn === 'public_site_only') return siteOnly(args.p_org);
        if (fn === 'digest_compose') return { data: COUNTS, error: null };
        log.finished.push([args.p_run, args.p_status, args.p_error]);
        return { data: true, error: null };
      },
      auth: { admin: { getUserById: async (id) => ({ data: { user: { email: `${id}@example.test`, email_confirmed_at: 'x' } } }) } },
      from: () => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: ORGS[id] ? { slug: ORGS[id].slug } : null }) }) }) }),
    },
    getTenant: async (slug) => {
      log.tenantCalls.push(slug);
      return getTenant ? getTenant(slug, log.tenantCalls.length) : Object.values(ORGS).find((o) => o.slug === slug).tenant;
    },
    sendEmail: async (m) => (log.mails.push(m), { ok: true, id: 'x' }),
  };
  return log;
}
const run = (id, org) => ({ run_id: id, user_id: `u${id}`, organization_id: org, local_date: '2027-01-05', attempt: 1 });
const call = async () => (await GET(new Request('http://localhost/api/cron/morning-digest', { headers: { authorization: 'Bearer birim-test-sirri' } }))).json();

/** İki tur arasındaki 21 sn'lik gerçek bekleme testte atlanır (yalnız uzun zamanlayıcı) */
const realTimeout = globalThis.setTimeout;
const skipLongWait = () => {
  globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms > 20_000 ? 0 : ms, ...a);
};
afterEach(() => {
  globalThis.setTimeout = realTimeout;
});

describe('OSA-05 sabah özeti panel adresi', () => {
  test('OSA-05a her özet kendi ofisinin panel adresini taşır; ofis başına tek çözüm', async () => {
    const log = setup([[run(1, 'org-adresli'), run(2, 'org-adressiz'), run(3, 'org-varsayilan'), run(4, 'org-adresli')]]);
    const totals = await call();
    assert.equal(totals.sent, 4);
    const links = log.mails.map((m) => [...new Set(m.text.match(/https?:\/\/[^/\s]+/g))]);
    assert.deepEqual(links, [['https://ofis-a.example'], ['https://karay.example'], [DEFAULT_SITE], ['https://ofis-a.example']]);
    assert.ok(!(log.mails[0].html + log.mails[1].html).includes(DEFAULT_SITE), 'başka ofisin adresi HTML gövdesinde de yok');
    assert.deepEqual(log.tenantCalls, ['adresli', 'adressiz', 'varsayilan']);
  });

  for (const [id, label, fail] of [
    ['OSA-05b', 'kiracı bulunamazsa', () => null],
    ['OSA-05c', 'kiracı okuması hata verirse', () => Promise.reject(new Error('geçici'))],
  ])
    test(`${id} ${label} e-posta gönderilmez, satır "failed / panel_address" kapanır; sonraki turda doğru adresle gider`, async () => {
      skipLongWait();
      const log = setup([[run(1, 'org-adresli')], [], [run(1, 'org-adresli')]], (_slug, n) => (n === 1 ? fail() : ORGS['org-adresli'].tenant));
      const totals = await call();
      assert.deepEqual(log.finished, [
        [1, 'failed', 'panel_address'],
        [1, 'sent', null],
      ]);
      assert.equal(log.mails.length, 1, 'başarısız turda e-posta yok');
      assert.match(log.mails[0].text, /https:\/\/ofis-a\.example\/admin\/bugun/);
      assert.equal(totals.failed, 1);
      assert.equal(totals.sent, 1);
    });

  test('OSA-05e yalnız site ve ilan kipinde özet gönderilmez; işaret okunamazsa gönderilmez, sonraki tura kalır', async () => {
    skipLongWait();
    let reads = 0;
    const log = setup([[run(1, 'org-adresli'), run(2, 'org-adressiz')], [], [run(2, 'org-adressiz')]], undefined, (org) =>
      org === 'org-adresli' ? { data: true, error: null } : ++reads === 1 ? { data: null, error: { code: '57014' } } : { data: false, error: null });
    await call();
    assert.deepEqual(log.finished, [[1, 'skipped', 'site_only'], [2, 'failed', 'site_only_check'], [2, 'sent', null]]);
    assert.equal(log.mails.length, 1);
    // Fonksiyon yoksa (geçiş uygulanmamış) bugünkü davranış
    const old = setup([[run(3, 'org-adresli')]], undefined, () => ({ data: null, error: { code: 'PGRST202' } }));
    await call();
    assert.deepEqual(old.finished, [[3, 'sent', null]]);
  });

  test('OSA-05d ofis satırı okunamazsa kiracı aranmaz ve e-posta gönderilmez', async () => {
    skipLongWait();
    const log = setup([[run(1, 'org-yok')]]);
    await call();
    assert.deepEqual(log.finished, [[1, 'failed', 'panel_address']]);
    assert.deepEqual([log.mails.length, log.tenantCalls.length], [0, 0]);
  });
});
