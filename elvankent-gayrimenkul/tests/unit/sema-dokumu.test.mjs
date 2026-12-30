/**
 * SD-xx · Tek parça şema dökümü ve kurulum sonu kontrolü.
 *
 *   SD-01  döküm güncel: başlıktaki kaynak özeti migrations + pending dosyalarıyla aynı
 *   SD-02  döküm veri içermez; başlıktaki sayılar gövdeyle aynı; "elle değiştirmeyin" yazar
 *   SD-03  son kontrolün beklenen listesi dökümle aynı tablo ve işlev sayısını taşır; sorgu yalnız okur
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOKUM, KONTROL, ayir, kaynakOzeti, kaynaklar, sayilar } from '../../scripts/sema-dokumu.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const oku = (p) => readFileSync(path.join(root, p), 'utf8');
const dokum = oku(DOKUM);
const kontrol = oku(KONTROL);

test('SD-01 şema dökümü kaynak dosyalarla güncel (değiştiyse: npm run db:sema)', () => {
  assert.match(dokum, new RegExp(`^-- Kaynak özeti \\(sha256\\): ${kaynakOzeti()}$`, 'm'));
  assert.ok(dokum.includes(`sonuncusu ${path.basename(kaynaklar().at(-1))}\n`));
});

test('SD-02 döküm veri içermez, sayıları başlığıyla aynı', () => {
  assert.match(dokum, /ELLE DEĞİŞTİRMEYİN/);
  // Satır başında INSERT / COPY yalnız işlev gövdelerinde olabilir: gövdeler atılınca hiç kalmaz
  const govdesiz = dokum.replace(/AS (\$\w*\$)[\s\S]*?\1/g, 'AS …');
  assert.doesNotMatch(govdesiz, /^\s*(INSERT INTO|COPY )/im);
  const s = sayilar(dokum);
  assert.ok(dokum.includes(`-- Sayılar: ${s.tablo} tablo, ${s.islev} işlev, ${s.kural} güvenlik kuralı, ${s.tetikleyici} tetikleyici\n`));
});

test('SD-03 son kontrol listesi dökümle aynı şemadan; sorgu yalnız okur', () => {
  const beklenen = [...ayir(kontrol, 'BEKLENEN')[1].matchAll(/^ {2}\('[0-9a-f]{32}', '([^']+)', '(.*)'\),?$/gm)];
  const say = (tur) => beklenen.filter((m) => m[1] === tur).length;
  const s = sayilar(dokum);
  assert.deepEqual([say('tablo'), say('işlev'), say('kural'), say('tetikleyici')], [s.tablo, s.islev, s.kural, s.tetikleyici]);
  for (const [, tur, ad] of beklenen) if (tur === 'tablo') assert.ok(dokum.includes(`CREATE TABLE public.${ad} (`), ad);
  const ifade = kontrol.split('\n').filter((l) => !l.startsWith('--') && !/^ {2}\('[0-9a-f]{32}'/.test(l)).join('\n').replace(/'[^']*'/g, "''");
  assert.doesNotMatch(ifade, /\b(insert|update|delete|create|alter|drop|grant|revoke|truncate|do|call|set)\b/i);
});
