/** Son sözcük (ya da kesme işaretinden sonraki ek) küçük harfle başlayıp bulunma ekiyle biter: "genelinde", "Ankara'da". Niğde bir addır, ek değildir */
const LOCATIVE = /(?:^|[\s,'’])(?=\p{Ll})\p{L}*[dt][ea]$/u;

/**
 * Karşılama alanının varsayılan alt cümlesi (ofis kendi metnini yazmadıysa). Hizmet bölgesi serbest metindir ("Etimesgut ve çevresi",
 * birkaç ilçe): ad olduğu gibi yazılır, ek getirilmez. Bölge "… genelinde" gibi zaten ekliyse "için" yazılmaz.
 */
export function defaultHeroSubtitle(serviceArea: string | null | undefined): string {
  const area = (serviceArea ?? '').trim().replace(/[\s.,;:]+$/, '');
  if (!area) return 'Seçilmiş satılık ve kiralık gayrimenkuller.';
  return `${area}${LOCATIVE.test(area.normalize('NFC')) ? '' : ' için'} seçilmiş satılık ve kiralık gayrimenkuller.`;
}
