// KT-10: ilan başlığı / açıklamasındaki HTML etiketleri artık metin bırakmaz ("scriptx/script" yerine "x")
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

describe('KT-10 stripTags', () => {
  test('ST-01 etiketler silinir, içerik kalır', async () => {
    const { stripTags } = await import('@/lib/utils');
    assert.equal(stripTags('<script>x</script>'), 'x');
    assert.equal(stripTags('Satılık <b>3+1</b> daire<br/>'), 'Satılık 3+1 daire');
    assert.equal(stripTags('<img src=x onerror=alert(1)>Ev'), 'Ev');
    assert.equal(stripTags('<!-- yorum -->Ev'), 'Ev');
  });
  test('ST-02 karşılaştırma ifadesindeki metin korunur, < > işaretleri atılır', async () => {
    const { stripTags } = await import('@/lib/utils');
    assert.equal(stripTags('Bütçe < 5 milyon ve > 3 oda'), 'Bütçe  5 milyon ve  3 oda');
    assert.equal(stripTags('a<b'), 'ab');
  });
  test('ST-03 ilan başlığı şeması temizlenmiş başlığı döndürür, boş kalan başlığı reddeder', async () => {
    const { propertyPatchSchema } = await import('@/modules/properties/admin');
    const title = propertyPatchSchema.shape.title;
    assert.equal(title.parse('<script>Merkezde</script> daire'), 'Merkezde daire');
    assert.equal(title.safeParse('<b></b>xy').success, false);
  });
});
