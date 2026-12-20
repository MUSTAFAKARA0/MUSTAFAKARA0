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
 * Sabit bileşen listesinin (GSAP_BILESENLERI) eksik kalmaması iki katmanda denetlenir:
 * - Çıktı (derleme kancası; derlemeyi düşüren TEK ölçüt budur): her GSAP kaynağı sürümünü bir kez BEYAN eder
 *   (`X.version = "3.15.1"` ya da `{ version: "3.15.1" }`; küçültme sonrası `e.version="3.15.1"` / `version:"3.15.1"`).
 *   Beyan yalnız GSAP bağlamı da taşıyan parçada sayılır (`registerPlugin` ya da `window.gsap`; GT-20 dayanağı).
 *   Bir parçada saptanan bileşenlerle açıklanamayan fazladan beyan, listede olmayan GSAP eklentisi ya da izi değişmiş
 *   bir bileşen demektir (aciklanamayan). Uygulama kodundaki serbest "3.15.1" dizesi (ör. `data-surum="3.15.1"`)
 *   beyan değildir, sayılmaz.
 * - Kaynak (yalnız birim testi, CI'da zorunlu; derlemeyi düşürmez): uygulamanın (src) bütün çalışma zamanı GSAP içe
 *   aktarımları ve bunların node_modules'ta geçişli olarak getirdiği, başlık taşıyan her GSAP dosyası listede olmalıdır
 *   (gsapIceAktarimDenetimi). Bu tarama derlemeye girmeyen (hiçbir yerden içe aktarılmayan) dosyaları da sayar; bu
 *   yüzden derleme kararı ona değil, pakete gerçekten giren koda dayanır.
 *
 * Derleme kancası (gsapTelifKancasi) gerçek bir eksiklikte hata atar ve `next build` düşer; ileti dosya/bileşeni adlandırır.
 * Kanca typescript paketine gerek duymaz (içe aktarım taraması yalnız testlerde koşar).
 *
 * Doğrulama: tests/unit/gsap-telif-bildirimi.test.mjs (saf işlevler) ve tests/build/gsap-telif-ciktisi.test.mjs
 * (gerçek derleme çıktısı; CI'da "Production build" adımından sonra koşar).
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type * as TS from 'typescript';

let tsModulu: typeof TS | null = null;
/**
 * typescript yalnız kaynak düzeyi içe aktarım taraması (birim testleri) için yüklenir; derleme kancası ve
 * next.config.ts'in yüklenmesi (`next build`, `next dev`, `next start`) bu pakete bağlanmaz.
 * Çözümleme çalışma dizininden (uygulama kökü) yapılır.
 */
function tsYukle(): typeof TS {
  if (tsModulu) return tsModulu;
  try {
    tsModulu = createRequire(path.join(process.cwd(), 'package.json'))('typescript') as typeof TS;
  } catch (error) {
    throw new Error(
      `GSAP içe aktarım taraması için "typescript" paketi (devDependency) gerekli ama ${process.cwd()} dizininden çözülemedi: ` +
        `${error instanceof Error ? error.message.split('\n')[0] : String(error)}. Uygulama kökünde \`npm ci\` çalıştırın.`,
    );
  }
  return tsModulu;
}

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
  /**
   * Sürüm beyanı taşımayan bileşenler (CSSPlugin, @gsap/react) için BAĞIMSIZ ikinci iz: birincil izden farklı, yine
   * küçültmeden sağ çıkan dizeler. Bir parça ikincil izlerin hepsini taşıyıp birincil izi taşımıyorsa bileşenin kodu
   * pakettedir ama tanınamamıştır (GSAP güncellemesiyle birincil iz değişmiş): başlığı eklenemez → derleme düşer.
   * (Sürüm beyanı taşıyan bileşenlerde bu işi beyan sayımı görür.)
   */
  yedekIzler?: readonly string[];
}

export const GSAP_BILESENLERI: readonly GsapBileseni[] = [
  { ad: 'gsap-core', kaynak: 'gsap/gsap-core.js', izler: ['Missing plugin? gsap.registerPlugin()'] },
  { ad: 'CSSPlugin', kaynak: 'gsap/CSSPlugin.js', izler: ['smoothOrigin', 'svgOrigin'], yedekIzler: ['data-svg-origin', 'O,Moz,ms,Ms,Webkit'] },
  { ad: 'Observer', kaynak: 'gsap/Observer.js', izler: ['Please gsap.registerPlugin(Observer)'] },
  { ad: 'ScrollTrigger', kaynak: 'gsap/ScrollTrigger.js', izler: ['Please gsap.registerPlugin(ScrollTrigger)'] },
  {
    ad: '@gsap/react',
    kaynak: '@gsap/react/src/index.js',
    izler: ['First parameter must be a function or config object', 'contextSafe'],
    yedekIzler: ['"dependencies"', 'revertOnUpdate'],
  },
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
    if (!existsSync(dosya)) throw new Error(`GSAP başlığı okunamadı: ${b.ad} → node_modules/${b.kaynak} dosyası yok (paket kurulu mu, dosya yolu değişti mi?)`);
    const bildirim = kaynakBildirimi(readFileSync(dosya, 'utf8'));
    if (!bildirim) throw new Error(`GSAP başlığı okunamadı: ${b.ad} → node_modules/${b.kaynak} içinde "GreenSock" geçen /*! … */ başlığı yok (biçim değişmiş olabilir)`);
    bildirimler.set(b.ad, bildirim);
  }
  return bildirimler;
}

