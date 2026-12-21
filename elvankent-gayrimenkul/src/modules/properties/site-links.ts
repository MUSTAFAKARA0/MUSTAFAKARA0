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

export function listingSiteLink(
  siteBase: string | null | undefined,
  listing: { status: string; slug: string; id: string },
): ListingSiteLink {
  const kind = (PUBLIC_LISTING_STATUSES as readonly string[]).includes(listing.status) ? 'public' : 'preview';
  const base = (siteBase ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+$/i.test(base)) return { kind, href: null };
  const path =
    kind === 'public' ? `/ilan/${encodeURIComponent(listing.slug)}` : `/onizleme/ilan/${encodeURIComponent(listing.id)}`;
  return { kind, href: `${base}${path}` };
}

/** Site adresi yokken düğmenin yanında gösterilecek açıklama */
export const SITE_ADDRESS_MISSING_HINT = 'Ofis sitesi henüz kendi adresinde yayında değil; alan adı ayarlandığında bağlantı açılır.';
