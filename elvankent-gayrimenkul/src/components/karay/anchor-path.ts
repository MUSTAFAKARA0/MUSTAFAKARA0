/**
 * Tanıtım sayfasının yolu: `/karay` (paylaşılan ve önizleme adresleri) ile ayrılmış alan adındaki `/` (proxy `/karay`'a yeniden
 * yazar, tarayıcı adresi `/` kalır) AYNI sayfadır. Saf yardımcı (DOM bilmez); tests/unit/karay-anchor.test.mjs.
 */
export function karayPagePath(pathname: string): string {
  return pathname.replace(/^\/karay(?=\/|$)/, '').replace(/\/+$/, '') || '/';
}

/** İki yol aynı tanıtım sayfasını mı gösteriyor (yasal sayfalar ve diğer yollar ayrı sayılır) */
export function sameKarayPage(a: string, b: string): boolean {
  return a === b || (karayPagePath(a) === '/' && karayPagePath(b) === '/');
}
