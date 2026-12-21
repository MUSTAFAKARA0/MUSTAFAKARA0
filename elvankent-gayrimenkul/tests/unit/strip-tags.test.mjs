// KT-10: ilan başlığındaki HTML etiketleri metin bırakmaz ("scriptx/script" yerine "x").
// Kapsam yalnız başlık: diğer metin alanlarının eski davranışı korunur.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('KT-10 stripHtmlTags', () => {
  test('ST-01 etiketler, olay öznitelikli etiketler ve HTML yorumları silinir; içerik kalır', async () => {
    const { stripHtmlTags } = await import('@/lib/utils');
    assert.equal(stripHtmlTags('<script>x</script>'), 'x');
    assert.equal(stripHtmlTags('<img src=x onerror=alert(1)>Ev'), 'Ev');
    assert.equal(stripHtmlTags('<!-- yorum -->Ev'), 'Ev');
    assert.equal(stripHtmlTags('Satılık <b>3+1</b> daire<br/>'), 'Satılık 3+1 daire');
  });
  test('ST-02 silme sonrası yeniden oluşan etiket de temizlenir', async () => {
    const { stripHtmlTags } = await import('@/lib/utils');
    assert.equal(stripHtmlTags('<scr<b>ipt>alert(1)</scr</b>ipt>'), 'alert(1)');
    assert.doesNotMatch(stripHtmlTags('<<b>script>x<</b>/script>'), /<\/?script/i);
  });
  test('ST-03 karşılaştırma ifadeleri ve tek başına < > işaretleri olduğu gibi kalır', async () => {
    const { stripHtmlTags } = await import('@/lib/utils');
    for (const s of ['Bütçe < 5 milyon >', '3 < 5', 'a<b', '100 m² > 90 m²', '<5 milyon', 'x >= 3']) assert.equal(stripHtmlTags(s), s);
  });
});

describe('KT-10 ilan başlığı şeması', () => {
  test('ST-04 başlık etiketlerden temizlenir; boşluklar daraltılmaz; karşılaştırma korunur', async () => {
    const { propertyPatchSchema } = await import('@/modules/properties/admin');
    const title = propertyPatchSchema.shape.title;
    assert.equal(title.parse('<script>Merkezde</script> daire'), 'Merkezde daire');
    assert.equal(title.parse('Bütçe < 5 milyon > daire'), 'Bütçe < 5 milyon > daire');
    assert.equal(title.parse('Elvankent  3+1   daire'), 'Elvankent  3+1   daire');
    assert.equal(title.safeParse('<b></b>xy').success, false);
  });
  test('ST-05 etiket içermeyen eski başlık yeniden kaydedilirken birebir aynı kalır', async () => {
    const { propertyPatchSchema } = await import('@/modules/properties/admin');
    const title = propertyPatchSchema.shape.title;
    for (const old of ['E2E test ilanı – Elvankent 3+1 daire', 'Satılık  dubleks (site içi)', 'Ankara/Etimesgut 2+1, 120 m²']) assert.equal(title.parse(old), old);
  });
  test('ST-06 yeni ilan oluşturma da aynı başlık kuralını kullanır', () => {
    const src = read('src/app/actions/admin-properties.ts');
    assert.match(src, /title: propertyPatchSchema\.shape\.title\.unwrap\(\),/);
    assert.match(src, /title: parsed\.data\.title,/);
  });
});

describe('KT-10 regresyon: başlık dışındaki sekiz alan eski davranışta', () => {
  const FIELDS = ['description', 'complex_name', 'block_no', 'parcel_no', 'height_limit', 'seo_title', 'seo_description', 'address'];
  const old = (v) => (v.trim() === '' ? null : v.trim().replace(/[<>]/g, ''));
  test('ST-07 her alan < > işaretlerini eskisi gibi siler, boşu null yapar, etiket temizliği uygulamaz', async () => {
    const { propertyPatchSchema, locationSchema } = await import('@/modules/properties/admin');
    for (const f of FIELDS) {
      const schema = propertyPatchSchema.shape[f] ?? locationSchema.shape?.[f] ?? null;
      assert.ok(schema, `${f} şemada yok`);
      for (const v of ['ab', '<b>x</b>', '1 < 2', '']) assert.deepEqual(schema.parse(v), old(v), `${f}: ${v}`);
    }
  });
});

describe('KT-10 çıktı kaçışlaması (XSS koruması metin temizliğine dayanmaz)', () => {
  test('ST-08 JSON-LD < işaretini kaçışlar; talep e-postası tüm satırları escapeHtml ile yazar; ilan sayfası başlığı React ile basar', () => {
    assert.match(read('src/components/common/json-ld.tsx'), /JSON\.stringify\(data\)\.replace\(\/<\/g, '\\\\u003c'\)/);
    assert.match(read('src/modules/notifications/lead.ts'), /\$\{escapeHtml\(v\)\}/);
    assert.doesNotMatch(read('src/app/t/[tenant]/ilan/[slug]/page.tsx'), /dangerouslySetInnerHTML/);
  });
});