// ── Kaynak düzeyi: uygulamanın GSAP içe aktarımları ──────────────────────────────────────────────────────────────

/** Uygulama kodunun tarandığı kökler (paketleyiciye giren kaynak yalnız src altındadır; kökte app/ ya da pages/ yok) */
export const KAYNAK_KOKLERI = ['src'] as const;
const KAYNAK_UZANTILARI = /\.(?:[cm]?[jt]sx?)$/;

export type IceAktarimTuru = 'statik' | 'yan-etki' | 'yeniden-disa' | 'dinamik' | 'require';
export interface IceAktarim {
  modul: string;
  /** 1'den başlayan satır */
  satir: number;
  tur: IceAktarimTuru;
}

/** GSAP modülü mü: `gsap`, `gsap/…`, `@gsap/…` */
export const gsapModuluMu = (modul: string): boolean => modul === 'gsap' || modul.startsWith('gsap/') || modul.startsWith('@gsap/');

/**
 * Metindeki ÇALIŞMA ZAMANI içe aktarımları (sözdizim ağacından; yorum ve dize içindeki metin sayılmaz).
 * Tür içe aktarımları (`import type`, yalnız `type` belirleyicili `import { type X }`, `export type … from`,
 * `typeof import('x')`) derlenmiş koda girmez ve sayılmaz.
 */
export function iceAktarimlariBul(metin: string, dosyaAdi = 'kaynak.ts'): IceAktarim[] {
  const ts = tsYukle();
  const tur = /\.[cm]?[jt]sx$/.test(dosyaAdi) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(dosyaAdi) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(dosyaAdi, metin, ts.ScriptTarget.Latest, true, tur);
  const sonuc: IceAktarim[] = [];
  const ekle = (dugum: TS.Node, modul: string, t: IceAktarimTuru) => sonuc.push({ modul, satir: sf.getLineAndCharacterOfPosition(dugum.getStart(sf)).line + 1, tur: t });
  const dizeMi = (d: TS.Node | undefined): d is TS.StringLiteral | TS.NoSubstitutionTemplateLiteral => !!d && (ts.isStringLiteral(d) || ts.isNoSubstitutionTemplateLiteral(d));
  const gez = (d: TS.Node): void => {
    if (ts.isImportDeclaration(d) && dizeMi(d.moduleSpecifier)) {
      const c = d.importClause;
      const yalnizTur = !!c && (c.isTypeOnly || (!c.name && !!c.namedBindings && ts.isNamedImports(c.namedBindings) && c.namedBindings.elements.length > 0 && c.namedBindings.elements.every((e) => e.isTypeOnly)));
      if (!yalnizTur) ekle(d, d.moduleSpecifier.text, c ? 'statik' : 'yan-etki');
    } else if (ts.isExportDeclaration(d) && dizeMi(d.moduleSpecifier)) {
      const yalnizTur = d.isTypeOnly || (!!d.exportClause && ts.isNamedExports(d.exportClause) && d.exportClause.elements.length > 0 && d.exportClause.elements.every((e) => e.isTypeOnly));
      if (!yalnizTur) ekle(d, d.moduleSpecifier.text, 'yeniden-disa');
    } else if (ts.isImportEqualsDeclaration(d) && !d.isTypeOnly && ts.isExternalModuleReference(d.moduleReference) && dizeMi(d.moduleReference.expression)) {
      ekle(d, d.moduleReference.expression.text, 'require');
    } else if (ts.isCallExpression(d) && dizeMi(d.arguments[0])) {
      if (d.expression.kind === ts.SyntaxKind.ImportKeyword) ekle(d, d.arguments[0].text, 'dinamik');
      else if (ts.isIdentifier(d.expression) && d.expression.text === 'require') ekle(d, d.arguments[0].text, 'require');
    }
    ts.forEachChild(d, gez);
  };
  gez(sf);
  return sonuc;
}

export interface KonumluIceAktarim extends IceAktarim {
  /** Proje köküne göre yol */
  dosya: string;
}

