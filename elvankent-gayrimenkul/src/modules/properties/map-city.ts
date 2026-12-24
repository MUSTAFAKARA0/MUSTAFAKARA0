/**
 * Harita ilk açıldığında hangi ilin ortalanacağı: eşleşen il, yoksa yalnız tek il yüklüyse o.
 * Birden çok il varken listenin ilki (alfabetik: Adana) seçilmez; çağıran genel merkeze düşer.
 */
export function initialMapCity<T>(cities: readonly T[], matches: (city: T) => boolean): T | undefined {
  return cities.find(matches) ?? (cities.length === 1 ? cities[0] : undefined);
}
