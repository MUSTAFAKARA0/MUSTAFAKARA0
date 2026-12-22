/**
 * Panel, QR, broşür, sunum bağlantısı, paylaşım görseli ve e-postalar: ofisin kendi adresi yoksa BAŞKA ofisin (varsayılan
 * kiracının) alan adı yazılmaz. Kök neden: adres Tenant.baseUrl'den kuruluyordu; adressiz ofiste baseUrl = varsayılan kiracının
 * alan adı. Uçtan uca karşılığı: tests/e2e/office-address.spec.ts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { listingSiteLink, officeSiteHost, officeSiteHref, presentationAddressMissing, qrAddressMissing } from '@/modules/properties/site-links';
import { tenantBaseUrls } from '@/platform/tenant/host';

// lead.ts sunucu istemcisini de içe aktarır; Node'un ESM çözücüsü uzantısız next/* alt yollarını bulamaz (Next derlemesi bulur)
register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, n) => n(/^next\\/[a-z]+$/.test(s) ? s + '.js' : s, c);"));
const { buildLeadEmail } = await import('@/modules/notifications/lead');

const DEFAULT_HOST = 'varsayilan-musteri.example';
const DEFAULT_SITE = `https://${DEFAULT_HOST}`;
/** tenant.ts ile aynı türetme */
function tenantFor(input) {
  const r = tenantBaseUrls({ siteUrl: DEFAULT_SITE, karayHosts: ['karay.example'], ...input });
  return { name: 'Ofis', baseUrl: r.siteBaseUrl, panelBaseUrl: r.panelBaseUrl, siteAddress: r.ownAddress ? r.siteBaseUrl : null };
}
const T = {
  birincil: tenantFor({ slug: 'ofis-a', isDefault: false, primaryDomain: 'ofis-a.example' }),
  altAlan: tenantFor({ slug: 'ofis-b', isDefault: false, platformRootDomain: 'platform.example' }),
  varsayilan: tenantFor({ slug: 'varsayilan', isDefault: true }),
  adressiz: tenantFor({ slug: 'ofis-c', isDefault: false }),
};
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const files = (dir) =>
  readdirSync(new URL(`../../src/${dir}`, import.meta.url), { recursive: true })
    .map(String)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => `${dir}/${f}`);

describe('Ofis sitesi adresi (officeSiteHref / officeSiteHost)', () => {
  test('OSA-01 adresli üç durumda çıktı eski tenantUrl(baseUrl) ile birebir aynı', () => {
    for (const k of ['birincil', 'altAlan', 'varsayilan'])
      for (const p of ['/ilan/x?kaynak=qr', '/s#anahtar', '/blog/y', '/sitemap.xml']) assert.equal(officeSiteHref(T[k].siteAddress, p), `${T[k].baseUrl}${p}`, `${k} ${p}`);
  });
  test('OSA-02 adressiz ofis: bağlantı null, alan adı yerine durum; varsayılan ofisin adı geçmez', () => {
    assert.equal(T.adressiz.baseUrl, DEFAULT_SITE, 'önkoşul: adressizde baseUrl başka müşterinin adresi');
    assert.equal(officeSiteHref(T.adressiz.siteAddress, '/ilan/x'), null);
    assert.equal(officeSiteHost(T.adressiz.siteAddress), 'site adresi bekleniyor');
    assert.equal(officeSiteHost(T.birincil.siteAddress), 'ofis-a.example');
  });
  test('OSA-03 biçimsiz adres null; sondaki / ve baştaki / normalleşir; listingSiteLink davranışı değişmedi', () => {
    for (const a of [undefined, null, '', ' ', '/x', 'ofis.example', 'javascript:alert(1)', 'https://o.example/yol']) assert.equal(officeSiteHref(a, '/x'), null, String(a));
    assert.equal(officeSiteHref('https://o.example/', 'x'), 'https://o.example/x');
    assert.deepEqual(listingSiteLink('https://o.example/', { status: 'published', slug: 'a b', id: '1' }), { kind: 'public', href: 'https://o.example/ilan/a%20b' });
    assert.deepEqual(listingSiteLink(null, { status: 'draft', slug: 'a', id: '1' }), { kind: 'preview', href: null });
  });
});

describe('Adres eksik açıklaması', () => {
  test('OSA-09 yetkili kullanıcı Alan Adı bölümüne, yetkisiz kullanıcı ofis yöneticisine yönlendirilir', () => {
    for (const f of [qrAddressMissing, presentationAddressMissing]) {
      assert.match(f(true), /Site yönetimi › Alan Adı/);
      assert.match(f(false), /ofis yöneticinize iletin/);
      assert.doesNotMatch(f(false), /Site yönetimi/);
    }
  });
});

describe('Bildirim e-postaları', () => {
  const lead = { id: 'L1', source: 'website', intent: null, message: null, created_at: '2026-01-01T09:00:00Z', customer: null, property: null, appointments: null };
  test('OSA-04 talep e-postası (KARAY_HOSTS tanımlıyken): adressiz ofiste KARAYS panel adresi, varsayılan ofisin adresi yok; diğerlerinde aynı', () => {
    const bare = buildLeadEmail(T.adressiz, lead, 'minimal');
    assert.match(bare.text, /https:\/\/karay\.example\/admin\/talepler\/L1/);
    assert.doesNotMatch(bare.text + bare.html, new RegExp(DEFAULT_HOST));
    for (const k of ['birincil', 'altAlan', 'varsayilan']) assert.ok(buildLeadEmail(T[k], lead, 'minimal').text.includes(`${T[k].baseUrl}/admin/talepler/L1`), k);
  });
});

describe('Çağrı yerleri', () => {
  test('OSA-06 panel, yazdırma, yönetim API, cron ve bildirimlerde baseUrl / tenantUrl yok', () => {
    const scope = [...files('app/admin'), ...files('app/api'), ...files('components'), ...files('modules/notifications')];
    assert.ok(scope.length > 100);
    const bad = scope.filter((f) => /\btenant\??\.baseUrl\b|\btenantUrl\(/.test(read(f)));
    assert.deepEqual(bad, [], 'siteAddress (officeSiteHref) ya da panelBaseUrl kullanılmalı');
  });
  test('OSA-07 paylaşım görselindeki alan adı siteAddress kaynaklı', () => {
    for (const f of ['app/t/[tenant]/og/route.tsx', 'app/t/[tenant]/ilan/[slug]/og/route.tsx']) {
      assert.match(read(f), /domain: tenant\.siteAddress && new URL\(tenant\.siteAddress\)\.host/, f);
      assert.doesNotMatch(read(f), /baseUrl/, f);
    }
  });
  test('OSA-08 ilan sayfaları oturumdaki ofisi kullanır (panelin açıldığı alan adının ofisini değil)', () => {
    for (const f of ['app/admin/(panel)/ilanlar/page.tsx', 'app/admin/(panel)/ilanlar/[id]/page.tsx']) {
      assert.match(read(f), /getTenant\(ctx\.org\.slug\)/, f);
      assert.doesNotMatch(read(f), /getTenantFromRequest/, f);
    }
  });
});