/** Uygulama kaynağındaki (KAYNAK_KOKLERI) bütün çalışma zamanı GSAP içe aktarımları */
export function uygulamaGsapIceAktarimlari(projectDir: string): KonumluIceAktarim[] {
  const sonuc: KonumluIceAktarim[] = [];
  const tara = (dizin: string): void => {
    if (!existsSync(dizin)) return;
    for (const g of readdirSync(dizin, { withFileTypes: true })) {
      const yol = path.join(dizin, g.name);
      if (g.isDirectory()) {
        if (g.name !== 'node_modules') tara(yol);
      } else if (g.isFile() && KAYNAK_UZANTILARI.test(g.name) && !g.name.endsWith('.d.ts')) {
        const metin = readFileSync(yol, 'utf8');
        if (!metin.includes('gsap')) continue; // hızlı ön eleme; karar sözdizim ağacından verilir
        const dosya = path.relative(projectDir, yol).split(path.sep).join('/');
        for (const i of iceAktarimlariBul(metin, g.name)) if (gsapModuluMu(i.modul)) sonuc.push({ ...i, dosya });
      }
    }
  };
  for (const kok of KAYNAK_KOKLERI) tara(path.join(projectDir, kok));
  return sonuc.sort((a, b) => a.dosya.localeCompare(b.dosya) || a.satir - b.satir);
}

/** package.json `exports` hedefinden koşullara göre yol seçer (Node çözümleme kuralı: nesne sırası, ilk uyan koşul) */
function exportsHedefi(hedef: unknown, kosullar: readonly string[]): string | null {
  if (typeof hedef === 'string') return hedef;
  if (Array.isArray(hedef)) {
    for (const h of hedef) {
      const y = exportsHedefi(h, kosullar);
      if (y) return y;
    }
    return null;
  }
  if (hedef && typeof hedef === 'object') {
    for (const [k, v] of Object.entries(hedef)) if (kosullar.includes(k)) return exportsHedefi(v, kosullar);
  }
  return null;
}

/**
 * Bir GSAP modül belirtecini node_modules'taki dosyaya çözer (paketleyicinin ESM / require koşullarıyla).
 * Çözülemezse null.
 */
export function gsapModulunuCoz(nodeModulesDir: string, modul: string, tur: IceAktarimTuru = 'statik'): string | null {
  const parcalar = modul.split('/');
  const paketAdi = modul.startsWith('@') ? parcalar.slice(0, 2).join('/') : parcalar[0];
  const alt = modul.slice(paketAdi.length); // '' ya da '/X'
  const paketDizini = path.join(nodeModulesDir, paketAdi);
  const pkgYolu = path.join(paketDizini, 'package.json');
  if (!existsSync(pkgYolu)) return null;
  const pkg = jsonOku<{ exports?: unknown; module?: string; main?: string }>(pkgYolu);
  const kosullar = tur === 'require' ? ['require', 'node', 'browser', 'default'] : ['import', 'module', 'node', 'browser', 'default'];
  let goreli: string | null = null;
  const anahtar = `.${alt}`;
  if (pkg.exports && typeof pkg.exports === 'object' && !Array.isArray(pkg.exports) && Object.keys(pkg.exports).some((k) => k.startsWith('.'))) {
    const harita = pkg.exports as Record<string, unknown>;
    if (anahtar in harita) goreli = exportsHedefi(harita[anahtar], kosullar);
    else {
      const adaylar = Object.keys(harita)
        .filter((k) => k.includes('*'))
        .map((k) => ({ k, on: k.slice(0, k.indexOf('*')), son: k.slice(k.indexOf('*') + 1) }))
        .filter(({ on, son }) => anahtar.startsWith(on) && anahtar.endsWith(son) && anahtar.length >= on.length + son.length)
        .sort((a, b) => b.on.length - a.on.length || b.k.length - a.k.length);
      if (adaylar[0]) {
        const { k, on, son } = adaylar[0];
        const y = exportsHedefi(harita[k], kosullar);
        goreli = y ? y.split('*').join(anahtar.slice(on.length, anahtar.length - son.length)) : null;
      }
    }
  } else if (pkg.exports !== undefined && !alt) {
    goreli = exportsHedefi(pkg.exports, kosullar);
  } else if (!alt) {
    goreli = (tur !== 'require' && pkg.module) || pkg.main || 'index.js';
  } else {
    goreli = `.${alt}`;
  }
  if (!goreli) return null;
  for (const aday of [goreli, `${goreli}.js`, path.join(goreli, 'index.js')]) {
    const yol = path.join(paketDizini, aday);
    if (existsSync(yol) && statSync(yol).isFile()) return yol;
  }
  return null;
}

export interface ModulBilesenleri {
  /** Modülün (geçişli olarak) getirdiği, listedeki bileşenler (GSAP_BILESENLERI sırasıyla) */
  bilesenler: string[];
  /** Geçişli olarak gelen, GreenSock başlığı taşıyan ama listede OLMAYAN dosyalar (node_modules'a göre) */
  listedeOlmayan: string[];
  /** Çözülemeyen GSAP belirteçleri */
  cozulemeyen: string[];
}

/**
 * Bir GSAP modülünün getirdiği bütün GSAP dosyalarını izler (göreli içe aktarımlar ve başka GSAP paketlerine giden
 * içe aktarımlar; `react` gibi GSAP dışı paketler izlenmez). Ör. `gsap` → gsap-core + CSSPlugin;
 * `gsap/ScrollTrigger` → ScrollTrigger + Observer; `@gsap/react` → @gsap/react + (içindeki `gsap`) gsap-core + CSSPlugin.
 */
