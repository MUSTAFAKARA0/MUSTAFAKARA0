/** Kök layout'ların ortak görünüm alanı ayarları (yalnızca tema rengi yüzeye göre değişir) */
export function rootViewport(themeColor: string) {
  return { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor } as const;
}

/** Kök layout'ların ortak meta verisi (her yüzey kendi meta verisine yayar) */
export const rootMetadata = { formatDetection: { telephone: false } } as const;
