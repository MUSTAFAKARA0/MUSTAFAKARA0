/**
 * Özgün fotoğraftan konum ve kişisel üst verinin silinmesi: src/modules/media/metadata.ts
 *
 *  KB-01  JPEG, PNG, WebP, AVIF: konum, kişi ve makine bilgisi kalmaz; yön, renk profili ve pikseller aynı
 *  KB-02  Dosya büyümez, ikinci temizlik dosyayı değiştirmez, temiz dosya aynen döner
 *  KB-03  JPEG: dosya sonuna eklenmiş veri ve IPTC / yorum / XMP bölümleri gider; aşamalı JPEG bozulmaz
 *  KB-04  PNG metin bölümleri gider; bozuk dosyada null döner
 *  KB-06  Sonu kesik JPEG tamamlanmış gibi gösterilmez: temizlik null döner, görsel denetimi dosyayı reddeder
 *  KB-07  Yön, sayı türü ve bayt sırası nasıl yazılmış olursa olsun korunur
 *  KB-05  Depodaki dosya: temizse dokunulmaz; değilse silinip temiz kopya yazılır; hata yolları
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import sharp from 'sharp';
import { cleanStoredOriginal, stripPrivateMetadata } from '../../src/modules/media/metadata.ts';
import { processImage } from '../../src/modules/media/processing.ts';

const SECRET = 'KisiselIz';
const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="39,55.1N" exif:note="${SECRET}"/></rdf:RDF></x:xmpmeta>`;
// Sabit gürültü: rastgele piksellerde sonu kesik JPEG'in görüntü verisi bazen kendiliğinden tam bitiyordu (KB-06 ara sıra düşerdi)
const noise = createHash('shake256', { outputLength: 90 * 60 * 3 }).update('media-metadata').digest();

/** Konum, kişi, makine bilgisi ve yön taşıyan fotoğraf */
async function photo(format, { orientation = 6, options = {} } = {}) {
  return sharp(noise, { raw: { width: 90, height: 60, channels: 3 } })
    .resize(900, 600)
    .withMetadata({ orientation })
    .withIccProfile('p3')
    .withExifMerge({ IFD0: { Artist: SECRET, Make: SECRET }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '39/1 55/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '32/1 51/1 0/1' } })
    .withXmp(XMP)
    .toFormat(format, options)
    .toBuffer();
}
const pixels = (b) => sharp(b).raw().toBuffer();
/** EXIF gövdesinde yalnız yön kaldı mı (AVIF'te boşaltılan alan sıfırdır) */
function assertOnlyOrientation(exif, orientation) {
  if (!exif) return assert.equal(orientation, 1);
  const hex = exif.toString('hex');
  assert.match(hex, new RegExp(`4d4d002a00000008000101120003000000010*${orientation}00000*$`), hex);
}

describe('Özgün fotoğraf: konum ve kişisel üst veri silinir', () => {
  for (const format of ['jpeg', 'png', 'webp', 'avif']) {
    for (const orientation of [1, 6]) {
      test(`KB-01 ${format}, yön ${orientation}`, async () => {
        const input = await photo(format, { orientation });
        const before = await sharp(input).metadata();
        assert.ok(before.exif?.includes(SECRET), 'örnek dosya kişisel bilgi taşımalı');
        assert.ok(input.includes(SECRET));

        const clean = Buffer.from(stripPrivateMetadata(input));
        assert.equal(clean.includes(SECRET), false);
        assert.equal(clean.includes('GPSLatitude'), false);
        const after = await sharp(clean, { failOn: 'warning' }).metadata();
        assertOnlyOrientation(after.exif, orientation);
        assert.equal(after.orientation ?? 1, before.orientation ?? 1);
        assert.deepEqual([after.width, after.height, after.format], [before.width, before.height, before.format]);
        assert.ok(before.icc && after.icc?.equals(before.icc), 'renk profili');
        assert.ok((await pixels(clean)).equals(await pixels(input)), 'pikseller');
        // Yayın kopyaları da aynı yönde üretilir
        const [a, b] = [await processImage(input), await processImage(clean)];
        assert.deepEqual([b.width, b.height], [a.width, a.height]);
        assert.ok(b.variants[0].buffer.equals(a.variants[0].buffer));

        assert.ok(clean.length <= input.length, 'KB-02 büyümez');
        assert.equal(stripPrivateMetadata(clean), clean, 'KB-02 ikinci kez değişmez');
      });
    }
  }

  test('KB-02 üst verisi olmayan dosya aynen döner', async () => {
    for (const format of ['jpeg', 'png', 'webp', 'avif']) {
      const plain = await sharp(noise, { raw: { width: 90, height: 60, channels: 3 } }).toFormat(format).toBuffer();
      const out = stripPrivateMetadata(plain);
      assert.ok(out === plain || (await pixels(Buffer.from(out))).equals(await pixels(plain)), format);
      if (format !== 'avif') assert.equal(out, plain, format);
    }
  });

  test('KB-03 JPEG: IPTC, yorum ve dosya sonuna eklenen görsel gider; aşamalı ve yeniden başlatma işaretli tarama bozulmaz', async () => {
    const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
    for (const options of [{ progressive: true }, { optimiseScans: true, progressive: true }, {}]) {
      const input = await photo('jpeg', { options });
      const dirty = Buffer.concat([input.subarray(0, 2), segment(0xfe, Buffer.from(`${SECRET} yorum`)), segment(0xed, Buffer.from(`Photoshop 3.0\0${SECRET}`)), input.subarray(2), await photo('jpeg'), Buffer.from(SECRET)]);
      const clean = Buffer.from(stripPrivateMetadata(dirty));
      assert.equal(clean.includes(SECRET), false);
      assert.deepEqual([...clean.subarray(-2)], [0xff, 0xd9]);
      assert.equal((await sharp(clean).metadata()).orientation, 6);
      assert.ok((await pixels(clean)).equals(await pixels(input)));
    }
  });

  test('KB-04 PNG metin bölümü gider; yarım ya da tanınmayan dosyada null', async () => {
    const plain = await sharp(noise, { raw: { width: 90, height: 60, channels: 3 } }).png().toBuffer();
    const body = Buffer.from(`tEXtAuthor\0${SECRET}`);
    const word = (n) => Buffer.from([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
    const input = Buffer.concat([plain.subarray(0, 33), word(body.length - 4), body, word(crc32(body)), plain.subarray(33), Buffer.from(SECRET)]);
    assert.ok(Buffer.from(stripPrivateMetadata(input)).equals(plain));
    assert.equal(stripPrivateMetadata(input.subarray(0, 200)), null);
    assert.equal(stripPrivateMetadata(Buffer.from('metin')), null);
    assert.equal(stripPrivateMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff])), null);
    assert.equal(stripPrivateMetadata((await photo('avif')).subarray(0, 100)), null);
  });

  test('KB-06 sonu kesik JPEG temizlikten sonra da reddedilir', async () => {
    for (const progressive of [false, true]) {
      const input = await photo('jpeg', { options: { progressive } });
      for (const length of [Math.floor(input.length * 0.6), Math.floor(input.length * 0.9), input.length - 2, input.length - 1]) {
        const cut = input.subarray(0, length);
        await assert.rejects(processImage(cut), 'ham dosya');
        const clean = stripPrivateMetadata(cut);
        // Tarayıcı, temizlenemeyen dosyayı olduğu gibi gönderir
        await assert.rejects(processImage(Buffer.from(clean ?? cut)), `${progressive ? 'aşamalı' : 'düz'}, ${length} bayt`);
        assert.equal(clean, null);
      }
    }
  });

  test('KB-07 yön her sayı türünde ve bayt sırasında korunur', async () => {
    const plain = await sharp(noise, { raw: { width: 90, height: 60, channels: 3 } }).jpeg().toBuffer();
    for (const little of [true, false]) {
      for (const [type, size] of [[1, 1], [3, 2], [4, 4]]) {
        const tiff = Buffer.alloc(26);
        const put = (value, at, bytes) => (little ? tiff.writeUIntLE(value, at, bytes) : tiff.writeUIntBE(value, at, bytes));
        tiff.write(little ? 'II' : 'MM');
        for (const [value, at, bytes] of [[42, 2, 2], [8, 4, 4], [1, 8, 2], [0x0112, 10, 2], [type, 12, 2], [1, 14, 4], [6, 18, size]]) put(value, at, bytes);
        const input = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 34]), Buffer.from('Exif\0\0'), tiff, plain.subarray(2)]);
        const name = `${little ? 'II' : 'MM'}, tür ${type}`;
        assert.equal((await sharp(input).metadata()).orientation, 6, `örnek: ${name}`);
        assert.equal((await sharp(Buffer.from(stripPrivateMetadata(input))).metadata()).orientation, 6, name);
      }
    }
  });
});