export function modulBilesenleri(nodeModulesDir: string, modul: string, tur: IceAktarimTuru = 'statik'): ModulBilesenleri {
  const kaynakAdi = new Map(GSAP_BILESENLERI.map((b) => [path.join(nodeModulesDir, b.kaynak), b.ad]));
  const gorulen = new Set<string>();
  const bulunan = new Set<string>();
  const listedeOlmayan: string[] = [];
  const cozulemeyen: string[] = [];
  const ziyaret = (dosya: string): void => {
    if (gorulen.has(dosya)) return;
    gorulen.add(dosya);
    const metin = readFileSync(dosya, 'utf8');
    const ad = kaynakAdi.get(dosya);
    if (ad) bulunan.add(ad);
    else if (kaynakBildirimi(metin)) listedeOlmayan.push(path.relative(nodeModulesDir, dosya).split(path.sep).join('/'));
    for (const i of iceAktarimlariBul(metin, path.basename(dosya))) {
      if (i.modul.startsWith('.')) {
        const hedef = path.resolve(path.dirname(dosya), i.modul);
        const yol = [hedef, `${hedef}.js`].find((y) => existsSync(y) && statSync(y).isFile());
        if (yol) ziyaret(yol);
        else cozulemeyen.push(`${path.relative(nodeModulesDir, dosya)} → ${i.modul}`);
      } else if (gsapModuluMu(i.modul)) {
        const yol = gsapModulunuCoz(nodeModulesDir, i.modul, i.tur);
        if (yol) ziyaret(yol);
        else cozulemeyen.push(i.modul);
      }
    }
  };
  const giris = gsapModulunuCoz(nodeModulesDir, modul, tur);
  if (giris) ziyaret(giris);
  else cozulemeyen.push(modul);
  return { bilesenler: GSAP_BILESENLERI.map((b) => b.ad).filter((a) => bulunan.has(a)), listedeOlmayan, cozulemeyen };
}

export interface IceAktarimDenetimi {
  iceAktarimlar: KonumluIceAktarim[];
  /** Uygulamanın içe aktarımlarıyla derlemeye girmesi beklenen bileşenler (GSAP_BILESENLERI sırasıyla) */
  beklenenBilesenler: string[];
  /** Listede karşılığı olmayan içe aktarımlar: her satır dosya:satır, modül, sorun ve yapılacak iş */
  sorunlar: string[];
}

/**
 * Sabit bileşen listesinin eksiksizliği (kaynak düzeyi): her çalışma zamanı GSAP içe aktarımının getirdiği, başlık
 * taşıyan her GSAP dosyası GSAP_BILESENLERI'nde bulunmalıdır. Yoksa o kodun başlığı derlenmiş parçaya eklenmez.
 */
export function gsapIceAktarimDenetimi(projectDir: string): IceAktarimDenetimi {
  const nm = path.join(projectDir, 'node_modules');
  const iceAktarimlar = uygulamaGsapIceAktarimlari(projectDir);
  const beklenen = new Set<string>();
  const sorunlar: string[] = [];
  for (const i of iceAktarimlar) {
    const m = modulBilesenleri(nm, i.modul, i.tur);
    m.bilesenler.forEach((b) => beklenen.add(b));
    const yer = `${i.dosya}:${i.satir} (${i.tur}) '${i.modul}'`;
    if (m.cozulemeyen.length) sorunlar.push(`${yer}: node_modules'ta çözülemedi (${m.cozulemeyen.join(', ')}).`);
    if (m.listedeOlmayan.length) {
      sorunlar.push(
        `${yer}: GSAP_BILESENLERI'nde karşılığı olmayan GSAP kodu getiriyor → ${m.listedeOlmayan.map((d) => `node_modules/${d}`).join(', ')}. ` +
          `Ne yapılmalı: scripts/gsap-telif-bildirimi.ts › GSAP_BILESENLERI'ne bu dosya(lar) için { ad, kaynak, izler } girdisi ekleyin (izler: küçültmeden sağ çıkan, yalnız o dosyada geçen dizeler). ` +
          `Not: bu tarama dosyanın derlemeye girip girmediğine bakmaz; ${i.dosya} hiçbir yerden içe aktarılmıyorsa derlemeye girmiyor olabilir — o durumda kullanılmayan içe aktarımı kaldırın ya da yine de listeye ekleyin.`,
      );
    }
  }
  return { iceAktarimlar, beklenenBilesenler: GSAP_BILESENLERI.map((b) => b.ad).filter((a) => beklenen.has(a)), sorunlar };
}

// ── Çıktı düzeyi: GSAP sürüm beyanı sayımı ──────────────────────────────────────────────────────────────────────

