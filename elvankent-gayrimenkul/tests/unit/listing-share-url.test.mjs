/**
 * Paylaşım / WhatsApp bağlantısı: kendi adresi olmayan ofiste BAŞKA ofisin (varsayılan kiracının) adresi kullanılmaz.
 * Kök neden: ilan adresi tenantUrl(baseUrl) ile kuruluyordu; adressiz ofiste baseUrl = varsayılan kiracının alan adı.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingShareUrl, propertyWhatsappMessage, whatsappHref } from '@/lib/contact-links';
import { tenantBaseUrls } from '@/platform/tenant/host';

const DEFAULT_SITE = 'https://varsayilan-musteri.example';
const ROOT = 'platform.example';

/** tenant.ts ile aynı türetme: siteAddress = ownAddress ? siteBaseUrl : null */
function tenantFor(input) {
  const r = tenantBaseUrls({ siteUrl: DEFAULT_SITE, karayHosts: ['karay.example'], ...input });
  return { baseUrl: r.siteBaseUrl, siteAddress: r.ownAddress ? r.siteBaseUrl : null };
}
const SENARYOLAR = {
  birincil: tenantFor({ slug: 'ofis-a', isDefault: false, primaryDomain: 'ofis-a.example' }),
  altAlan: tenantFor({ slug: 'ofis-b', isDefault: false, platformRootDomain: ROOT }),
  varsayilan: tenantFor({ slug: 'varsayilan', isDefault: true }),
  adressiz: tenantFor({ slug: 'ofis-c', isDefault: false }),
};

describe('Paylaşım adresi (listingShareUrl)', () => {
  test('LSU-01 birincil alan adı: o ofisin adresi', () => {
    assert.equal(listingShareUrl(SENARYOLAR.birincil, 'evim'), 'https://ofis-a.example/ilan/evim');
  });
  test('LSU-02 alt alan adı (platformRootDomain): o ofisin alt alan adı', () => {
    assert.equal(listingShareUrl(SENARYOLAR.altAlan, 'evim'), `https://ofis-b.${ROOT}/ilan/evim`);
  });
  test('LSU-03 varsayılan kiracı: kendi site adresi', () => {
    assert.equal(listingShareUrl(SENARYOLAR.varsayilan, 'evim'), `${DEFAULT_SITE}/ilan/evim`);
  });
  test('LSU-04 adressiz kiracı: null (baseUrl varsayılan kiracının adresi olsa da)', () => {
    assert.equal(SENARYOLAR.adressiz.baseUrl, DEFAULT_SITE, 'önkoşul: adressizde baseUrl başka müşterinin adresi');
    assert.equal(listingShareUrl(SENARYOLAR.adressiz, 'evim'), null);
  });
  test('LSU-05 adresli kiracıda çıktı eski tenantUrl çıktısıyla birebir aynı', () => {
    for (const k of ['birincil', 'altAlan', 'varsayilan']) {
      const t = SENARYOLAR[k];
      assert.equal(listingShareUrl(t, 'evim'), `${t.baseUrl}/ilan/evim`, k);
    }
  });
  test('LSU-06 geçersiz / eksik adres null verir; sondaki eğik çizgi atılır', () => {
    for (const a of [null, '', '  ', '/ilan', 'ofis.example', 'javascript:alert(1)', 'https://']) assert.equal(listingShareUrl({ siteAddress: a }, 'x'), null, String(a));
    assert.equal(listingShareUrl({ siteAddress: 'https://o.example/' }, 'x'), 'https://o.example/ilan/x');
  });
  test('LSU-07 kiracı başına ayrı: bir ofisin adresi diğerine sızmaz', () => {
    const urls = Object.values(SENARYOLAR).map((t) => listingShareUrl(t, 's'));
    assert.equal(new Set(urls.filter(Boolean)).size, 3);
  });
});

