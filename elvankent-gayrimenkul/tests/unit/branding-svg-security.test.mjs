/**
 * A4 — Marka görseli SVG güvenliği (src/lib/svg-logo.ts, src/modules/media/branding.ts).
 * SVG yalnız logo / mobil logo / site simgesinde seçilebilir ve yükleyenin tarayıcısında PNG'ye çevrilir; betik, olay niteliği,
 * dış bağlantı, gömülü içerik ve varlık tanımı (XXE) içeren dosya çevrilmeden reddedilir. Sunucu hiçbir SVG'yi çözücüye vermez.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fitInside, isSvgFile, SVG_LOGO_BOX, svgLogoCanvas, svgLogoProblem, svgLogoSize, toUploadableLogo } from '@/lib/svg-logo';
import { processBranding, BrandingError } from '@/modules/media/branding';

const svg = (inner, attrs = '') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="240" height="80" viewBox="0 0 240 80"${attrs}>${inner}</svg>`);
const PLAIN = '<rect width="240" height="80" fill="#0a5"/><circle cx="40" cy="40" r="30" fill="#fff"/>';
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const rejects = (kind, input) => assert.match(svgLogoProblem(input.toString('utf8'), input.length) ?? '', /güvenlik nedeniyle/, kind);

describe('SVG güvenliği — kabul', () => {
  test('SVG-01 düz çizim, belge içi bağlantı ve gradyan kabul edilir', () => {
    const inner = '<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient><path id="p" d="M0 0h10v10z"/></defs>' +
      '<rect width="240" height="80" fill="url(#g)"/><use href="#p"/><use xlink:href="#p"/>';
    for (const s of [svg(PLAIN), svg(inner)]) assert.equal(svgLogoProblem(s.toString('utf8'), s.length), null);
  });
  test('SVG-02 ölçü viewBox ya da width / height ile bulunur; oran korunarak kutuya sığar', () => {
    const size = (a) => svgLogoSize((n) => a[n] ?? null);
    assert.deepEqual(size({ viewBox: '0 0 240 80', width: '10', height: '10' }), { width: 240, height: 80 });
    assert.deepEqual(size({ viewBox: '0,0,24,24' }), { width: 24, height: 24 });
    assert.deepEqual(size({ width: '120px', height: '60' }), { width: 120, height: 60 });
    for (const bad of [{}, { width: '100%', height: '100%' }, { viewBox: '0 0 0 10' }, { viewBox: 'x' }]) assert.deepEqual(size(bad), { width: 300, height: 150 });
    assert.deepEqual(fitInside({ width: 240, height: 80 }, SVG_LOGO_BOX.logo), { width: 1200, height: 400 });
    assert.deepEqual(fitInside({ width: 24, height: 24 }, SVG_LOGO_BOX.logo), { width: 480, height: 480 });
  });
  test('SVG-03 SVG olmayan dosyaya dokunulmaz; ana sayfa ve paylaşım görselinde SVG kabul edilmez', async () => {
    const png = new File([PNG_SIG], 'logo.png', { type: 'image/png' });
    assert.equal(await toUploadableLogo(png, 'logo'), png);
    assert.ok(isSvgFile({ type: '', name: 'Logo.SVG' }) && isSvgFile({ type: 'image/svg+xml', name: 'x' }) && !isSvgFile(png));
    for (const kind of ['hero', 'og']) await assert.rejects(toUploadableLogo(new File([svg(PLAIN)], 'a.svg'), kind), /yalnızca logo ve site simgesi/);
  });
});

describe('SVG güvenliği — ret', () => {
  const cases = [
    ['betik', svg('<script>alert(1)</script>' + PLAIN)],
    ['büyük harf betik', svg('<SCRIPT>alert(1)</SCRIPT>' + PLAIN)],
    ['onload niteliği', svg(PLAIN, ' onload="alert(1)"')],
    ['büyük harf ONCLICK', svg('<rect ONCLICK="x()" width="1" height="1"/>' + PLAIN)],
    ['satır sonundan sonra olay niteliği', svg('<rect\nonmouseover = "x()" width="1" height="1"/>')],
    ['foreignObject', svg('<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>')],
    ['dış xlink:href', svg('<a xlink:href="https://ornek.test/">' + PLAIN + '</a>')],
    ['dış href', svg('<a href="http://ornek.test/">' + PLAIN + '</a>')],
    ['javascript: bağlantısı', svg('<a href="#" xlink:title="javascript:alert(1)">' + PLAIN + '</a>')],
    ['dış use', svg('<use href="https://ornek.test/s.svg#a"/>')],
    ['image (dış görsel)', svg('<image href="#x" width="10" height="10"/>')],
    ['data: görsel', svg('<image xlink:href="data:image/png;base64,AAAA" width="10" height="10"/>')],
    ['@import', svg('<style>@import "https://ornek.test/a.css";</style>' + PLAIN)],
    ['dış url()', svg('<rect width="10" height="10" fill="url(https://ornek.test/a.svg#g)"/>')],
    ['tırnaklı dış url()', svg(`<rect width="10" height="10" style="fill:url('http://ornek.test/x')"/>`)],
  ];
  for (const [name, input] of cases) {
    test(`SVG-R ${name}`, async () => rejects('logo', input));
  }
  test('SVG-R XXE: DOCTYPE + ENTITY', async () => {
    const xxe = Buffer.from('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>&x;</text></svg>');
    await rejects('logo', xxe);
  });
  test('SVG-R yalnız DOCTYPE de reddedilir', async () => {
    await rejects('favicon', Buffer.from('<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'));
  });
});

describe('SVG güvenliği — sunucu', () => {
  test('SVG-T 1 MB üstü SVG reddedilir (zararsız içerikle bile)', () => {
    const big = svg(PLAIN + `<!-- ${'a'.repeat(1024 * 1024)} -->`);
    assert.match(svgLogoProblem(big.toString('utf8'), big.length), /çok büyük/);
  });
  test('SVG-T sunucu hiçbir SVG / XML dosyasını kabul etmez (düz, bildirimli, yorumla, boşlukla ya da BOM ile başlayan)', async () => {
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const variants = [svg(PLAIN), ...['<?xml version="1.0"?>\n', '<!-- logo -->\n', ' \n\t'].map((p) => Buffer.concat([Buffer.from(p), svg(PLAIN)])), Buffer.concat([bom, svg(PLAIN)]), Buffer.concat([bom, Buffer.from('\n<!-- x -->'), svg(PLAIN)])];
    for (const kind of ['logo', 'logo_mobile', 'favicon', 'hero', 'og']) for (const v of variants) await assert.rejects(processBranding(kind, v), (e) => e instanceof BrandingError && /SVG/.test(e.message));
    // Tanınmayan içerik de reddedilir
    const { gzipSync } = await import('node:zlib');
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(svg(PLAIN).toString('utf8'), 'utf16le')]);
    for (const v of [Buffer.concat([Buffer.alloc(2000, 0x20), svg(PLAIN)]), gzipSync(svg(PLAIN)), utf16]) await assert.rejects(processBranding('logo', v), BrandingError);
  });
  test('SVG-T çok dik ve çok yatay çizim saydam kenarla tamamlanır, sunucu en küçük ölçüden reddetmez', async () => {
    for (const kind of ['logo', 'logo_mobile', 'favicon']) for (const [width, height] of [[1, 5], [40, 1], [1, 100], [100, 1], [3, 1]]) {
      const out = fitInside({ width, height }, SVG_LOGO_BOX[kind]);
      const canvas = svgLogoCanvas(out, kind);
      assert.ok(canvas.width >= out.width && canvas.height >= out.height && canvas.width <= SVG_LOGO_BOX[kind].width && canvas.height <= SVG_LOGO_BOX[kind].height);
      const png = await sharp({ create: { ...canvas, channels: 4, background: '#0a5' } }).png().toBuffer();
      await assert.doesNotReject(processBranding(kind, png), `${kind} ${width}:${height}`);
    }
    assert.deepEqual(svgLogoCanvas({ width: 1200, height: 400 }, 'logo'), { width: 1200, height: 400 });
  });
  test('SVG-T dönüştürülen PNG sunucudan olduğu ölçüde geçer', async () => {
    const png = await sharp({ create: { width: 1200, height: 400, channels: 4, background: '#0a5' } }).png().toBuffer();
    const out = await processBranding('logo', png);
    assert.deepEqual([out.ext, out.width, out.height], ['png', 1200, 400]);
    assert.deepEqual(out.buffer.subarray(0, 8), PNG_SIG);
  });
});
