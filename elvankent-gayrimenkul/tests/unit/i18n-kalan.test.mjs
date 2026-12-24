/**
 * İngilizcede Türkçe kalmasını yakalayan kalıcı denetim (birim kısmı; ekranlar: tests/e2e/dil-kalan.spec.ts).
 *
 *  KAL-01  kaynakta sözlük dışında kalan HER sabit metin istisna listesindedir (src/i18n/tasinan/istisnalar.json); sayı artarsa düşer
 *  KAL-02  istisna listesi gerçek yolları ve nedenlerini taşır; toptan atlanan (bekleyen) modül yoktur
 *  KAL-03  denetim gerçekten yakalar: bilerek bırakılan metin, artan sayı ve Türkçe kalmış çeviri
 *  KAL-04  İngilizce sözlükte Türkçe sözcük yok (Türkçe harfi olmayan "Kaydet" gibi)
 *  KAL-05  her panel ve konsol ekranı e2e taramasının listesindedir
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '@/i18n/en';
import { KONSOL_AYRINTI, KONSOL_OTURUMSUZ, KONSOL_ROTALARI, KURULUM_ROTASI, PANEL_AYRINTI, PANEL_ROTALARI } from '../support/dil-rotalari.mjs';
import { turkceIzi } from '../support/turkce-izi.mjs';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const LISTE = path.join(KOK, 'src/i18n/tasinan/istisnalar.json');
const SAYAC = path.join(KOK, 'scripts/i18n-say.mjs');
const liste = JSON.parse(readFileSync(LISTE, 'utf8'));
const { istisnalar } = liste;
const denetle = (kok, liste) => {
  const r = spawnSync('node', [SAYAC, kok, '--kalan', liste], { encoding: 'utf8' });
  return { kod: r.status, cikti: r.stderr };
};

test('KAL-01 sözlük dışındaki her metin istisna listesinde', () => {
  const r = denetle(KOK, LISTE);
  assert.equal(r.kod, 0, r.cikti);
});

test('KAL-02 istisna listesi: yol var, sayı ve neden yazılı, tekrar yok; toptan atlanan modül yok', () => {
  assert.equal(new Set(istisnalar.map((i) => i.yol)).size, istisnalar.length);
  for (const { yol, adet, neden } of istisnalar) {
    assert.ok(existsSync(path.join(KOK, yol)), yol);
    assert.ok(Number.isInteger(adet) && adet > 0, `${yol}: adet`);
    assert.ok(neden.trim().length >= 10, `${yol}: neden`);
  }
  assert.deepEqual(Object.keys(liste), ['aciklama', 'istisnalar']);
});

describe('KAL-03 denetim gerçekten yakalar', () => {
  const dene = (kaynak, istisna) => {
    const kok = mkdtempSync(path.join(tmpdir(), 'i18n-kalan-'));
    try {
      mkdirSync(path.join(kok, 'src/components/deneme'), { recursive: true });
      writeFileSync(path.join(kok, 'package.json'), '{}');
      symlinkSync(path.join(KOK, 'node_modules'), path.join(kok, 'node_modules'));
      writeFileSync(path.join(kok, 'src/components/deneme/x.tsx'), kaynak);
      writeFileSync(path.join(kok, 'liste.json'), JSON.stringify({ istisnalar: istisna }));
      return denetle(kok, path.join(kok, 'liste.json'));
    } finally {
      rmSync(kok, { recursive: true, force: true });
    }
  };
  const bir = 'export const X = () => <button aria-label="Kaydet">x</button>;';
  const iki = 'export const X = () => <button aria-label="Kaydet">Değişiklikleri sil</button>;';
  const izin = (adet) => [{ yol: 'src/components/deneme', adet, neden: 'deneme verisi' }];
  test('listede olmayan sabit metin dosyası ve satırıyla bildirilir', () => {
    const r = dene(iki, []);
    assert.equal(r.kod, 1);
    assert.match(r.cikti, /src\/components\/deneme\/x\.tsx:1 .*Kaydet/);
    assert.match(r.cikti, /Değişiklikleri sil/);
  });
  test('istisnalı dosyaya yeni metin eklenince de düşer', () => {
    assert.equal(dene(bir, izin(1)).kod, 0);
    const r = dene(iki, izin(1));
    assert.equal(r.kod, 1);
    assert.match(r.cikti, /istisna 1 metin, kaynakta 2/);
  });
  test('sözlükten okunan metin temizdir', () => {
    assert.equal(dene("export const X = ({ t }) => <button aria-label={t('kaydet')}>{t('sil')}</button>;", []).kod, 0);
  });
  test('ekran ölçütü: Türkçe harf ve sözcük yakalanır; İngilizce, sayı, adres ve izinli ad yakalanmaz', () => {
    for (const s of ['Yeni müşteri', 'Kaydet', 'Save\nTalep', '3 ilan', 'KVKK metni ve onay']) assert.ok(turkceIzi(s), s);
    for (const s of ['Save changes', '₺4,500,000 / month', '/ilan/daire-3', 'KVKK', 'ofis@example.test', 'Türkçe', 'Sale · 120 m²', 'Array']) assert.equal(turkceIzi(s), null, s);
    assert.equal(turkceIzi('Çankaya, Ankara', ['Çankaya']), null);
  });
});

test('KAL-04 İngilizce sözlükte Türkçe sözcük yok', () => {
  const kalan = Object.entries(EN).flatMap(([m, d]) =>
    Object.entries(d).flatMap(([k, v]) =>
      (typeof v === 'string' ? [v] : Object.values(v)).map((s) => [`${m}:${k}`, turkceIzi(s.replace(/\{\w+\}/g, ' '), ['Çankaya', 'Başkentray'])]).filter(([, iz]) => iz),
    ),
  );
  assert.deepEqual(kalan, []);
});

test('KAL-05 her panel ve konsol ekranı e2e dil taramasının listesinde', () => {
  const admin = path.join(KOK, 'src/app/admin');
  const ekranlar = ['(panel)', '(print)', 'kurulum'].flatMap((g) =>
    readdirSync(path.join(admin, g), { recursive: true })
      .filter((f) => /(^|\/)page\.tsx$/.test(f))
      .map((f) => `/admin/${g.startsWith('(') ? '' : `${g}/`}${f.replace(/\/?page\.tsx$/, '')}`.replace(/\/$/, '')),
  );
  assert.deepEqual([...PANEL_ROTALARI, ...PANEL_AYRINTI, KURULUM_ROTASI].sort(), ekranlar.sort());
  const konsol = readdirSync(path.join(KOK, 'src/app/platform'), { recursive: true })
    .filter((f) => /(^|\/)page\.tsx$/.test(f))
    .map((f) => `/platform/${f.replace(/\(konsol\)\/?/, '').replace(/\/?page\.tsx$/, '')}`.replace(/\/$/, ''));
  assert.deepEqual([...KONSOL_ROTALARI, ...KONSOL_AYRINTI, ...KONSOL_OTURUMSUZ].sort(), konsol.sort());
});
