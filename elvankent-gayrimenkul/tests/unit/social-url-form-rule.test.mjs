/**
 * Bağlantı formları ile yayın kuralı aynı (src/lib/safe-url.ts). Önce: marka formu ve KARAY profil formu tırnaklı adresi kabul
 * ediyor, kayıt sunucuda "http:// ya da https:// ile başlamalı" diyerek yanıltıcı biçimde reddediliyor ya da bağlantı sitede hiç
 * görünmüyordu.
 *
 *  SFU-01  Formun kabul ettiği her sosyal bağlantı yayında gösterilir (safeExternalHref aynı değeri döner)
 *  SFU-02  Tırnaklı / geçersiz adres dört formda da nedeni yazılarak reddedilir; bildirimle gösteren formlarda alan adı da yazılır
 *  SFU-03  Geçerli adres ve boş değer kabul edilir; http:// formda reddedilir (formlar https ister)
 *  SFU-05  Marka formu: canlıdaki eski (tırnaklı) bağlantı değişmeden gelirse başka alanın kaydını kilitlemez
 *  SFU-06  Hata iletisi alanın teknik adını (instagram_url) yazmaz; hatalı alanlar form için ayrıca döner ve formda işaretlenir
 *  SFU-04  Harita bağlantısı bu kuralın dışında: kesme işareti içeren gerçek harita adresi kaydedilebilir
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeExternalHref, SOCIAL_URL_FIELDS } from '@/lib/safe-url';
import { brandSchema } from '@/site-editor/brand-input';
import { siteInfoSchema, SOCIAL_KEYS } from '@/site-factory/site-info';
import { companySchema } from '@/modules/content/settings-schema';
import { profileSchema } from '@/modules/karay/profile-schema';

const PROFILE_SOCIAL = ['linkedin_url', 'instagram_url', 'x_url', 'youtube_url'];
/** [form, alan] → tek alanın şeması */
const FIELDS = [
  ...SOCIAL_URL_FIELDS.map((k) => [`şirket.${k}`, companySchema.shape[k]]),
  ...PROFILE_SOCIAL.map((k) => [`profil.${k}`, profileSchema.shape[k]]),
  ...SOCIAL_KEYS.map((k) => [`sihirbaz.${k}`, { safeParse: (v) => siteInfoSchema.shape.social.safeParse({ [k]: v }), pick: (d) => d[k] }]),
];
const value = (schema, data) => (schema.pick ? schema.pick(data) : data);

const BAD = ["https://instagram.com/ofis'in", 'https://instagram.com/"ofis"', 'https://instagram.com/`ofis`', 'https://instagram.com\\ofis', 'https://instagram.com/<b>', 'https:///ofis', 'https://%zz', 'https://?a', 'https://a.com/\u0085x'];
const GOOD = ['https://instagram.com/ofis', 'https://www.youtube.com/@ofis', 'https://tr.linkedin.com/company/ofis/?a=1#b'];

const ORG = '22222222-2222-4222-8222-222222222222';
/** Canlı ayar satırı ve taslak kaydını izleyen sahte istemci */
const fakeDb = (live = {}) => {
  const calls = [];
  const row = { organization_id: ORG, display_name: 'Eski Ad', primary_color: '#112233', accent_color: '#445566', ...live };
  return {
    calls,
    rpc: (name, args) => (calls.push(args.p_value), Promise.resolve({ data: '2026-12-22T10:00:00+00:00', error: null })),
    from: (table) => {
      const q = { select: () => q, eq: () => q, maybeSingle: () => Promise.resolve({ data: table === 'site_configs' ? { draft: { brand: {} } } : row, error: null }) };
      return q;
    },
  };
};
const brandForm = (over) => ({
  display_name: 'Eski Ad', short_name: '', legal_name: '', tagline: '', description: '', phone: '', whatsapp: '', email: '', address_line: '', address_district: '', address_city: '', maps_url: '',
  instagram_url: '', facebook_url: '', x_url: '', youtube_url: '', linkedin_url: '', tiktok_url: '', primary_color: '#112233', accent_color: '#445566', ...over,
});

