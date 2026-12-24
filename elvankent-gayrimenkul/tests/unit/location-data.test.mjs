import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { slugify } from '../../src/lib/slug.ts';

/** KV: konum dosyaları ile bekleyen geçiş aynı veriyi taşır; veri kendi içinde tutarlıdır. */
const satirlar = (f) => readFileSync(`supabase/data/konum/${f}`, 'utf8').trim().split('\n').slice(1).map((l) => l.split(';'));
const mahalle = satirlar('mahalle_etimesgut_sincan.csv').map((r) => ({ ilce: r[1], ad: r[2], lat: r[6], lng: r[7], slug: r[8] || slugify(r[2]) }));
const ilce = satirlar('il_ilce.csv');
const sql = readFileSync('supabase/pending/20270616000001_location_data.sql', 'utf8');
const sayi = (v) => (v === '' ? 'null' : v);

describe('konum verisi', () => {
  test('KV-U1 Etimesgut 38 resmî mahalle + Elvankent, Sincan 57; ilçe içinde yinelenen ad ya da adres yok', () => {
    const e = mahalle.filter((m) => m.ilce === 'Etimesgut');
    const s = mahalle.filter((m) => m.ilce === 'Sincan');
    assert.equal(e.length, 39);
    assert.equal(s.length, 57);
    assert.equal(e.length + s.length, mahalle.length);
    for (const liste of [e, s]) {
      assert.equal(new Set(liste.map((m) => m.slug.replaceAll('-', ''))).size, liste.length);
      assert.equal(new Set(liste.map((m) => m.ad.toLocaleLowerCase('tr-TR').replaceAll(' ', ''))).size, liste.length);
    }
  });

  test('KV-U2 nokta ya ikisi birden dolu ya ikisi birden boş; kendi ilçesinin merkezine makul uzaklıkta', () => {
    const merkez = Object.fromEntries(ilce.filter((r) => r[0] === 'Ankara').map((r) => [r[1], [Number(r[6]), Number(r[7])]]));
    const sinir = { Etimesgut: 25, Sincan: 50 };
    for (const m of mahalle) {
      assert.equal(m.lat === '', m.lng === '', m.ad);
      if (!m.lat) continue;
      const [a, b] = merkez[m.ilce];
      const km = Math.hypot((Number(m.lat) - a) * 111, (Number(m.lng) - b) * 85.2);
      assert.ok(km < sinir[m.ilce], `${m.ilce} ${m.ad}: ${km.toFixed(1)} km`);
    }
    assert.equal(mahalle.filter((m) => m.lat).length, 20);
  });

  test('KV-U3 bütün mahalle, ilçe ve iller geçişte aynı ad, adres ve noktayla var', () => {
    const sade = sql.replaceAll('::numeric', '');
    for (const m of mahalle) {
      const yeni = `('${slugify(m.ilce)}', '${m.ad}', '${m.slug}', ${sayi(m.lat)}, ${sayi(m.lng)})`;
      const eski = `('${m.slug}', '${m.ad}', ${sayi(m.lat)}, ${sayi(m.lng)})`;
      assert.equal(sade.split(yeni).length - 1 + (sade.split(eski).length - 1), 1, m.ad);
    }
    for (const r of ilce) assert.ok(sql.includes(`('${slugify(r[0])}', '${r[1]}', '${slugify(r[1])}', ${sayi(r[6])}, ${sayi(r[7])})`), `${r[0]} ${r[1]}`);
    for (const il of new Set(ilce.map((r) => `('${r[0]}', '${slugify(r[0])}', '${r[3]}')`))) assert.ok(sql.includes(il), il);
  });

  test('KV-U4 geçiş var olan ilçe ve mahalleyi silmez, adresini (slug) değiştirmez', () => {
    assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\bdelete\b|\btruncate\b|set\s+slug/i);
  });
});
