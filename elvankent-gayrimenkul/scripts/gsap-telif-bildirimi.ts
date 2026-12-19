/**
 * GSAP telif / lisans bildirimlerini DERLENMİŞ parçalarda korur.
 *
 * Neden: GSAP "Standard no charge" lisansı (https://gsap.com/standard-license) bildirimlerin kaldırılmasını ya da
 * değiştirilmesini yasaklar. Next.js'in küçültücüsü (Turbopack/SWC) kaynak dosyalardaki `/*!` ile başlayan başlıkların hepsini
 * siler ve bunu kapatacak bir ayar sunmaz; küçültmeyi tümden kapatmak da başlıkların bir kısmını yine düşürür.
 *
 * Ne yapar: derleme bittikten sonra (next.config.ts › compiler.runAfterProductionCompile) GSAP KÜTÜPHANE kodu taşıyan
 * parçaları içerik izinden bulur ve o parçadaki her bileşenin başlığını node_modules'taki kaynağından AYNEN okuyup
 * parçaya geri koyar. Metni biz yazmayız: GSAP sürümü değişince başlık da kendiliğinden değişir.
 *
 * Kapsam: yalnız GSAP izi taşıyan parçalar yeniden yazılır; diğer parçalara dokunulmaz. Parça adları (içerik özeti)
 * ve sayısı sabitlenmez. Çalışma zamanı davranışı değişmez (eklenen yalnız yorumdur).
 *
 * Doğrulama: tests/unit/gsap-telif-bildirimi.test.mjs (saf işlevler) ve tests/build/gsap-telif-ciktisi.test.mjs
 * (gerçek derleme çıktısı; CI'da "Production build" adımından sonra koşar).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export interface GsapBileseni {
  /** Raporlarda görünen ad */
  ad: string;
  /** node_modules içindeki kaynak dosya (paketleyicinin çözdüğü ESM girişi); başlık buradan okunur */
  kaynak: string;
  /**
   * Küçültmeden sağ çıkan, yalnız bu kaynak dosyada geçen dizeler (ileti metni / özellik adı; yerel değişken adı değil).
   * Bir parça, bir bileşenin BÜTÜN izlerini taşıyorsa o bileşeni içeriyor sayılır. Birim testi izlerin kaynakta
   * bulunduğunu ve başka GSAP dosyasında ya da uygulama kodunda geçmediğini denetler.
   */
  izler: readonly string[];
}

export const GSAP_BILESENLERI: readonly GsapBileseni[] = [
  { ad: 'gsap-core', kaynak: 'gsap/gsap-core.js', izler: ['Missing plugin? gsap.registerPlugin()'] },
  { ad: 'CSSPlugin', kaynak: 'gsap/CSSPlugin.js', izler: ['smoothOrigin', 'svgOrigin'] },
  { ad: 'Observer', kaynak: 'gsap/Observer.js', izler: ['Please gsap.registerPlugin(Observer)'] },
  { ad: 'ScrollTrigger', kaynak: 'gsap/ScrollTrigger.js', izler: ['Please gsap.registerPlugin(ScrollTrigger)'] },
  { ad: '@gsap/react', kaynak: '@gsap/react/src/index.js', izler: ['First parameter must be a function or config object', 'contextSafe'] },
];

