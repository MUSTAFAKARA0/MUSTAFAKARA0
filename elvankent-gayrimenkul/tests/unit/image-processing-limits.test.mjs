/**
 * Görsel işleme sınırları (src/modules/media/processing.ts): telefon fotoğrafları (12–48 MP, aşamalı JPEG dâhil)
 * kabul edilir; bütünüyle belleğe açılan biçimlerde çözünürlük sınırı daha düşüktür.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { inspectImage, processImage } from '@/modules/media/processing';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const photo = (width, height, progressive) =>
  sharp({ create: { width, height, channels: 3, background: '#7a9' } }).jpeg({ progressive, quality: 60 }).toBuffer();

describe('fotoğraf', () => {
  for (const [name, w, h] of [['12 MP', 4032, 3024], ['24 MP', 5712, 4284], ['48 MP', 8064, 6048]]) {
    test(`GS-01 ${name} telefon fotoğrafı kabul edilir (standart ve aşamalı JPEG)`, async () => {
      for (const progressive of [false, true]) {
        const input = await photo(w, h, progressive);
        assert.equal(Boolean((await sharp(input).metadata()).isProgressive), progressive);
        assert.deepEqual(await inspectImage(input), { mime: 'image/jpeg', width: w, height: h });
      }
    });
  }

  test('GS-02 48 MP aşamalı JPEG bütün boyutlarıyla işlenir; bellek kullanımı sınırlı kalır', async () => {
    const input = await photo(8064, 6048, true);
    const before = process.resourceUsage().maxRSS;
    const out = await processImage(input);
    assert.equal(out.width, 8064);
    assert.ok(out.variants.length >= 5);
    // Çözülen kopyalar boyutlar arasında birikmez
    const grownMb = (process.resourceUsage().maxRSS - before) / 1024;
    assert.ok(grownMb < 600, `artış ${Math.round(grownMb)} MB`);
  });

  test('GS-03 çok büyük aşamalı JPEG açıklamayla reddedilir, aynı boyutta standart JPEG kabul edilir', async () => {
    await assert.rejects(inspectImage(await photo(8126, 8000, true)), (e) => e.code === 'too_large' && /65 megapiksel/.test(e.message) && /standart/.test(e.message));
    assert.equal((await inspectImage(await photo(8126, 8000, false))).width, 8126);
  });
});

test('GS-20 görsel işlemlerinde süre sınırı vardır', () => {
  for (const f of ['src/modules/media/processing.ts', 'src/modules/media/branding.ts']) assert.match(read(f), /\.timeout\(\{ seconds: [A-Z_]+ \}\)/, f);
});
