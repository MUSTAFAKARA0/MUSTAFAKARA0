import type { Tenant } from '@/platform/tenant/tenant';

/**
 * Düzenlenebilir sayfaların boş yerleri. İki tür vardır: şirket ayarı girilmemiş otomatik alan ({{adres}}) ve ofisin karar vereceği,
 * köşeli parantezli yer ([2 yıl], [İL]). Biri kaldıkça yasal metin onaylanamaz (panel ve sunucu aynı listeyi kullanır); ziyaretçi
 * parantez yerine düz bir ifade ve taslak uyarısını görür.
 * Bu dosya panelde tarayıcıya da iner: hazır metinleri (default-pages) içe aktarmaz.
 */
type Values = Record<string, string | null | undefined>;

export const PLACEHOLDER_LABELS: Record<string, string> = {
  sirket: 'Şirket adı',
  unvan: 'Ticari unvan',
  adres: 'Adres',
  eposta: 'E-posta',
  telefon: 'Telefon',
  hizmet_bolgesi: 'Hizmet bölgesi',
};

/** Otomatik alanların şirket ayarlarındaki karşılığı */
export function placeholderValues({ settings: s }: Pick<Tenant, 'settings'>): Record<string, string | null> {
  const address = [s.address_line, s.address_district, s.address_city].filter(Boolean).join(', ');
  return {
    sirket: s.display_name,
    unvan: s.legal_name,
    adres: address || null,
    eposta: s.email,
    telefon: s.phone,
    hizmet_bolgesi: s.service_area ? `${s.service_area}` : null,
  };
}

/** Kipteki yasal metinlerin ortak cümlesi; panel, kaydedilmiş metnin hangi hâl için yazıldığını bununla tanır */
export const SITE_ONLY_STATEMENT = 'Bu sitede kişisel bilgi gireceğiniz bir alan yoktur';

const FIELD = /\{\{\s*([a-z_]+)\s*\}\}/g;
/** Harf içeren ya da yalnız nokta / çizgi / boşluk olan köşeli parantez; bağlantı metni ([metin](adres)) ve [1] dipnotu değildir */
const BRACKET = /\[([^[\]\n]*\p{L}[^[\]\n]*|[ \t.…_–—-]+)\](?!\()/gu;
/** Eski hazır metinlerin iç notu: doldurulacak bir bilgi değildir, ziyaretçiye hiç yazılmaz */
const NOTE = /[ \t]*\[HUKUK(?:ÇU| DANIŞMANI)[^[\]\n]*\](?!\()/gu;

/** Boş kalan yerler, metindeki sırayla değil türüne göre; aynı yer bir kez */
export function openBlanks(source: string, values: Values): string[] {
  const fields = [...source.matchAll(FIELD)].filter((m) => !values[m[1]]?.trim()).map((m) => `${PLACEHOLDER_LABELS[m[1]] ?? m[1]} (Marka ve Görünüm)`);
  const brackets = [...source.matchAll(BRACKET)].map((m) => `[${m[1]}]`);
  return [...new Set([...fields, ...brackets])];
}

/** Ziyaretçiye giden metin. `legal` olmayan sayfada köşeli parantez ofisin kendi yazımı sayılır, dokunulmaz */
export function visitorText(source: string, values: Values, legal: boolean): string {
  const text = legal ? source.replace(NOTE, '').replace(BRACKET, '(henüz belirlenmedi)') : source;
  return text.replace(FIELD, (_, key: string) => values[key]?.trim() || `(${(PLACEHOLDER_LABELS[key] ?? 'bilgi').toLocaleLowerCase('tr-TR')} henüz eklenmedi)`);
}

// "form" ve çekimleri (formül, format değil); "form yoktur / bulunmaz" sitede olanı anlatır
const FORM_TEXT = /(?<!\p{L})form(?:lar\p{L}*|u\p{L}*|d[ae]\p{L}*|a)?(?!\p{L})(?!\s+(?:yok|bulunma|yer alma))|değerleme taleb|randevu(?:nuz|\s+(?:taleb|tercih))|görüntülenme ve iletişim tıklama/iu;

/**
 * Kaydedilmiş yasal metin, sitenin bugünkü hâlinden farklı bir şey anlatıyor mu: kipte form ya da sayaç anlatan metin ('form'),
 * kip kapalıyken "bilgi girilecek alan yoktur" diyen metin ('no-form'). Metin değiştirilmez; panel yalnız uyarır.
 */
export function modeMismatch(body: string, siteOnly: boolean): 'form' | 'no-form' | null {
  if (siteOnly) return FORM_TEXT.test(body) ? 'form' : null;
  return body.includes(SITE_ONLY_STATEMENT) ? 'no-form' : null;
}
