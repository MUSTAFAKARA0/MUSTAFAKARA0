/**
 * Dil değişince doldurulmuş form alanlarını yeni sayfaya taşır. YALNIZ BELLEK: kişisel veri tarayıcı deposuna, adrese ya da
 * sunucuya yazılmaz; sekme yenilenirse kaybolur. Bir kez okunur ve 60 sn sonra silinir.
 *
 * Neden gerekli: dil değişince kök düzen yeniden kurulur, form bileşeni sıfırdan başlar; JS belleği yaşar.
 * Taşınmayanlar (form toplarken ayıklar): onay kutuları (metnin dili değişir, onay yeniden verilir), bot tuzağı, süre.
 */
const OMUR_MS = 60_000;
const kutu = new Map<string, unknown>();

/** Dil seçici, adres değişmeden hemen ÖNCE yayar; açık formlar alanlarını bırakır */
export const DIL_OLAYI = 'eg:dil-degisiyor';

export function birak(id: string, veri: unknown): void {
  kutu.set(id, veri);
  setTimeout(() => {
    if (kutu.get(id) === veri) kutu.delete(id);
  }, OMUR_MS);
}

export function al<V>(id: string): V | null {
  const veri = kutu.get(id) as V | undefined;
  kutu.delete(id);
  return veri ?? null;
}
