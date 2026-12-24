import type { Metadata } from "next";
import { getT } from "#i18n";
import { SEO } from "@/i18n/tr/site/seo";

/** Sayfa SEO ayarlarının üst veriyi etkileyen alanları (site-config PageSettings'in bir parçası) */
export interface PageSeoSettings {
  seoTitle?: string | null;
  seoDescription?: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
}

/**
 * Sayfa SEO ayarlarını sayfanın varsayılanlarının üzerine uygular. Paylaşım (og/twitter) başlığı ve açıklaması çözülmüş
 * değeri izler: ogTitle > seoTitle > varsayılan (açıklama için aynı). Sayfa openGraph / twitter vermemişse ve yalnız seo
 * alanları girilmişse paylaşım nesnesi YAZILMAZ (düzendeki site görseli ve adı korunur); ogTitle / ogDescription girilmişse
 * eskiden olduğu gibi openGraph oluşturulur. İngilizce sayfada uygulanmaz: ofisin yazdığı SEO metni Türkçedir.
 */
export function applyPageSeo(
  p: PageSeoSettings | undefined,
  meta: Metadata,
): Metadata {
  if (!p || getT(SEO).locale !== "tr") return meta;
  const title = p.seoTitle ?? meta.title;
  const description = p.seoDescription ?? meta.description;
  const shareTitle = p.ogTitle || p.seoTitle || undefined;
  const shareDescription = p.ogDescription || p.seoDescription || undefined;
  const fields = {
    ...(shareTitle ? { title: shareTitle } : {}),
    ...(shareDescription ? { description: shareDescription } : {}),
  };
  const explicit = Boolean(p.ogTitle || p.ogDescription);
  const og =
    meta.openGraph || explicit
      ? { ...(meta.openGraph ?? {}), ...fields }
      : meta.openGraph;
  const twitter = meta.twitter ? { ...meta.twitter, ...fields } : meta.twitter;
  return {
    ...meta,
    title,
    description,
    ...(og ? { openGraph: og } : {}),
    ...(twitter ? { twitter } : {}),
  };
}