describe('KB-05 depodaki özgün dosya', () => {
  function bucket({ removeError = null, uploadErrors = 0 } = {}) {
    const calls = [];
    return {
      calls,
      remove: async (paths) => (calls.push(['remove', ...paths]), { error: removeError }),
      upload: async (path, body, options) => (calls.push(['upload', path, body, options]), { error: uploadErrors-- > 0 ? { message: 'x' } : null }),
    };
  }
  test('konum bilgisi varsa silinip aynı yola temiz kopya yazılır', async () => {
    const b = bucket();
    assert.equal(await cleanStoredOriginal(b, 'yol/original', await photo('jpeg'), 'image/jpeg'), 'clean');
    assert.deepEqual(b.calls.map((c) => [c[0], c[1]]), [['remove', 'yol/original'], ['upload', 'yol/original']]);
    assert.equal(b.calls[1][2].includes(SECRET), false);
    assert.deepEqual(b.calls[1][3], { contentType: 'image/jpeg', cacheControl: '3600', upsert: false });
  });
  test('temiz dosyaya dokunulmaz', async () => {
    const b = bucket();
    assert.equal(await cleanStoredOriginal(b, 'y', Buffer.from(stripPrivateMetadata(await photo('jpeg'))), 'image/jpeg'), 'clean');
    assert.deepEqual(b.calls, []);
  });
  test('silinemezse yazılmaz; yazma bir kez yinelenir; ikisi de olmazsa kayıp bildirilir', async () => {
    const input = await photo('jpeg');
    const stuck = bucket({ removeError: { message: 'x' } });
    assert.equal(await cleanStoredOriginal(stuck, 'y', input, 'image/jpeg'), 'kept');
    assert.equal(stuck.calls.length, 1);
    assert.equal(await cleanStoredOriginal(bucket({ uploadErrors: 1 }), 'y', input, 'image/jpeg'), 'clean');
    assert.equal(await cleanStoredOriginal(bucket({ uploadErrors: 2 }), 'y', input, 'image/jpeg'), 'lost');
    assert.equal(await cleanStoredOriginal(bucket(), 'y', Buffer.from('x'), 'image/jpeg'), 'unreadable');
  });
});
