/**
 * A4 — Marka görseli SVG güvenliği (src/modules/media/branding.ts, assertSafeSvg + processBranding).
 * SVG yalnız logo / mobil logo / site simgesinde kabul edilir; betik, olay niteliği, dış bağlantı, gömülü içerik
 * ve varlık tanımı (XXE) içeren dosya reddedilir; kabul edilen SVG her zaman PNG'ye dönüştürülür (siteye SVG gitmez).
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { processBranding, BrandingError } from '@/modules/media/branding';

const svg = (inner, attrs = '') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="240" height="80" viewBox="0 0 240 80"${attrs}>${inner}</svg>`);
const PLAIN = '<rect width="240" height="80" fill="#0a5"/><circle cx="40" cy="40" r="30" fill="#fff"/>';
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function rejects(kind, input, pattern = /güvenlik nedeniyle/) {
  await assert.rejects(processBranding(kind, input), (err) => err instanceof BrandingError && pattern.test(err.message));
}

describe('SVG güvenliği — kabul', () => {
  test('SVG-01 düz vektör logo kabul edilir ve PNG olarak çıkar', async () => {
    const out = await processBranding('logo', svg(PLAIN));
    assert.equal(out.contentType, 'image/png');
    assert.equal(out.ext, 'png');
    assert.deepEqual(out.buffer.subarray(0, 8), PNG_SIG);
    assert.ok(!out.buffer.toString('latin1').includes('<svg'), 'çıktıda SVG kalmamalı');
  });
  test('SVG-02 belge içi bağlantı (#id) ve url(#gradyan) kabul edilir', async () => {
    const inner = '<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient><path id="p" d="M0 0h10v10z"/></defs>' +
      '<rect width="240" height="80" fill="url(#g)"/><use href="#p"/><use xlink:href="#p"/>';
    for (const kind of ['logo', 'logo_mobile', 'favicon']) {
      const out = await processBranding(kind, svg(inner));
      assert.equal(out.contentType, 'image/png', kind);
    }
  });
  test('SVG-03 XML bildirimiyle başlayan SVG tanınır', async () => {
    const out = await processBranding('favicon', Buffer.concat([Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n'), svg(PLAIN)]));
    assert.equal(out.contentType, 'image/png');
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

describe('SVG güvenliği — tür ve boyut', () => {
  test('SVG-T ana sayfa ve paylaşım görselinde SVG kabul edilmez', async () => {
    for (const kind of ['hero', 'og']) await rejects(kind, svg(PLAIN), /yalnızca logo ve site simgesi/);
  });
  test('SVG-T 1 MB üstü SVG reddedilir (zararsız içerikle bile)', async () => {
    const big = svg(PLAIN + `<!-- ${'a'.repeat(1024 * 1024)} -->`);
    await rejects('logo', big, /çok büyük/);
  });
  test('SVG-T yorumla başlayıp SVG denetiminden kaçan dosya tür denetiminde reddedilir', async () => {
    const sneaky = Buffer.concat([Buffer.from('<!-- logo -->\n'), svg('<script>alert(1)</script>' + PLAIN)]);
    await assert.rejects(processBranding('logo', sneaky), BrandingError);
  });
});
