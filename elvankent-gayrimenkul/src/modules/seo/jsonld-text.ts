import { telHref } from "@/lib/contact-links";
import { markdownToPlainText } from "@/modules/content/plain-text";

/**
 * JSON-LD metin alanları (saf; kiracı / veritabanı bağımlılığı yok, birim testlenir).
 */

/** İlan açıklaması: seoDescription öncelikli; yoksa meta açıklamayla aynı kuralla düz metin (Markdown / satır sonu yok), en çok 300 karakter */
export function listingJsonLdDescription(
  seoDescription: string | null,
  description: string | null,
): string | undefined {
  return (
    seoDescription ?? (markdownToPlainText(description ?? "", 300) || undefined)
  );
}

/** Telefon uluslararası biçimde (+90…); çevrilemeyen numara olduğu gibi kalır */
export function jsonLdTelephone(phone: string): string {
  return telHref(phone)?.replace(/^tel:/, "") ?? phone;
}

/**
 * JSON-LD adresi. Kiracının kendi adresi yoksa (siteAddress=null) baseUrl BAŞKA bir müşterinin alan adıdır; onu @id / url olarak
 * yazmak yanlış kuruluşa işaret eder. Bu durumda kiracının kendi göreli yolu kullanılır (site zaten noindex'tir).
 */
export function jsonLdUrl(tenant: { baseUrl: string; siteAddress?: string | null }, path = '/'): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return tenant.siteAddress === null ? p : `${tenant.baseUrl}${p}`;
}