/** Kaynak dosyadaki GreenSock başlığı: `/*!` ile başlayan ilk blok, olduğu gibi */
export function kaynakBildirimi(kaynakMetni: string): string | null {
  for (const m of kaynakMetni.matchAll(/\/\*![\s\S]*?\*\//g)) {
    if (m[0].includes('GreenSock')) return m[0];
  }
  return null;
}

/** Bileşen adı → özgün başlık metni. Başlığı okunamayan bileşen hata verir (sessizce atlanmaz). */
export function bildirimleriOku(nodeModulesDir: string): Map<string, string> {
  const bildirimler = new Map<string, string>();
  for (const b of GSAP_BILESENLERI) {
    const dosya = path.join(nodeModulesDir, b.kaynak);
    const bildirim = existsSync(dosya) ? kaynakBildirimi(readFileSync(dosya, 'utf8')) : null;
    if (!bildirim) throw new Error(`GSAP başlığı okunamadı: node_modules/${b.kaynak}`);
    bildirimler.set(b.ad, bildirim);
  }
  return bildirimler;
}

/** Parça metninde kütüphane kodu bulunan GSAP bileşenlerinin adları */
export function parcadakiBilesenler(parca: string): string[] {
  return GSAP_BILESENLERI.filter((b) => b.izler.every((iz) => parca.includes(iz))).map((b) => b.ad);
}

/** Verilen başlıklardan parçada (aynen) bulunmayanlar */
export function eksikBildirimler(parca: string, bildirimler: readonly string[]): string[] {
  return bildirimler.filter((b) => !parca.includes(b));
}

const KAYNAK_HARITASI_SATIRI = '\n//# sourceMappingURL=';

/**
 * Eksik başlıkları parçaya ekler; hepsi varsa metni aynen döndürür (yinelenebilir).
 * Yer: parçanın başı. Parçanın sonunda kaynak haritası satırı varsa (sunucu parçaları) başlıklar o satırın hemen önüne
 * konur; böylece kodun satır/sütun konumları ve dolayısıyla kaynak haritası eşlemesi değişmez.
 */
export function bildirimEkle(parca: string, bildirimler: readonly string[]): string {
  const eksik = eksikBildirimler(parca, bildirimler);
  if (!eksik.length) return parca;
  const blok = eksik.join('\n');
  const harita = parca.lastIndexOf(KAYNAK_HARITASI_SATIRI);
  if (harita !== -1 && !parca.slice(harita + 1).trimEnd().includes('\n')) {
    return `${parca.slice(0, harita)}\n${blok}${parca.slice(harita)}`;
  }
  return `${blok}\n${parca}`;
}

function jsDosyalari(dizin: string): string[] {
  if (!existsSync(dizin)) return [];
  const sonuc: string[] = [];
  for (const giris of readdirSync(dizin, { withFileTypes: true })) {
    const yol = path.join(dizin, giris.name);
    if (giris.isDirectory()) sonuc.push(...jsDosyalari(yol));
    else if (giris.isFile() && giris.name.endsWith('.js')) sonuc.push(yol);
  }
  return sonuc.sort();
}

export interface GsapParcaRaporu {
  /** Çıktı dizinine göre yol (ör. static/chunks/abc.js) */
  dosya: string;
  /** istemci: tarayıcıya giden parça (static/chunks); sunucu: sunucu tarafı işleme parçası (server) */
  taraf: 'istemci' | 'sunucu';
  bilesenler: string[];
  /** Bu çağrıda eklenen başlıkların bileşen adları (yaz: false iken hep boş) */
  eklenen: string[];
  /** Çağrı sonunda parçada hâlâ bulunmayan başlıkların bileşen adları */
  eksik: string[];
}

export interface GsapBildirimRaporu {
  taranan: number;
  parcalar: GsapParcaRaporu[];
}

/**
 * Derleme çıktısını tarar. `yaz: true` eksik başlıkları ekler; `yaz: false` yalnız denetler (dosya yazmaz).
 * Taranan yerler: <distDir>/static/chunks (tarayıcı) ve <distDir>/server (sunucu). Önbellek ve diğer klasörler taranmaz.
 */
export function gsapBildirimleriniIsle({ projectDir, distDir, yaz }: { projectDir: string; distDir: string; yaz: boolean }): GsapBildirimRaporu {
  const cikti = path.resolve(projectDir, distDir);
  const bildirimler = bildirimleriOku(path.join(projectDir, 'node_modules'));
  const hedefler = [
    { taraf: 'istemci' as const, dizin: path.join(cikti, 'static', 'chunks') },
    { taraf: 'sunucu' as const, dizin: path.join(cikti, 'server') },
  ];
  const rapor: GsapBildirimRaporu = { taranan: 0, parcalar: [] };
  for (const { taraf, dizin } of hedefler) {
    for (const yol of jsDosyalari(dizin)) {
      rapor.taranan++;
      const metin = readFileSync(yol, 'utf8');
      const bilesenler = parcadakiBilesenler(metin);
      if (!bilesenler.length) continue;
      const beklenen = bilesenler.map((ad) => bildirimler.get(ad) as string);
      const onceEksik = bilesenler.filter((ad) => !metin.includes(bildirimler.get(ad) as string));
      let son = metin;
      if (yaz && onceEksik.length) {
        son = bildirimEkle(metin, beklenen);
        writeFileSync(yol, son);
      }
      rapor.parcalar.push({
        dosya: path.relative(cikti, yol).split(path.sep).join('/'),
        taraf,
        bilesenler,
        eklenen: yaz ? onceEksik : [],
        eksik: bilesenler.filter((ad) => !son.includes(bildirimler.get(ad) as string)),
      });
    }
  }
  return rapor;
}
