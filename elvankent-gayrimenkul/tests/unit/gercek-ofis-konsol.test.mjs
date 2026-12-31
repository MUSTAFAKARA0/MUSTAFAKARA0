/**
 * GK-xx · Konsoldaki "Gerçek ofis" düğmesi: sunucu eylemi gerçekten çalıştırılır (ağ sahte), durum okuması ve işlem kaydı metni.
 * Veritabanı kuralı: tests/security/real-office-console.test.mjs; ekran: tests/e2e/real-office-console.spec.ts.
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { deger, eylemOrtami, gunluk, hata, kopuk, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const { setOrganizationRealOffice } = await import('@/app/actions/platform');
const { realOfficeState } = await import('@/modules/platform/real-office');
const { describeAudit } = await import('@/modules/audit/labels');

const HEDEF = uuid(80);
const RPC = 'rpc/platform_set_real_office';
const konsol = (ek = {}) => {
  ortam.sifirla({ superAdmin: true, ...ek });
  ortam.cevap[RPC] = deger('changed');
};
const basarisiz = (r, ileti) => {
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.match(r.error, ileti);
  assert.deepEqual(ortam.tazelenen, [], 'başarısız işlemde tazeleme yok');
};

describe('GK-01 işaretleme eylemi', () => {
  beforeEach(() => konsol());
  test('iki yön: ofis, yazılan kısa ad ve yön veritabanına gider; ofisin sitesi tazelenir', async () => {
    for (const yon of [true, false]) {
      konsol();
      const r = await setOrganizationRealOffice(HEDEF, ' deneme-ofis ', yon);
      assert.equal(r.ok, true, JSON.stringify(r));
      assert.deepEqual(ortam.govde(RPC), { p_org: HEDEF, p_slug: 'deneme-ofis', p_real: yon });
      assert.ok(ortam.tazelenen.some((t) => t.includes(HEDEF)), 'ofis etiketi');
    }
  });
  test('ofis sahibi, oturumsuz ve kod girilmemiş (aal1) süper yönetici: veritabanına gidilmez', async (t) => {
    gunluk(t);
    for (const ek of [{ superAdmin: false }, { oturum: false }, { aal: 'aal1' }]) {
      konsol(ek);
      const r = await setOrganizationRealOffice(HEDEF, 'deneme-ofis', true);
      basarisiz(r, 'aal' in ek ? /iki adımlı doğrulama/ : /./);
      assert.deepEqual(ortam.istekler(), [], JSON.stringify(ek));
    }
  });
  test('geçersiz girdi veritabanına gitmez', async () => {
    for (const [org, ad, yon] of [['x', 'deneme-ofis', true], [HEDEF, null, true], [HEDEF, 'a'.repeat(201), true], [HEDEF, 'deneme-ofis', 'evet']]) {
      basarisiz(await setOrganizationRealOffice(org, ad, yon), /./);
    }
    assert.deepEqual(ortam.istekler(), []);
  });
  test('veritabanı reddi, eksik geçiş ve kesinti: başarı denmez, nedeni yazar', async (t) => {
    gunluk(t);
    for (const [yanit, ileti] of [
      [hata('P0001', 'confirmation_required'), /Kısa ad eşleşmiyor/],
      [hata('P0001', 'fictional_office'), /kurgusal/],
      [hata('P0001', 'invalid_organization'), /Ofis bulunamadı/],
      [hata('42501', 'forbidden', 403), /yetkiniz yok/],
      [hata('PGRST202', 'Could not find the function', 404), /veritabanı güncellemesi uygulanmamış/],
      [kopuk, /./],
    ]) {
      ortam.cevap[RPC] = yanit;
      basarisiz(await setOrganizationRealOffice(HEDEF, 'deneme-ofis', true), ileti);
    }
  });
});

describe('GK-02 ekrandaki durum', () => {
  const durum = async (grant, probe = hata('P0001', 'invalid_organization')) => {
    konsol();
    ortam.cevap[RPC] = probe;
    ortam.cevap['GET org_feature_grants'] = grant;
    const s = await realOfficeState({ supabase: ortam.oturumIstemcisi() }, HEDEF);
    assert.ok(ortam.istekler().every((i) => i.startsWith('GET ')), 'yalnız okur');
    return s;
  };
  test('kayıt yok ya da süresi dolmuş: işaretli değil; kapalı kayıt: işaretli; açık kayıt: kurgusal', async () => {
    assert.equal(await durum([]), 'off');
    assert.equal(await durum([{ enabled: false, expires_at: '2020-01-01T00:00:00Z' }]), 'off');
    assert.equal(await durum([{ enabled: false, expires_at: null }]), 'on');
    assert.equal(await durum([{ enabled: true, expires_at: null }]), 'fictional');
    assert.equal(await durum([{ enabled: true, expires_at: '2020-01-01T00:00:00Z' }]), 'fictional');
  });
  test('geçiş yoksa ya da işaret okunamazsa düğme gösterilmez', async () => {
    assert.equal(await durum([], hata('PGRST202', 'yok', 404)), 'unavailable');
    assert.equal(await durum(hata('42501', 'permission denied', 403)), 'unreadable');
  });
});

test('GK-03 işlem kaydı iki yönü de adıyla yazar', () => {
  const row = (action) => describeAudit({ action, target_label: null, target_type: 'organization', metadata: {} });
  assert.match(row('organization.real_office_marked').text, /gerçek ofis olarak işaretledi/);
  assert.match(row('organization.real_office_unmarked').text, /işaretini kaldırdı/);
});

test('GK-04 bekçi: işareti yalnız konsol eylemi yazar; hiçbir akış ofisi kendiliğinden işaretlemez', () => {
  const root = new URL('../../src/', import.meta.url);
  const yazan = readdirSync(root, { recursive: true })
    .filter((f) => /\.tsx?$/.test(f) && f !== 'types/supabase.ts')
    .filter((f) => /platform_set_real_office'|from\('org_feature_grants'\)\s*\.(insert|upsert|update|delete)/.test(readFileSync(new URL(f, root), 'utf8')));
  assert.deepEqual(yazan.sort(), ['app/actions/platform.ts', 'modules/platform/real-office.ts']);
});
