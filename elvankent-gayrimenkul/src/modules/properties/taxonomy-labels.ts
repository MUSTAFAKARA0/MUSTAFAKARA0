import type { T } from '@/i18n/cekirdek';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';

/*
 * Veritabanı kataloğundaki adın sayfa dilindeki karşılığı. Türkçede HER ZAMAN veritabanındaki ad döner; İngilizcede çevirisi
 * olmayan (sonradan eklenmiş) kodda da veritabanındaki ad görünür. Kod (slug / key) hiçbir dilde değişmez.
 */
function katalogAdi(anahtar: string, ad: string, t: T<typeof KATALOG.tr>): string {
  return t.locale !== 'tr' && Object.hasOwn(KATALOG.tr, anahtar) ? t(anahtar as keyof typeof KATALOG.tr) : ad;
}

/** Emlak tipi (property_types) */
export const propertyTypeName = (type: { slug: string; name: string }, t: T<typeof KATALOG.tr>): string => katalogAdi(`tip.${type.slug}`, type.name, t);
/** Özellik (features) */
export const featureName = (feature: { key: string; label: string }, t: T<typeof KATALOG.tr>): string => katalogAdi(`ozellik.${feature.key}`, feature.label, t);