describe('WhatsApp mesajı (propertyWhatsappMessage)', () => {
  test('LSU-08 adres varsa son satır adrestir (eski biçim birebir)', () => {
    assert.equal(propertyWhatsappMessage('Güzel Daire', 'ELV-1', 'https://o.example/ilan/g'), 'Merhaba, "Güzel Daire" ilanı hakkında bilgi almak istiyorum.\nİlan no: ELV-1\nhttps://o.example/ilan/g');
  });
  test('LSU-09 adressiz ofis: mesajda hiçbir adres yok, başlık ve ilan no var', () => {
    for (const u of [null, undefined, '']) {
      const m = propertyWhatsappMessage('Güzel Daire', 'ELV-1', u);
      assert.equal(m, 'Merhaba, "Güzel Daire" ilanı hakkında bilgi almak istiyorum.\nİlan no: ELV-1');
      assert.doesNotMatch(m, /https?:/);
    }
  });
  test('LSU-10 SIZINTI: adressiz ofisin WhatsApp bağlantısı varsayılan kiracının alan adını içermez', () => {
    const t = SENARYOLAR.adressiz;
    const href = whatsappHref('0532 111 22 33', propertyWhatsappMessage('Güzel Daire', 'ELV-1', listingShareUrl(t, 'g')));
    const decoded = decodeURIComponent(new URL(href).searchParams.get('text'));
    assert.ok(!decoded.includes('varsayilan-musteri'), decoded);
    assert.ok(!/https?:\/\//.test(decoded), 'mesaj metninde adres olmamalı');
    assert.match(decoded, /ELV-1/);
  });
  test('LSU-11 SIZINTI: adresli ofisin WhatsApp bağlantısı yalnız kendi adresini içerir', () => {
    const t = SENARYOLAR.birincil;
    const decoded = decodeURIComponent(whatsappHref('0532 111 22 33', propertyWhatsappMessage('X', 'R-1', listingShareUrl(t, 'g'))));
    assert.ok(decoded.includes('https://ofis-a.example/ilan/g'));
    assert.ok(!decoded.includes('varsayilan-musteri'));
  });
});

describe('Kaynak sözleşmesi (iki ilan detayı + kopyalama düğmesi)', () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
  for (const f of ['components/patterns/property-detail/parts.tsx', 'components/property/property-detail-view.tsx']) {
    test(`LSU-12 ${f}: ilan adresi listingShareUrl ile kurulur, tenantUrl/baseUrl kullanılmaz`, () => {
      const s = read(f);
      assert.match(s, /listingShareUrl\(tenant, p\.slug\)/);
      assert.doesNotMatch(s, /tenantUrl|baseUrl/);
    });
  }
  test('LSU-13 tenant.ts: siteAddress yalnız ownAddress iken dolar', () => {
    assert.match(read('platform/tenant/tenant.ts'), /siteAddress: ownAddress \? baseUrl : null/);
  });
  test('LSU-14 ShareButton: adres yalnız tıklama işleyicisinde hesaplanır; url null ise window.location.origin', () => {
    const s = read('components/property/property-actions.tsx');
    assert.match(s, /url \?\? `\$\{window\.location\.origin\}\$\{path\}`/);
    // Bileşenin tamamı (bir sonraki export'a kadar); tıklama işleyicisi (`const copy = async () => { ... };`) çıkarılınca
    // geriye kalan render gövdesinde window kullanımı OLMAMALI.
    const start = s.indexOf('export function ShareButton');
    const next = s.indexOf('\nexport ', start + 1);
    const comp = s.slice(start, next === -1 ? undefined : next);
    const copyStart = comp.indexOf('const copy = async () => {');
    assert.ok(copyStart > 0, 'tıklama işleyicisi bulunmalı');
    const copyEnd = comp.indexOf('\n  };', copyStart);
    assert.ok(copyEnd > copyStart, 'tıklama işleyicisinin sonu bulunmalı');
    assert.match(comp.slice(copyStart, copyEnd), /window\.location\.origin/, 'origin yalnız işleyicide okunur');
    const renderBody = comp.slice(0, copyStart) + comp.slice(copyEnd);
    assert.doesNotMatch(renderBody, /window\./, 'render sırasında window kullanılmamalı');
  });
});
