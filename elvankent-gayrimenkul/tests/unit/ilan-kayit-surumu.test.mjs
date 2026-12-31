// İlan otomatik kaydı (saveProperty): yalnız konum ya da özellik değişse de sürüm ilerler; eşzamanlı değişiklik çakışma verir.
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, gunluk, hata, KISI, ORG, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const { saveProperty } = await import('@/app/actions/admin-properties');

const ILAN = uuid(7);
const ESKI = '2026-12-30T10:00:00.1+00:00';
const YENI = '2026-12-30T10:00:05.2+00:00';
const KONUM = { address: null, latitude: 40, longitude: 33 };
let yazildi;

beforeEach(() => {
  yazildi = false;
  ortam.sifirla({ izinler: ['properties.read', 'properties.update'], ozellikler: [] });
  Object.assign(ortam.cevap, {
    'GET properties': ({ params }) => {
      const satir = { id: ILAN, organization_id: ORG, updated_at: yazildi ? YENI : ESKI, slug: 'ilan', deleted_at: null, status: 'published', listing_type: 'sale', title: 'İlan', location_precision: 'exact' };
      return params.get('select').startsWith('id,') ? [satir] : deger(satir); // ilk okuma .maybeSingle(), sonrakiler .single()
    },
    'PATCH properties': () => {
      yazildi = true;
      return [{ id: ILAN }];
    },
    'GET property_features': [{ feature_id: 3 }],
    'POST property_features': [],
    'DELETE property_features': [],
    'POST property_locations': [],
  });
});

const kaydet = (girdi) => saveProperty(ILAN, { ...girdi, expectedUpdatedAt: ESKI });
const guncelleme = () => ortam.ag.calls.find((c) => c.method === 'PATCH' && c.table === 'properties');

describe('ilan kaydında sürüm', () => {
  for (const [ad, girdi, tablo] of [
    ['özellik', { featureIds: [3, 5] }, 'property_features'],
    ['konum', { location: KONUM }, 'property_locations'],
  ])
    test(`yalnız ${ad} değişince ilan sürüm koşuluyla güncellenir ve bu yazma önce gelir`, async () => {
      assert.deepEqual(await kaydet(girdi), { ok: true, data: { updatedAt: YENI, slug: 'ilan' }, message: undefined });
      assert.equal(guncelleme().params.get('updated_at'), `eq.${ESKI}`);
      // Başka alan yazılmaz: fiyat, durum ve işlem kaydı etkilenmez
      assert.deepEqual(JSON.parse(guncelleme().body), { updated_by: KISI });
      assert.ok(ortam.istekler().indexOf('PATCH properties') < ortam.istekler().indexOf(`POST ${tablo}`));
    });

  test('arada başkası kaydettiyse çakışma döner, özelliklere dokunulmaz', async () => {
    ortam.cevap['PATCH properties'] = [];
    const sonuc = await kaydet({ featureIds: [5] });
    assert.equal(sonuc.ok, false);
    assert.equal(sonuc.code, 'conflict');
    assert.ok(!ortam.istekler().some((i) => i.endsWith('property_features')));
  });

  test('özellik yazılamazsa yeni sürüm uyarıyla döner: yeniden deneme sahte çakışma vermez', async (t) => {
    gunluk(t);
    ortam.cevap['POST property_features'] = hata('XX000', 'olmadi', 500);
    const sonuc = await kaydet({ featureIds: [3, 5] });
    assert.equal(sonuc.ok, true);
    assert.equal(sonuc.data.updatedAt, YENI);
    assert.match(sonuc.warning, /kaydedilmedi/);
  });

  test('geçersiz özellik listesi hiçbir şey yazmadan reddedilir', async () => {
    const sonuc = await kaydet({ featureIds: ['x'] });
    assert.equal(sonuc.code, 'validation');
    assert.equal(guncelleme(), undefined);
  });
});
