/**
 * Dil öneki (saf). Türkçe adresler öneksizdir; İngilizce aynı yolun `/en` altıdır, slug çevrilmez.
 * Kodda yollar hep ÖNEKSİZ yazılır; önek yalnız burada eklenir ve ayıklanır.
 */
import type { Locale } from '@/i18n/cekirdek';

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** `/en` altında karşılığı olmayan yollar: bugünkü gibi 404 kalır (dilYolu bunları İngilizceye çevirmez). Bu dosya ziyaretçi paketine girer:
 *  yalnız konsolda olan önizleme yolu burada yazılmaz; ofis sitesinde `/en` altında da sayfası olmadığından zaten 404'tür. */
const EN_DISI = ['/onizleme', '/admin', '/api', '/platform', '/karay', '/t', '/robots.txt', '/sitemap.xml', '/site-haritasi-xml', '/manifest.webmanifest', '/site-icon'];
/** Resmî metin Türkçedir: site içi bağlantılar bu sayfalarda her dilde Türkçe adrese gider */
export const YASAL_YOLLAR = ['/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari'] as const;

/** Ziyaretçinin gördüğü yoldan dil: '/en/x' → en + '/x'. Öteki her yol (dışlananlar dahil) tr + yolun kendisi. */
export function dilYolu(pathname: string): { locale: Locale; path: string } {
  if (!under(pathname, '/en')) return { locale: 'tr', path: pathname };
  const path = pathname.slice(3) || '/';
  return EN_DISI.some((p) => under(path, p)) ? { locale: 'tr', path: pathname } : { locale: 'en', path };
}

/** Öneksiz yolun istenen dildeki adresi (dil seçici, yönlendirme): '/x' + en → '/en/x'. Yasal sayfa ayrımı yapmaz. */
export function dildekiYol(locale: Locale, path: string): string {
  return locale === 'tr' ? path : path === '/' ? '/en' : `/en${path}`;
}

/**
 * Site içi bağlantıya dil öneki. Türkçede değer aynen döner. İngilizcede değişmeyenler: dış adres, tel:/mailto:, '#', '?',
 * `/en` altında karşılığı olmayan yollar, yasal sayfalar ve zaten önekli adres (iki kez uygulanırsa sonuç aynıdır).
 */
export function dilliYol(locale: Locale, href: string): string {
  if (locale === 'tr' || !href.startsWith('/') || href.startsWith('//')) return href;
  const at = href.search(/[?#]/);
  const path = at < 0 ? href : href.slice(0, at);
  if (under(path, '/en') || [...EN_DISI, ...YASAL_YOLLAR].some((p) => under(path, p))) return href;
  return dildekiYol(locale, path) + (at < 0 ? '' : href.slice(at));
}
