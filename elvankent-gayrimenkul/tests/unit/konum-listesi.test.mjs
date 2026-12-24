import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { ayirtEt, baslik, csvOku, turOku } from '../../scripts/konum-listesi.mjs';
import { betikler, ilceKumesi, listeHazirla } from '../../scripts/mahalle-paketi.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'mahalle-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const BAS = 'il;ilce;ad;tur;belediye\n';
const hazirla = (govde) => listeHazirla(BAS + govde, ilceKumesi());

describe('Türkiye geneli mahalle listesi kuralları (uydurma veri)', () => {
  test('KL-01 aynı ilçede aynı adlı mahalleler belediyeyle, köy "köy" ekiyle ayrılır; çakışmayan ad sade kalır', () => {
    const { satirlar, hatalar } = hazirla('Adıyaman;Besni;Cumhuriyet;mahalle;Besni\nAdıyaman;Besni;Cumhuriyet;mahalle;Şambayat\nAdıyaman;Besni;Yazıbeydilli;köy;\nAdıyaman;Besni;Yazıbeydilli;mahalle;Besni\nAdıyaman;Besni;Tek;mahalle;Besni\n');
    assert.deepEqual(hatalar, []);
    assert.deepEqual(satirlar.map((s) => [s.ad, s.slug, s.tur]), [
      ['Cumhuriyet (Besni)', 'cumhuriyet-besni', 'mahalle'],
      ['Cumhuriyet (Şambayat)', 'cumhuriyet-sambayat', 'mahalle'],
      ['Yazıbeydilli', 'yazibeydilli-koy', 'koy'],
      ['Yazıbeydilli (Besni)', 'yazibeydilli-besni', 'mahalle'],
      ['Tek', 'tek', 'mahalle'],
    ]);
  });
  test('KL-02 ayrılamayan çakışma, bilinmeyen ilçe ve tür hatadır; sessiz atlanmaz', () => {
    const { hatalar } = hazirla('Adıyaman;Besni;Yeni;mahalle;Besni\nAdıyaman;Besni;Yeni;mahalle;Besni\nAdıyaman;Olmayan;A Mah;mahalle;X\nAdıyaman;Besni;Bir;mezra;Besni\n');
    assert.equal(hatalar.length, 3);
    assert.match(hatalar.join('\n'), /il \/ ilçe listede yok[\s\S]*tür mahalle ya da koy[\s\S]*ayrılamayan ad: adiyaman\/besni\/yeni-besni \(2\)/);
  });
  test('KL-03 resmî yazım korunur; yalnız boşluk sadeleşir. Tamamı büyük harf ad düzeltilir', () => {
    const { satirlar } = hazirla('Adana;Seyhan;100.Yıl;mahalle;Seyhan\nAdana;Seyhan;P.T.T;mahalle;Seyhan\nAdana;Seyhan;M.Akif Ersoy;mahalle;Seyhan\nAdana;Seyhan;İncili  Çeşme;mahalle;Seyhan\n');
    assert.deepEqual(satirlar.map((s) => s.ad), ['100.Yıl', 'P.T.T', 'M.Akif Ersoy', 'İncili Çeşme']);
    assert.deepEqual(['100.YIL', 'ISTASYON', 'İSTİKLAL (YENİ)', 'M.Akif Ersoy'].map(baslik), ['100.Yıl', 'Istasyon', 'İstiklal (Yeni)', 'M.Akif Ersoy']);
    assert.deepEqual(['Köy', '', 'Mah', 'mezra'].map(turOku), ['koy', 'mahalle', 'mahalle', null]);
  });
  test('KL-04 Etimesgut ve Sincan satırları atlanır ve sayılır', () => {
    const r = hazirla('Ankara;Etimesgut;Elvan;mahalle;Etimesgut\nAnkara;Sincan;Fatih;mahalle;Sincan\nAnkara;Çankaya;Bahçelievler;mahalle;Çankaya\n');
    assert.deepEqual([r.atlanan, r.satirlar.map((s) => s.slug), r.hatalar], [2, ['bahcelievler'], []]);
  });
  test('KL-05 betikler: tek işlem, tırnak kaçışı, silme yalnız geri alma dosyasında ve yalnız günlükteki satırlarda', () => {
    const { satirlar } = hazirla("Adana;Seyhan;D'li Ad;mahalle;Seyhan\nAdana;Seyhan;Uzak;koy;\n");
    const b = betikler(satirlar, 'uydurma');
    assert.deepEqual(Object.keys(b), ['01_preflight.sql', '02_save_state.sql', '03_apply.sql', '04_postflight.sql', '05_rollback.sql']);
    assert.match(b['03_apply.sql'], /\('adana','seyhan','D''li Ad','d-li-ad','mahalle'\)/);
    for (const f of ['03_apply.sql', '05_rollback.sql']) assert.deepEqual([b[f].match(/^begin;$/gm).length, b[f].match(/^commit;$/gm).length], [1, 1], f);
    assert.doesNotMatch(b['03_apply.sql'].replace(/^--.*$/gm, ''), /\bdelete\b|\bupdate\b/i);
    for (const f of ['01_preflight.sql', '02_save_state.sql', '04_postflight.sql']) assert.doesNotMatch(b[f].replace(/^--.*$/gm, '').replace(/'(?:[^']|'')*'/g, ''), /\b(insert|update|delete|create|drop|alter|begin)\b/i, f);
    assert.match(b['05_rollback.sql'], /s\.id in \(select neighborhood_id from public\.location_nationwide_log\)/);
  });
  test('KL-06 komut: liste depo klasörüne yazılmaz; hatalı listede dosya üretilmez', () => {
    const dosya = path.join(dir, 'l.csv');
    const kos = (cikti) => spawnSync(process.execPath, ['scripts/mahalle-paketi.mjs', `--dosya=${dosya}`, `--cikti=${cikti}`, '--kaynak=uydurma'], { encoding: 'utf8' });
    writeFileSync(dosya, `${BAS}Adana;Seyhan;Uydurma;mahalle;Seyhan\n`);
    const icerde = kos('supabase/ops/deneme-liste');
    assert.equal(icerde.status, 1);
    assert.match(icerde.stderr, /depo dışında olmalı/);
    assert.equal(kos(path.join(dir, 'iyi')).status, 0);
    assert.equal(readdirSync(path.join(dir, 'iyi')).length, 5);
    writeFileSync(dosya, `${BAS}Adana;Yok;Uydurma;mahalle;Seyhan\n`);
    assert.equal(kos(path.join(dir, 'kotu')).status, 1);
    assert.equal(readdirSync(dir).includes('kotu'), false);
  });
  test('KL-07 CSV: tırnak, virgül ayracı ve BOM', () => {
    assert.deepEqual(csvOku('\ufeffİl,İlçe\n"A ""b"", c",d\n').satirlar, [{ il: 'A "b", c', ilce: 'd' }]);
    assert.deepEqual(ayirtEt([]).kayitlar, []);
  });
});
