/**
 * GSAP telif / lisans bildirimi: GERÇEK derleme çıktısının denetimi.
 *
 * `npm run build` SONRASINDA koşar (`npm run test:build`; CI'da quality işinde "Production build" adımının ardından).
 * Derleme çıktısı yoksa sessizce geçmez: ilk test açık bir iletiyle düşer.
 *
 * Kural: GSAP kütüphane kodu taşıyan HER derlenmiş parça (tarayıcı + sunucu), içerdiği her GSAP bileşeninin
 * node_modules'taki özgün `/*!` ile başlayan başlığını aynen taşımalıdır. Parça adı ve sayısı sabitlenmez.
 *
 * Tarayıcı parçaları .next/static altında ÖZYİNELEMELİ aranır: static/chunks ya da (immutable düzen açıksa)
 * static/immutable/chunks. CI bu testi iki derlemede koşar: bağdaştırıcısız ve Vercel'in modifyConfig kararını taklit eden
 * test bağdaştırıcısıyla (bkz. tests/build/vercel-duzeni-adaptoru.mjs). next.config.ts immutable düzeni kapattığından
 * ikinci koşuda GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU=static/chunks verilir ve GC-08 parçaların dağıtıma özel klasörde
 * kaldığını doğrular (ayar kaldırılırsa parçalar static/immutable/chunks'a gider ve GC-08 düşer).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { GSAP_BILESENLERI, bildirimleriOku, gsapBildirimleriniIsle } from '../../scripts/gsap-telif-bildirimi.ts';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const DIST = path.join(KOK, '.next');
const ciktiVar = existsSync(path.join(DIST, 'BUILD_ID')) && existsSync(path.join(DIST, 'static'));
const BOS_RAPOR = { taranan: 0, istemciTaranan: 0, sunucuTaranan: 0, istemciKlasorleri: [], parcalar: [], aciklanamayan: [], iziDegismis: [], istemcideYok: [] };
const rapor = ciktiVar ? gsapBildirimleriniIsle({ projectDir: KOK, distDir: DIST, yaz: false }) : BOS_RAPOR;
const istemci = rapor.parcalar.filter((p) => p.taraf === 'istemci');
const CIKTI_YOK = 'Derleme çıktısı (.next/BUILD_ID, .next/static) yok: bu test derlemeden SONRA koşar → önce `npm run build`.';
const BEKLENEN_KLASOR = (process.env.GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU ?? '').trim();

describe('GSAP telif bildirimi › derleme çıktısı', () => {
  test('GC-01 derleme çıktısı vardır (yoksa test düşer; atlanmaz)', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    assert.ok(rapor.taranan > 0, 'taranan parça yok');
    assert.ok(rapor.istemciTaranan > 0, `.next/static altında taranan istemci .js yok (klasörler: ${rapor.istemciKlasorleri.join(', ') || 'yok'})`);
    assert.ok(rapor.sunucuTaranan > 0, '.next/server altında taranan sunucu .js yok');
  });

  test('GC-02 tarayıcıya giden parçalarda GSAP bulunur: en az bir parça ve uygulamanın içe aktardığı her bileşen', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    assert.ok(istemci.length >= 1, 'GSAP içeren istemci parçası bulunamadı (bileşen izleri değişmiş olabilir)');
    for (const b of GSAP_BILESENLERI) {
      assert.ok(istemci.some((p) => p.bilesenler.includes(b.ad)), `${b.ad} hiçbir istemci parçasında bulunamadı (iz: ${b.izler.join(' + ')})`);
    }
  });

  test('GC-03 GSAP içeren HER parça (tarayıcı + sunucu) içerdiği bileşenlerin özgün başlığını aynen taşır', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    const eksikler = rapor.parcalar.filter((p) => p.eksik.length).map((p) => `${p.dosya}: ${p.eksik.join(', ')}`);
    assert.deepEqual(eksikler, [], `Telif bildirimi eksik parça(lar):\n  ${eksikler.join('\n  ')}`);
    // Rapordan bağımsız ikinci okuma: başlık metni ve satırları dosyada gerçekten var
    const bildirimler = bildirimleriOku(path.join(KOK, 'node_modules'));
    for (const p of rapor.parcalar) {
      const metin = readFileSync(path.join(DIST, p.dosya), 'utf8');
      for (const ad of p.bilesenler) assert.ok(metin.includes(bildirimler.get(ad)), `${p.dosya}: ${ad} başlığı yok`);
      const say = (parca) => metin.split(parca).length - 1;
      assert.ok(say('GreenSock. All rights reserved.') >= p.bilesenler.length, `${p.dosya}: telif satırı sayısı bileşen sayısından az`);
      assert.ok(say('https://gsap.com/standard-license') >= p.bilesenler.length, `${p.dosya}: lisans adresi satırı eksik`);
    }
  });

  test('GC-04 başlık eklenmiş parçalar geçerli JavaScript\'tir ve kaynak haritası satırı sonda kalır', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    for (const p of rapor.parcalar) {
      const metin = readFileSync(path.join(DIST, p.dosya), 'utf8');
      assert.doesNotThrow(() => new vm.Script(metin, { filename: p.dosya }), `${p.dosya}: sözdizimi bozuk`);
      if (metin.includes('\n//# sourceMappingURL=')) {
        assert.match(metin, /\n\/\/# sourceMappingURL=[^\n]+\n?$/, `${p.dosya}: kaynak haritası satırı sonda değil`);
        assert.ok(!metin.startsWith('/*!'), `${p.dosya}: kaynak haritalı parçada başlık başa konmamalı (satır kayar)`);
      }
    }
  });

  test('GC-05 çıktıda listedeki bileşenlerle açıklanamayan GSAP kodu yoktur (fazladan GSAP sürüm beyanı taşıyan parça yok)', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    const fazla = rapor.aciklanamayan.map((a) => `${a.dosya}: ${a.surumBeyani} sürüm beyanı, bileşenler (${a.bilesenler.join(', ') || 'yok'}) ${a.beklenen} tanesini açıklıyor`);
    assert.deepEqual(fazla, [], `Tanınmayan GSAP kodu (listede olmayan eklenti → GSAP_BILESENLERI'ne ekleyin; ya da izi değişmiş bileşen → izi güncelleyin):\n  ${fazla.join('\n  ')}`);
  });

  test('GC-06 izi değişmiş bileşen yoktur (ikincil izi bulunan her bileşen birincil iziyle de tanınır; başlıksız GSAP kodu yok)', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    const degismis = rapor.iziDegismis.map((d) => `${d.dosya}: ${d.bilesen}`);
    assert.deepEqual(degismis, [], `İzi değişmiş (başlığı eklenemeyen) GSAP bileşeni:\n  ${degismis.join('\n  ')}`);
  });

  test('GC-07 sunucu parçasında bulunan her GSAP bileşeni bir istemci parçasında da bulunur (istemci parçaları taranmayan bir klasörde değil)', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    const yok = rapor.istemcideYok.map((y) => `${y.bilesen} (sunucu: ${y.sunucuParcalari.join(', ')})`);
    assert.deepEqual(yok, [], `Sunucuda olup istemcide bulunamayan GSAP bileşeni (taranan ${rapor.istemciTaranan} istemci .js; klasörler: ${rapor.istemciKlasorleri.join(', ')}):\n  ${yok.join('\n  ')}`);
  });

  test('GC-08 beklenen istemci düzeni (GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU verilmişse): GSAP istemci parçalarının hepsi o klasördedir', (t) => {
    assert.ok(ciktiVar, CIKTI_YOK);
    if (!BEKLENEN_KLASOR) {
      t.diagnostic('GSAP_TELIF_BEKLENEN_ISTEMCI_KLASORU verilmedi: düzen sabitlenmez (yerel/CI varsayılanı)');
      return;
    }
    assert.ok(istemci.length >= 1, 'GSAP içeren istemci parçası yok');
    const disarida = istemci.filter((p) => !p.dosya.startsWith(`${BEKLENEN_KLASOR}/`)).map((p) => p.dosya);
    assert.deepEqual(disarida, [], `GSAP istemci parçaları ${BEKLENEN_KLASOR} altında değil (bağdaştırıcı/düzen uygulanmadı mı?)`);
  });

  test('GC-09 immutable düzen hiç oluşmaz: .next/static/immutable klasörü ve .next/immutable-static-hashes.json yoktur (ayar sessizce ezilmemiş)', () => {
    assert.ok(ciktiVar, CIKTI_YOK);
    const kalinti = [path.join(DIST, 'static', 'immutable'), path.join(DIST, 'immutable-static-hashes.json')]
      .filter((yol) => existsSync(yol))
      .map((yol) => path.relative(KOK, yol));
    assert.deepEqual(kalinti, [], `Immutable düzen çıktısı bulundu (supportsImmutableAssets: false ezilmiş ya da kaldırılmış olabilir; telif kancası özet sonrası değiştirdiği için başlıklar yayında kaybolur):\n  ${kalinti.join('\n  ')}`);
  });
});
