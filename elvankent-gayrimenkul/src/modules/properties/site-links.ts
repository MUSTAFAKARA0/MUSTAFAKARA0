/**
 * KT-01 · Panelden ilanın sitedeki ve önizleme adreslerine bağlantı.
 *
 * Panel, ofisin sitesiyle aynı alan adında açılmayabilir (ör. panel KARAY alan adında, site ofisin kendi
 * alan adında). Göreli `/ilan/...` bağlantısı panelin alan adına gider ve orada 404 verir. Bu yüzden
 * bağlantı ofisin kendi site adresiyle (Tenant.siteAddress) mutlak üretilir. Site henüz kendi adresinde
 * açılmıyorsa (siteAddress = null) bağlantı üretilmez; arayüz düğmeyi kapalı gösterip nedenini yazar.
 */
export const PUBLIC_LISTING_STATUSES = ['published', 'sold', 'rented'] as const;

export interface ListingSiteLink {
  /** Yayındaki ilan (sitede gör) mı, yayında olmayan (önizle) mı */
  kind: 'public' | 'preview';
  /** Mutlak adres; ofisin sitesi kendi adresinde açılmıyorsa null */
  href: string | null;
}

/** Geçerli site kökü (sonunda / yok); ofisin kendi adresi yoksa ya da biçimsizse null */
function siteRoot(siteBase: string | null | undefined): string | null {
  const base = (siteBase ?? '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[^/\s]+$/i.test(base) ? base : null;
}

/**
 * Panelden ofis sitesindeki bir yola mutlak bağlantı (blog, bölge, sabit sayfa, sunum, QR, site haritası).
 * `siteBase` her zaman Tenant.siteAddress'tir; `baseUrl` DEĞİL: kendi adresi olmayan ofiste baseUrl varsayılan
 * kiracının (başka bir müşterinin) alan adıdır. Adres yoksa null döner; arayüz bağlantı yerine nedenini yazar.
 */
export function officeSiteHref(siteBase: string | null | undefined, path: string): string | null {
  const base = siteRoot(siteBase);
  return base ? `${base}${path.startsWith('/') ? path : `/${path}`}` : null;
}

/** Arama sonucu önizlemesindeki alan adı; ofisin kendi adresi yoksa başka ofisin adı yerine durum yazılır */
export function officeSiteHost(siteBase: string | null | undefined): string {
  const base = siteRoot(siteBase);
  return base ? new URL(base).host : 'site adresi bekleniyor';
}

export function listingSiteLink(
  siteBase: string | null | undefined,
  /** offSite: satılmış ve siteden kalkmış ilan (closed-day.ts); sitedeki sayfası 404'tür, önizleme verilir */
  listing: { status: string; slug: string; id: string; offSite?: boolean },
): ListingSiteLink {
  const kind = !listing.offSite && (PUBLIC_LISTING_STATUSES as readonly string[]).includes(listing.status) ? 'public' : 'preview';
  const path =
    kind === 'public' ? `/ilan/${encodeURIComponent(listing.slug)}` : `/onizleme/ilan/${encodeURIComponent(listing.id)}`;
  return { kind, href: officeSiteHref(siteBase, path) };
}

/** Site adresi yokken düğmenin yanında gösterilecek açıklama */
export const SITE_ADDRESS_MISSING_HINT = 'Ofis sitesi henüz kendi adresinde yayında değil; alan adı ayarlandığında bağlantı açılır.';

/** Kapalı bağlantı düğmesinin yanında HER ZAMAN görünen kısa neden (ipucu dokunmatikte ve klavyede okunamaz) */
export const SITE_ADDRESS_MISSING_NOTE = 'Site adresi ayarlı değil';

/** Birincil alan adını yalnız site ayarı yetkisi (settings.manage) olan kullanıcı değiştirebilir */
function addressNextStep(canManageSite: boolean): string {
  return canManageSite ? 'Site yönetimi › Alan Adı bölümünden birincil alan adını ayarlayın.' : 'Birincil alan adının ayarlanması için ofis yöneticinize iletin.';
}

/** QR kod / broşür: adres yokken kod üretilmez (basılı kod başka ofisin sitesine giderdi) */
export function qrAddressMissing(canManageSite: boolean): string {
  return `Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden QR kod üretilmedi. ${addressNextStep(canManageSite)}`;
}

/** Sunum (seçki) bağlantısı: adres yokken üretilmez */
export function presentationAddressMissing(canManageSite: boolean): string {
  return `Ofis sitenizin birincil alan adı henüz ayarlı değil; bu yüzden paylaşım bağlantısı gösterilmiyor. ${addressNextStep(canManageSite)}`;
}
