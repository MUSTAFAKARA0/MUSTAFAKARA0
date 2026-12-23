/** Telefon numarasını uluslararası biçime çevirir (90XXXXXXXXXX). */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `90${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `90${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('90')) return digits;
  return digits.length >= 10 ? digits : null;
}

export function telHref(raw: string | null | undefined): string | null {
  const n = normalizePhone(raw);
  return n ? `tel:+${n}` : null;
}

/** E-posta bağlantısı: adres kodlanır, bağlantıya başka alan (konu, kopya) eklenemez */
export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replace('%40', '@')}`;
}

export function whatsappHref(raw: string | null | undefined, message?: string): string | null {
  const n = normalizePhone(raw);
  if (!n) return null;
  return `https://wa.me/${n}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

/**
 * İlanın paylaşılabilir mutlak adresi. YALNIZ ofisin sitesi gerçekten kendi adresinde açılıyorsa
 * (Tenant.siteAddress: birincil alan adı, alt alan adı ya da varsayılan site) adres verir; aksi hâlde null.
 * `tenantUrl`/`baseUrl` kullanılmaz: kendi adresi olmayan ofiste baseUrl VARSAYILAN kiracının (başka bir
 * müşterinin) alan adıdır. null dönünce kopyalama tarayıcıdaki gerçek adrese, WhatsApp mesajı bağlantısız metne düşer.
 */
export function listingShareUrl(tenant: { siteAddress: string | null }, slug: string): string | null {
  const base = (tenant.siteAddress ?? '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/\s]+$/i.test(base)) return null;
  return `${base}/ilan/${slug}`;
}

/** "Merhaba, [İLAN BAŞLIĞI] ilanı hakkında bilgi almak istiyorum." + ilan no + (varsa) adres */
export function propertyWhatsappMessage(title: string, referenceNo: string, url?: string | null): string {
  const head = `Merhaba, "${title}" ilanı hakkında bilgi almak istiyorum.\nİlan no: ${referenceNo}`;
  return url ? `${head}\n${url}` : head;
}
