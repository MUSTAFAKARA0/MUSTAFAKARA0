import { dildekiYol, YASAL_YOLLAR } from '@/i18n/yol';
import { isIndexable } from '@/lib/site-env';
import { siteNoindex } from '@/modules/seo/dizin';
import type { Tenant } from '@/platform/tenant/tenant';
import { parseSiteConfig } from '@/site-config/schema';

/**
 * Dil karşılıkları (hreflang) ve çevirisi olmayan içeriğin dizin kararı; sayfa üst verisi ve site haritası aynı kuralı kullanır.
 *
 * Çevirisi olmayan içeriğin İngilizce sayfası açılır ama `noindex, follow` alır: kanonik adresi kendisidir, hreflang ve site haritası
 * satırı yoktur. noindex ile başka adrese canonical BİRLİKTE kullanılmaz (çelişen iki işaret).
 */

/** Metni ofisin Türkçe yazdığı içerik (ilan, rehber, bölge, kurumsal) ve resmî metni Türkçe olan yasal sayfalar */
const CEVIRISIZ = ['/ilan', '/blog', '/bolgeler', '/hakkimizda', '/hizmetlerimiz', ...YASAL_YOLLAR];
/** Hiçbir dilde dizine girmeyen kişisel sayfalar; robots kararını kendileri yazar */
const KISISEL = ['/favoriler', '/karsilastir', '/s', '/koleksiyon'];

const altinda = (path: string, kokler: readonly string[]) => {
  const yol = path.split(/[?#]/)[0];
  return kokler.some((k) => yol === k || yol.startsWith(`${k}/`));
};

/** Sayfa üst verisinin kiracıdan okuduğu alanlar */
export type SayfaDili = Pick<Tenant, 'siteAddress'> & Partial<Pick<Tenant, 'locale' | 'site' | 'onizleme'>>;

/** Yayındaki sitenin İngilizcesi açık mı */
export function ingilizceYayinda(tenant: Partial<Pick<Tenant, 'site'>>): boolean {
  return tenant.site ? parseSiteConfig(tenant.site.published).header.languages.includes('en') : false;
}

/** Öneksiz yolun dil karşılıkları; sayfa iki dilde de dizine açık değilse null. `ceviriVar`: içeriğin İngilizcesi girilmişse true */
export function hreflangYollari(path: string, ceviriVar = false): { tr: string; en: string; 'x-default': string } | null {
  if (altinda(path, KISISEL) || (!ceviriVar && altinda(path, CEVIRISIZ))) return null;
  return { tr: path, en: dildekiYol('en', path), 'x-default': path };
}

function siteDizinde(tenant: SayfaDili): boolean {
  if (!tenant.site) return false;
  return !siteNoindex({ indexable: isIndexable(), active: tenant.site.status === 'active', preview: tenant.onizleme === true, seo: parseSiteConfig(tenant.site.published).seo, ownAddress: tenant.siteAddress !== null });
}

/** hreflang adresleri: yalnız İngilizcesi yayında, dizine açık sitede; sayfanın kendisi dizin dışıysa (süzgeçli liste) yazılmaz */
export function dilBaglantilari(tenant: SayfaDili, path: string, secenek?: { ceviriVar?: boolean; dizinDisi?: boolean }) {
  if (secenek?.dizinDisi || !ingilizceYayinda(tenant) || !siteDizinde(tenant)) return null;
  return hreflangYollari(path, secenek?.ceviriVar);
}

/** Çevirisi olmayan içeriğin İngilizce sayfası mı (noindex, follow). Site kapalıysa false: düzenin noindex, nofollow kararı kalır */
export function enYalnizIzlenir(tenant: SayfaDili, path: string, ceviriVar = false): boolean {
  return tenant.locale === 'en' && !ceviriVar && altinda(path, CEVIRISIZ) && siteDizinde(tenant);
}
