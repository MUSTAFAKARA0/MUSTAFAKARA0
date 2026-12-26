import { SITE_ONLY_STATEMENT } from '@/modules/content/default-pages';

/**
 * Düzenlenebilir sayfaların boş yerleri. İki tür vardır: şirket ayarı girilmemiş otomatik alan ({{adres}}) ve ofisin karar vereceği,
 * köşeli parantezli yer ([2 yıl], [İL]). Biri kaldıkça yasal metin onaylanamaz (panel ve sunucu aynı listeyi kullanır); ziyaretçi
 * parantez yerine düz bir ifade ve taslak uyarısını görür.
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

const FIELD = /\{\{\s*([a-z_]+)\s*\}\}/g;
/** Harf içeren köşeli parantez; bağlantı metni ([metin](adres)) değildir */
const BRACKET = /\[([^[\]\n]*\p{L}[^[\]\n]*)\](?!\()/gu;
/** Eski hazır metinlerin iç notu: doldurulacak bir bilgi değildir, ziyaretçiye hiç yazılmaz */
const NOTE = /[ \t]*\[HUKUK(?:ÇU| DANIŞMANI)[^[\]\n]*\](?!\()/gu;

/** Boş kalan yerler, metindeki sırayla değil türüne göre; aynı yer bir kez */
export function openBlanks(source: string, values: Values): string[] {
  const fields = [...source.matchAll(FIELD)].filter((m) => !values[m[1]]?.trim()).map((m) => `${PLACEHOLDER_LABELS[m[1]] ?? m[1]} (şirket ayarları)`);
  const brackets = [...source.matchAll(BRACKET)].map((m) => `[${m[1]}]`);
  return [...new Set([...fields, ...brackets])];
}

/** Ziyaretçiye giden metin. `legal` olmayan sayfada köşeli parantez ofisin kendi yazımı sayılır, dokunulmaz */
export function visitorText(source: string, values: Values, legal: boolean): string {
  const text = legal ? source.replace(NOTE, '').replace(BRACKET, '(henüz belirlenmedi)') : source;
  return text.replace(FIELD, (_, key: string) => values[key]?.trim() || `(${(PLACEHOLDER_LABELS[key] ?? 'bilgi').toLocaleLowerCase('tr-TR')} henüz eklenmedi)`);
}

const FORM_TEXT = /\bform(?:lar|larla|larda|da|dan|u|un)?\b|değerleme taleb|randevu (?:taleb|tercih)|görüntülenme ve iletişim tıklama/iu;

/**
 * Kaydedilmiş yasal metin, sitenin bugünkü hâlinden farklı bir şey anlatıyor mu: kipte form ya da sayaç anlatan metin ('form'),
 * kip kapalıyken "bilgi girilecek alan yoktur" diyen metin ('no-form'). Metin değiştirilmez; panel yalnız uyarır.
 */
export function modeMismatch(body: string, siteOnly: boolean): 'form' | 'no-form' | null {
  if (siteOnly) return FORM_TEXT.test(body) ? 'form' : null;
  return body.includes(SITE_ONLY_STATEMENT) ? 'no-form' : null;
}
