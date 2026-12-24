import type { SeoConfig } from '@/site-config/schema';

/**
 * Dizin kararı (saf). Üst veri (site-metadata), hreflang (diller), site haritası ve robots.txt aynı kararı kullanır.
 */
export interface DizinGirdisi {
  seo: Pick<SeoConfig, 'robots'>;
  /** Ortam arama motorlarına açık mı (demo/önizleme dağıtımı kapalıdır) */
  indexable: boolean;
  /** Site yayında mı (bakım / yayında değil → noindex) */
  active: boolean;
  /** İmzalı taslak önizlemesi (her zaman noindex) */
  preview: boolean;
  /** Kiracı kendi adresinde mi açılıyor (Tenant.siteAddress dolu). false ise kanonik adres başka bir müşterinindir → noindex. Verilmezse true */
  ownAddress?: boolean;
}

/** Önizleme ve taslak sayfaları her koşulda arama motorlarına kapalıdır */
export function siteNoindex(i: DizinGirdisi): boolean {
  // Kendi adresi olmayan kiracının kanonik adresi başka müşterinin (varsayılan kiracının) alan adına düşer: dizine eklenmez
  return i.preview || !i.indexable || !i.active || i.seo.robots === 'noindex' || i.ownAddress === false;
}

/**
 * Site haritası ve robots.txt'teki "Sitemap:" satırı için: yalnız yayındaki, kendi adresinde açılan ve ofisin dizine ekleme
 * ayarı kapatılmamış site listelenir. Aksi halde harita, sayfaların kendisinin noindex dediği adresleri (veya başka bir
 * müşterinin alan adını) listeler. Demo / önizleme ortamı kararı (isIndexable) çağıranda kalır.
 */
export function siteListsSitemap(i: Pick<DizinGirdisi, 'active' | 'seo' | 'ownAddress'>): boolean {
  return i.active && i.ownAddress !== false && i.seo.robots !== 'noindex';
}