/**
 * Metindeki GSAP sürüm BEYANI sayısı: tırnaksız `version` anahtarına/özelliğine atanan tırnaklı sürüm dizesi
 * (`X.version = "3.15.1"`, `{ version: "3.15.1" }`; küçültülmüş `e.version="3.15.1"`, `version:"3.15.1"`).
 * Zincirli atamada (`a.version = b.version = "3.15.1"`) bir sayılır. Serbest dize (`data-surum="3.15.1"`), JSON anahtarı
 * (`"version":"3.15.1"`), başka ad (`appVersion:"3.15.1"`) ve karşılaştırma (`version==="3.15.1"`) sayılmaz.
 */
const surumBeyaniDeseni = (surum: string): RegExp =>
  new RegExp(`(?<![\\w$"'\`])version\\s*[:=]\\s*(["'])${surum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');

export function surumBeyaniSayisi(metin: string, surum: string): number {
  return (metin.match(surumBeyaniDeseni(surum)) ?? []).length;
}

/** Sürüm beyanlarının çevresinden kısa alıntılar (her biri ±40 karakter, en çok 3) */
export function surumBeyaniAlintilari(metin: string, surum: string, en = 3): string[] {
  return [...metin.matchAll(surumBeyaniDeseni(surum))].slice(0, en).map((m) => {
    const i = m.index ?? 0;
    return `…${metin.slice(Math.max(0, i - 40), i + m[0].length + 40).replace(/\s+/g, ' ')}…`;
  });
}

/**
 * GSAP bağlamı: GSAP kütüphane kodu `registerPlugin` (çekirdek ve eklentiler) ya da `window.gsap` (eklentilerin çekirdeği
 * bulma yolu) taşır; ikisi de genel API adı olduğundan küçültmeden sağ çıkar. Sürüm beyanı yalnız bu bağlamdaki parçada
 * sayılır: aynı sürüm numarasını beyan eden GSAP dışı bir paket yanlış alarm üretmez (GT-20 dayanağı).
 */
export function gsapBaglamiVar(metin: string): boolean {
  return metin.includes('registerPlugin') || metin.includes('window.gsap');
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

/** JSON dosyası okur; bozuksa hangi dosya olduğunu söyler */
function jsonOku<T>(yol: string): T {
  try {
    return JSON.parse(readFileSync(yol, 'utf8')) as T;
  } catch (error) {
    throw new Error(`${yol}: geçersiz JSON ya da okunamadı (${error instanceof Error ? error.message : String(error)})`);
  }
}

/**
 * Dizin altındaki bütün .js dosyaları (özyinelemeli, sıralı). Sembolik bağlar İZLENMEZ (Dirent lstat bilgisi taşır: bağ
 * ne dosya ne dizin sayılır), böylece döngü ya da çıktı dışına taşma olmaz. `atlanan` adlı alt klasörlere girilmez.
 */
function jsDosyalari(dizin: string, atlanan: ReadonlySet<string> = new Set()): string[] {
  if (!existsSync(dizin)) return [];
  const sonuc: string[] = [];
  for (const giris of readdirSync(dizin, { withFileTypes: true })) {
    const yol = path.join(dizin, giris.name);
    if (giris.isDirectory()) {
      if (!atlanan.has(giris.name)) sonuc.push(...jsDosyalari(yol, atlanan));
    } else if (giris.isFile() && giris.name.endsWith('.js')) sonuc.push(yol);
  }
  return sonuc.sort();
}

/**
 * Tarayıcıya giden parçaların kökü <distDir>/static'tir; altındaki klasör düzeni sabit DEĞİLDİR:
 * - yerel `next build` / CI: static/chunks/…
 * - immutable düzen açıkken (Vercel bağdaştırıcısının varsayılanı): static/immutable/chunks/… Bu projede next.config.ts
 *   düzeni kapatır (`supportsImmutableAssets: false`): bu düzende kancanın yaptığı değişiklik Vercel'de sunulmaz, çünkü
 *   parça adı ve paylaşılan addaki dosya, kancadan ÖNCE hesaplanan içerik özetine bağlıdır.
 * Bu yüzden static altı özyinelemeli taranır; yalnız .js dosyalarına bakılır (media klasörüne hiç girilmez; css vb. elenir).
 */
const ISTEMCI_ATLANAN_KLASORLER: ReadonlySet<string> = new Set(['media']);

export interface GsapParcaRaporu {
  /** Çıktı dizinine göre GERÇEK yol (ör. static/chunks/abc.js ya da Vercel düzeninde static/immutable/chunks/abc.js) */
  dosya: string;
  /** istemci: tarayıcıya giden parça (<distDir>/static altı); sunucu: sunucu tarafı işleme parçası (<distDir>/server altı) */
  taraf: 'istemci' | 'sunucu';
  bilesenler: string[];
  /** Bu çağrıda eklenen başlıkların bileşen adları (yaz: false iken hep boş) */
  eklenen: string[];
  /** Çağrı sonunda parçada hâlâ bulunmayan başlıkların bileşen adları */
  eksik: string[];
}

export interface AciklanamayanParca {
  dosya: string;
  taraf: 'istemci' | 'sunucu';
  /** Parçadaki GSAP sürüm beyanı sayısı (yalnız GSAP bağlamı taşıyan parçada sayılır) */
  surumBeyani: number;
  /** Parçada saptanan bileşenlerin kaynaklarındaki sürüm beyanı toplamı */
  beklenen: number;
  bilesenler: string[];
  /** Parçadaki sürüm beyanlarının çevresinden kısa alıntılar (en çok 3; hangisinin açıklanamadığını bulmak için) */
  alintilar: string[];
}

export interface IziDegismisBilesen {
  dosya: string;
  taraf: 'istemci' | 'sunucu';
  /** İkincil izi parçada bulunan ama birincil izi bulunmayan bileşen */
  bilesen: string;
}

export interface IstemcideOlmayanBilesen {
  bilesen: string;
  /** Bileşenin tanındığı sunucu parçaları */
  sunucuParcalari: string[];
}

export interface GsapBildirimRaporu {
  /** Taranan .js dosyası sayısı (istemci + sunucu) */
  taranan: number;
  /** <distDir>/static altında taranan .js sayısı */
  istemciTaranan: number;
  /** <distDir>/server altında taranan .js sayısı */
  sunucuTaranan: number;
  /** İstemci .js dosyalarının bulunduğu klasörler (çıktı dizinine göre, sıralı; ör. static/chunks, static/immutable/chunks) */
  istemciKlasorleri: string[];
  parcalar: GsapParcaRaporu[];
  /**
   * Listedeki bileşenlerle açıklanamayan GSAP kodu taşıyan parçalar: her GSAP eklentisi kaynağı sürümünü bir kez beyan
   * eder; parçadaki beyan sayısı saptanan bileşenlerinkinden fazlaysa listede olmayan eklenti ya da izi değişmiş bileşen vardır.
   */
  aciklanamayan: AciklanamayanParca[];
  /** Kodu ikincil izden pakette görünen ama birincil izi eşleşmeyen (başlığı eklenemeyen) bileşenler */
  iziDegismis: IziDegismisBilesen[];
  /**
   * Sunucu parçasında tanınan ama HİÇBİR istemci parçasında bulunamayan bileşenler. GSAP tarayıcıda çalışan bir
   * kütüphanedir: sunucu parçasındaki GSAP kodu, aynı bileşenin tarayıcıya giden bir parçada da olduğunu gösterir.
   * Bulunamıyorsa istemci parçaları taranmayan bir yerdedir (çıktı düzeni değişmiş) ve başlıkları eklenmemiştir.
   * Ters yön denetlenmez: dinamik yüklenen eklentiler (Observer, ScrollTrigger) sunucu parçasında hiç olmayabilir.
   */
  istemcideYok: IstemcideOlmayanBilesen[];
}

/**
 * Derleme çıktısını tarar. `yaz: true` eksik başlıkları ekler; `yaz: false` yalnız denetler (dosya yazmaz).
 * Taranan yerler: <distDir>/static altı özyinelemeli (tarayıcı; media hariç, yalnız .js) ve <distDir>/server altı (sunucu).
 * Önbellek ve diğer klasörler taranmaz. Aynı dosya (gerçek yol) bir kez işlenir.
 */
export function gsapBildirimleriniIsle({ projectDir, distDir, yaz }: { projectDir: string; distDir: string; yaz: boolean }): GsapBildirimRaporu {
  const cikti = path.resolve(projectDir, distDir);
  const nm = path.join(projectDir, 'node_modules');
  const bildirimler = bildirimleriOku(nm);
  const surum = jsonOku<{ version: string }>(path.join(nm, 'gsap', 'package.json')).version;
  const beyanSayisi = new Map(GSAP_BILESENLERI.map((b) => [b.ad, surumBeyaniSayisi(readFileSync(path.join(nm, b.kaynak), 'utf8'), surum)]));
  const hedefler = [
    { taraf: 'istemci' as const, dizin: path.join(cikti, 'static'), atlanan: ISTEMCI_ATLANAN_KLASORLER },
    { taraf: 'sunucu' as const, dizin: path.join(cikti, 'server'), atlanan: new Set<string>() },
  ];
  const rapor: GsapBildirimRaporu = { taranan: 0, istemciTaranan: 0, sunucuTaranan: 0, istemciKlasorleri: [], parcalar: [], aciklanamayan: [], iziDegismis: [], istemcideYok: [] };
  const islenen = new Set<string>();
  const istemciKlasorleri = new Set<string>();
  for (const { taraf, dizin, atlanan } of hedefler) {
    for (const yol of jsDosyalari(dizin, atlanan)) {
      const gercek = realpathSync(yol);
      if (islenen.has(gercek)) continue; // aynı parça iki kez işlenmez
      islenen.add(gercek);
      rapor.taranan++;
      const goreli = path.relative(cikti, yol).split(path.sep).join('/');
      if (taraf === 'istemci') {
        rapor.istemciTaranan++;
        istemciKlasorleri.add(path.posix.dirname(goreli));
      } else rapor.sunucuTaranan++;
      const metin = readFileSync(yol, 'utf8');
      const bilesenler = parcadakiBilesenler(metin);
      const sayi = gsapBaglamiVar(metin) ? surumBeyaniSayisi(metin, surum) : 0;
      const beklenenSayi = bilesenler.reduce((n, ad) => n + (beyanSayisi.get(ad) ?? 0), 0);
      if (sayi > beklenenSayi) {
        rapor.aciklanamayan.push({ dosya: goreli, taraf, surumBeyani: sayi, beklenen: beklenenSayi, bilesenler, alintilar: surumBeyaniAlintilari(metin, surum) });
      }
      for (const b of GSAP_BILESENLERI) {
        if (b.yedekIzler && !bilesenler.includes(b.ad) && b.yedekIzler.every((iz) => metin.includes(iz))) rapor.iziDegismis.push({ dosya: goreli, taraf, bilesen: b.ad });
      }
      if (!bilesenler.length) continue;
      const beklenen = bilesenler.map((ad) => bildirimler.get(ad) as string);
      const onceEksik = bilesenler.filter((ad) => !metin.includes(bildirimler.get(ad) as string));
      let son = metin;
      if (yaz && onceEksik.length) {
        son = bildirimEkle(metin, beklenen);
        writeFileSync(yol, son);
      }
      rapor.parcalar.push({
        dosya: goreli,
        taraf,
        bilesenler,
        eklenen: yaz ? onceEksik : [],
        eksik: bilesenler.filter((ad) => !son.includes(bildirimler.get(ad) as string)),
      });
    }
  }
  rapor.istemciKlasorleri = [...istemciKlasorleri].sort();
  const istemcideki = new Set(rapor.parcalar.filter((p) => p.taraf === 'istemci').flatMap((p) => p.bilesenler));
  for (const b of GSAP_BILESENLERI) {
    if (istemcideki.has(b.ad)) continue;
    const sunucuParcalari = rapor.parcalar.filter((p) => p.taraf === 'sunucu' && p.bilesenler.includes(b.ad)).map((p) => p.dosya);
    if (sunucuParcalari.length) rapor.istemcideYok.push({ bilesen: b.ad, sunucuParcalari });
  }
  return rapor;
}

/**
 * Derleme kancası (next.config.ts › compiler.runAfterProductionCompile). Başlıkları ekler ve şu durumlarda HATA ATAR
 * (Next hatayı yeniden fırlatır, `next build` sıfır dışı çıkışla biter). Karar yalnız derleme ÇIKTISINA, yani pakete
 * gerçekten giren GSAP koduna dayanır; kaynak taraması (gsapIceAktarimDenetimi) birim testindedir:
 *  (i)   işleme sırasında istisna (dosya okunamadı/yazılamadı, node_modules/gsap/package.json bozuk vb.),
 *  (ii)  bir bileşenin başlığı node_modules'tan okunamadı (dosya yok / biçim değişmiş),
 *  (iii) GSAP kodu taşıyan bir parçada içerdiği bileşenin başlığı ekleme sonrası hâlâ yok,
 *  (iv)  bir parçada GSAP sürüm beyanı (GSAP bağlamıyla) var ama listedeki bileşenler bunu açıklamıyor: listede olmayan
 *        bir GSAP eklentisi pakete girmiş ya da GSAP güncellemesiyle bir bileşenin izi değişmiş (başlığı eklenemez),
 *  (v)   sürüm beyanı taşımayan bir bileşenin (CSSPlugin, @gsap/react) ikincil izi parçada var ama birincil izi yok:
 *        kodu pakette, başlığı eklenemedi (iz değişmiş),
 *  (vi)  bir bileşen sunucu parçasında tanındı ama hiçbir istemci parçasında bulunamadı: tarayıcıya giden parçalar
 *        taranmayan bir yerde (çıktı düzeni değişmiş) → başlıkları eklenmemiş olabilir. (Yalnız bu yön: GSAP tarayıcı
 *        kütüphanesidir; dinamik yüklenen eklentilerin sunucu parçasında hiç olmaması olağandır.)
 * Hata YOK: GSAP paketi kurulu değilse; çıktıda GSAP kodu yoksa (src GSAP içe aktarsa bile — ör. içe aktaran dosya
 * derlemeye girmiyor); uygulama kodunda GSAP sürüm numarası serbest dize olarak geçiyorsa.
 * Dönen değer günlüğe yazılacak tek satırlık özettir.
 */
export function gsapTelifKancasi({ projectDir, distDir }: { projectDir: string; distDir: string }): string {
  if (!existsSync(path.join(projectDir, 'node_modules', 'gsap', 'package.json'))) {
    return 'GSAP telif bildirimi: GSAP paketi kurulu değil (çıktıda GSAP kodu olamaz); yapılacak iş yok.';
  }
  const sorunlar: string[] = [];
  let rapor: GsapBildirimRaporu | null = null;
  try {
    rapor = gsapBildirimleriniIsle({ projectDir, distDir, yaz: true });
  } catch (error) {
    sorunlar.push(`[işlenemedi] ${error instanceof Error ? error.message : String(error)}`);
  }
  if (rapor) {
    for (const p of rapor.parcalar) {
      if (p.eksik.length) sorunlar.push(`[başlık eksik] ${p.dosya} (${p.taraf}): ${p.eksik.join(', ')} başlığı eklenemedi.`);
    }
    for (const a of rapor.aciklanamayan) {
      sorunlar.push(
        `[tanınmayan GSAP kodu] ${a.dosya} (${a.taraf}): ${a.surumBeyani} GSAP sürüm beyanı (version="<gsap sürümü>", GSAP bağlamında) var, ` +
          `saptanan bileşenler (${a.bilesenler.join(', ') || 'yok'}) yalnız ${a.beklenen} tanesini açıklıyor → bu parçadaki GSAP kodunun başlığı eklenemez. ` +
          'Olası neden: (1) listede olmayan bir GSAP eklentisi pakete girmiş → GSAP_BILESENLERI\'ne ekleyin; ' +
          '(2) GSAP güncellemesiyle bir bileşenin iz metni değişmiş → izleri güncelleyin (birim testi GT-04 hangisi olduğunu gösterir); ' +
          '(3) uygulama kodu ya da başka bir paket aynı parçada aynı biçimde sürüm beyan ediyor (version: "<gsap sürümü>") → o beyanı değiştirin. ' +
          `Parçadaki beyanlar: ${a.alintilar.map((x) => JSON.stringify(x)).join(' | ')}`,
      );
    }
    for (const d of rapor.iziDegismis) {
      const b = GSAP_BILESENLERI.find((x) => x.ad === d.bilesen) as GsapBileseni;
      sorunlar.push(
        `[iz değişmiş] ${d.bilesen}: ${d.dosya} (${d.taraf}) parçasında ${d.bilesen} kodu var (ikincil iz: ${(b.yedekIzler ?? []).map((i) => JSON.stringify(i)).join(' + ')}) ` +
          `ama birincil iz (${b.izler.map((i) => JSON.stringify(i)).join(' + ')}) yok → başlığı eklenemedi. GSAP güncellemesiyle iz metni değişmiş olabilir: ` +
          `scripts/gsap-telif-bildirimi.ts › GSAP_BILESENLERI'nde izleri node_modules/${b.kaynak} kaynağına göre güncelleyin (birim testi GT-04).`,
      );
    }
    const statikKlasor = path.relative(projectDir, path.resolve(projectDir, distDir, 'static')).split(path.sep).join('/');
    for (const y of rapor.istemcideYok) {
      sorunlar.push(
        `[istemcide yok] ${y.bilesen}: sunucu parçasında (${y.sunucuParcalari.join(', ')}) GSAP kodu var ama taranan ${rapor.istemciTaranan} istemci .js dosyasının ` +
          `(${statikKlasor} altı; klasörler: ${rapor.istemciKlasorleri.join(', ') || 'yok'}) hiçbirinde bulunamadı → tarayıcıya giden parçanın başlığı eklenmemiş olabilir. ` +
          'Olası neden: istemci parçaları taranmayan bir klasöre yazılıyor (Next/Vercel çıktı düzeni değişmiş) ya da bileşenin izi istemci parçasında küçültmeyle değişmiş.',
      );
    }
  }
  if (sorunlar.length) {
    throw new Error(
      `GSAP telif bildirimi: ${sorunlar.length} sorun — derleme durduruldu (GSAP lisansı bildirimlerin kaldırılmasını yasaklar).\n  - ${sorunlar.join('\n  - ')}\n` +
        '  Ayrıntı: scripts/gsap-telif-bildirimi.ts; yerelde `npm run build` ile yineleyin.',
    );
  }
  const r = rapor as GsapBildirimRaporu;
  if (!r.parcalar.length) return `GSAP telif bildirimi: ${r.taranan} parçada GSAP kodu yok; yapılacak iş yok.`;
  const eklenen = r.parcalar.reduce((n, p) => n + p.eklenen.length, 0);
  const istemciParca = r.parcalar.filter((p) => p.taraf === 'istemci').length;
  return (
    `GSAP telif bildirimi: ${r.parcalar.length} GSAP parçası (${istemciParca} istemci + ${r.parcalar.length - istemciParca} sunucu: ` +
    `${r.parcalar.map((p) => `${p.dosya}: ${p.bilesenler.join('+')}`).join('; ')}), ${eklenen} başlık eklendi; ` +
    `taranan .js: ${r.istemciTaranan} istemci (${r.istemciKlasorleri.join(', ')}) + ${r.sunucuTaranan} sunucu.`
  );
}
