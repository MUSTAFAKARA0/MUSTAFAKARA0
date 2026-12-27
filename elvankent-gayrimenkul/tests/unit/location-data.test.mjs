import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, test } from 'node:test';
import { slugify } from '../../src/lib/slug.ts';

/** KV: konum dosyaları ile bekleyen geçiş aynı veriyi taşır; veri kendi içinde tutarlıdır. */
const satirlar = (f) => readFileSync(`supabase/data/konum/${f}`, 'utf8').trim().split('\n').slice(1).map((l) => l.split(';'));
const mahalle = satirlar('mahalle_etimesgut_sincan.csv').map((r) => ({ ilce: r[1], ad: r[2], lat: r[6], lng: r[7], slug: r[8] || slugify(r[2]) }));
const ilce = satirlar('il_ilce.csv');
const sql = readFileSync('supabase/pending/20270616000001_location_data.sql', 'utf8');
const noktaPaketi = '20270622000001_neighborhood_points';
const noktaSql = readFileSync(`supabase/pending/${noktaPaketi}.sql`, 'utf8');
/** MN: noktası boşaltılan mahalleler ve beklenen değerin md5 özeti */
const bosalan = new Map([...noktaSql.matchAll(/^\s+\('([a-z-]+)', '([a-z-]+)', '([0-9a-f]{32})'\)/gm)].map((m) => [`${m[1]}/${m[2]}`, m[3]]));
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
    assert.equal(mahalle.filter((m) => m.lat).length, 8);
  });

  test('KV-U3 bütün mahalle, ilçe ve iller geçişte aynı ad, adres ve noktayla var; boşaltılan 12 mahalle ad ve adresle', () => {
    const sade = sql.replaceAll('::numeric', '');
    for (const m of mahalle) {
      if (bosalan.has(`${slugify(m.ilce)}/${m.slug}`)) {
        const satir = new RegExp(`\\('(?:${slugify(m.ilce)}', '${m.ad}', '${m.slug}|${m.slug}', '${m.ad})', [\\d.]+, [\\d.]+\\)`, 'g');
        assert.equal(sade.match(satir)?.length, 1, m.ad);
        continue;
      }
      const yeni = `('${slugify(m.ilce)}', '${m.ad}', '${m.slug}', ${sayi(m.lat)}, ${sayi(m.lng)})`;
      const eski = `('${m.slug}', '${m.ad}', ${sayi(m.lat)}, ${sayi(m.lng)})`;
      assert.equal(sade.split(yeni).length - 1 + (sade.split(eski).length - 1), 1, m.ad);
    }
    for (const r of ilce) assert.ok(sql.includes(`('${slugify(r[0])}', '${r[1]}', '${slugify(r[1])}', ${sayi(r[6])}, ${sayi(r[7])})`), `${r[0]} ${r[1]}`);
    for (const il of new Set(ilce.map((r) => `('${r[0]}', '${slugify(r[0])}', '${r[3]}')`))) assert.ok(sql.includes(il), il);
  });

  test('MN-U1 boşaltılan 12 mahalle: dosyada noktasız; beklenen özet location_data ile yazılan noktanın özeti', () => {
    assert.equal(bosalan.size, 12);
    const sade = sql.replaceAll('::numeric', '');
    for (const [anahtar, ozet] of bosalan) {
      const [ilceAdi, slug] = anahtar.split('/');
      const m = mahalle.find((x) => slugify(x.ilce) === ilceAdi && x.slug === slug);
      assert.ok(m, anahtar);
      assert.deepEqual([m.lat, m.lng], ['', ''], anahtar);
      const yazilan = sade.match(new RegExp(`\\('(?:${ilceAdi}', '${m.ad}', '${slug}|${slug}', '${m.ad})', ([\\d.]+), ([\\d.]+)\\)`));
      assert.equal(createHash('md5').update(`${yazilan[1]},${yazilan[2]}`).digest('hex'), ozet, anahtar);
    }
  });

  test('MN-U2 paketin hiçbir dosyasında koordinat yok; 01–05 aynı 12 satırı ve aynı özetleri taşır', () => {
    const dir = 'supabase/ops/neighborhood_points/';
    for (const f of [`supabase/pending/${noktaPaketi}.sql`, ...readdirSync(dir).map((x) => dir + x)]) {
      const metin = readFileSync(f, 'utf8');
      assert.doesNotMatch(metin, /\b\d{2}[.,]\d{3,}\b/, f);
      if (!f.endsWith('.sql')) continue;
      const satirlari = [...metin.matchAll(/^\s+\('([a-z-]+)', '([a-z-]+)', '([0-9a-f]{32})'\)/gm)].map((m) => [`${m[1]}/${m[2]}`, m[3]]);
      assert.deepEqual(satirlari, [...bosalan], f);
    }
  });

  test('MN-U3 tetikleyicisiz yazma yalnız ilanın iki yayın noktası sütununda; hemen ardından eski hâline döner', () => {
    for (const f of [`supabase/pending/${noktaPaketi}.sql`, 'supabase/ops/neighborhood_points/03_apply.sql', 'supabase/ops/neighborhood_points/05_rollback.sql']) {
      const metin = readFileSync(f, 'utf8').replace(/^\s*--.*$/gm, '');
      assert.equal(metin.match(/session_replication_role/g)?.length, 2, f);
      const ara = metin.match(/set local session_replication_role = replica;([\s\S]*?)set local session_replication_role = origin;/)?.[1].trim();
      assert.match(ara ?? '', /^update public\.properties p set public_latitude = i\.\w+, public_longitude = i\.\w+ from mn_ilan i where p\.id = i\.id;$/, f);
      assert.equal(metin.match(/update public\.properties\b/g)?.length, 1, f);
      assert.doesNotMatch(metin, /disable trigger|\bdelete from\b/i, f);
    }
  });

  test('KV-U4 geçiş var olan ilçe ve mahalleyi silmez, adresini (slug) değiştirmez', () => {
    assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\bdelete\b|\btruncate\b|set\s+slug/i);
  });
});