describe('SFU sosyal bağlantı: form kuralı = yayın kuralı', () => {
  test('SFU-01/02 tırnaklı ya da geçersiz adres her formda reddedilir, neden yazılır', () => {
    for (const [name, schema] of FIELDS) {
      for (const v of BAD) {
        assert.equal(safeExternalHref(v), null, v);
        const r = schema.safeParse(v);
        assert.equal(r.success, false, `${name} kabul etti: ${JSON.stringify(v)}`);
        assert.match(r.error.issues[0].message, /https:\/\/.*tırnak/, name);
      }
    }
  });
  test('SFU-01/03 kabul edilen adres yayında aynen gösterilir; boş serbest; http reddedilir', () => {
    for (const [name, schema] of FIELDS) {
      for (const v of GOOD) {
        const r = schema.safeParse(` ${v} `);
        assert.equal(r.success, true, `${name}: ${v}`);
        assert.equal(value(schema, r.data), v);
        assert.equal(safeExternalHref(v), v);
      }
      const empty = schema.safeParse('');
      assert.equal(empty.success, true, name);
      assert.ok(!value(schema, empty.data), name);
      assert.equal(schema.safeParse('http://instagram.com/ofis').success, false, `${name}: http`);
    }
  });
  test('SFU-02/05 marka formu: yeni tırnaklı adres alan adıyla reddedilir; değişmeyen eski bağlantı başka alanı kilitlemez', async () => {
    const { saveBrandDraft } = await import('@/site-editor/service');
    const labels = { instagram_url: 'Instagram', facebook_url: 'Facebook', x_url: 'X', youtube_url: 'YouTube', linkedin_url: 'LinkedIn', tiktok_url: 'TikTok' };
    for (const k of SOCIAL_URL_FIELDS) {
      const db = fakeDb();
      await assert.rejects(() => saveBrandDraft(db, ORG, brandForm({ [k]: "https://ornek.com/ofis'in" })), (e) => e.code === 'social_url_invalid' && e.message.startsWith(`${labels[k]} bağlantısı`) && /tırnak/.test(e.message), k);
      assert.equal(db.calls.length, 0);
    }
    const old = "https://instagram.com/ofis'in";
    const db = fakeDb({ instagram_url: old });
    await saveBrandDraft(db, ORG, brandForm({ instagram_url: old, display_name: 'Yeni Ad' }));
    assert.deepEqual(db.calls, [{ display_name: 'Yeni Ad' }]);
  });
  test('SFU-02 profil formu hangi bağlantının hatalı olduğunu yazar; 300 karakter sınırı', () => {
    assert.match(profileSchema.shape.youtube_url.safeParse("https://a.com/'").error.issues[0].message, /^YouTube:/);
    const long = `https://instagram.com/${'a'.repeat(278)}`;
    for (const [name, schema] of FIELDS) {
      assert.equal(schema.safeParse(long).success, true, name);
      assert.equal(schema.safeParse(`${long}a`).success, false, name);
      assert.equal(schema.safeParse('https://facebook.com/çınar-emlak').success, true, `${name}: Türkçe karakterli yol`);
    }
  });
  test('SFU-06 hata iletisi alanın ekrandaki adını yazar, hatalı alanları döner; formlar https:// ister, http:// önermez', async () => {
    const { saveBrandDraft } = await import('@/site-editor/service');
    const fail = (over) => saveBrandDraft(fakeDb(), ORG, brandForm(over)).then(() => assert.fail('kaydedildi'), (e) => e);
    const one = await fail({ instagram_url: 'instagram.com/ofis' });
    assert.equal(one.message, 'Instagram: Bağlantı https:// ile başlamalıdır.');
    const many = await fail({ x_url: 'http://x.com/ofis', maps_url: 'harita', email: 'yok', display_name: 'A' });
    assert.deepEqual(Object.keys(many.fieldErrors).sort(), ['display_name', 'email', 'maps_url', 'x_url']);
    assert.equal(many.message, 'Firma adı en az 2 karakter olmalıdır.');
    const quoted = await fail({ youtube_url: "https://youtube.com/@ofis'in" });
    assert.deepEqual(Object.keys(quoted.fieldErrors), ['youtube_url']);
    assert.doesNotMatch(quoted.message, /http:\/\//);
    for (const k of Object.keys(brandSchema.shape)) {
      const e = await fail({ [k]: 'x'.repeat(5000) });
      assert.doesNotMatch(e.message, /[a-z]+_[a-z]+|\((phone|email|tagline|description|whatsapp)\)/, k);
      assert.ok(e.fieldErrors?.[k], k);
    }
    for (const p of ['src/components/site-editor/brand-form.tsx', 'src/components/platform/karay-forms.tsx']) {
      const src = readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
      assert.match(src, /setErrors\(firstFieldErrors\(res\.fieldErrors\)\)/, p);
      assert.match(src, /aria-invalid=\{Boolean\(errors\[f\.key\]\) \|\| undefined\}/, p);
    }
    assert.match(readFileSync(new URL('../../src/app/actions/karay-admin.ts', import.meta.url), 'utf8'), /if \(!parsed\.success\) throw parsed\.error;/);
  });
  test('SFU-04 harita bağlantısı kesme işareti taşıyabilir', () => {
    const v = "https://www.google.com/maps/place/Ali'nin+Ofisi/@39.9,32.8";
    assert.equal(brandSchema.shape.maps_url.parse(v), v);
    assert.equal(brandSchema.shape.maps_url.safeParse('javascript:alert(1)').success, false);
  });
});
