/**
 * Karşılama alanının varsayılan alt cümlesi (ofis kendi metnini yazmadıysa). Hizmet bölgesi serbest metindir ("Etimesgut ve çevresi",
 * birkaç ilçe): ad olduğu gibi yazılır, ek getirilmez.
 */
export function defaultHeroSubtitle(serviceArea: string | null | undefined): string {
  const area = (serviceArea ?? '').trim().replace(/[\s.,;:]+$/, '');
  return area ? `${area} için seçilmiş satılık ve kiralık gayrimenkuller.` : 'Seçilmiş satılık ve kiralık gayrimenkuller.';
}
