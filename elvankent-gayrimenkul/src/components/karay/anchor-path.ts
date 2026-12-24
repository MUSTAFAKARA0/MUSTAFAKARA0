/**
 * Tanıtım sayfasının yolu: `/karay` (paylaşılan ve önizleme adresleri) ile ayrılmış alan adındaki `/` (proxy `/karay`'a yeniden
 * yazar, tarayıcı adresi `/` kalır) AYNI sayfadır. Saf yardımcı (DOM bilmez); tests/unit/karay-anchor.test.mjs.
 */
export function karayPagePath(pathname: string): string {
  return pathname.replace(/^\/karay(?=\/|$)/, '').replace(/\/+$/, '') || '/';
}

const SAYFALAR = ['/', '/en'];

/** İki yol aynı tanıtım sayfasını mı gösteriyor (İngilizcesi, yasal sayfalar ve diğer yollar ayrı sayılır) */
export function sameKarayPage(a: string, b: string): boolean {
  return a === b || (SAYFALAR.includes(karayPagePath(a)) && karayPagePath(a) === karayPagePath(b));
}
