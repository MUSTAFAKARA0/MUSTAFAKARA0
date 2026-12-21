import { publicEnv } from '@/lib/env';
import { isIndexable } from '@/lib/site-env';
import { karayHostsFromEnv } from '@/platform/tenant/host';

/**
 * KARAY sayfasının kanonik adresi (istekten bağımsız → sayfa statik önbelleklenebilir).
 * KARAY_HOSTS tanımlıysa ilk alan adında kökte (https://karay.com.tr/…); aksi halde
 * platform adresinin /karay yolunda.
 */
export async function karaySiteUrl(): Promise<{ origin: string; path: (p: string) => string }> {
  const dedicated = karayHostsFromEnv(process.env.KARAY_HOSTS)[0];
  if (dedicated) return { origin: `https://${dedicated}`, path: (p) => p };
  let origin = 'http://localhost:3000';
  try {
    origin = new URL(publicEnv.siteUrl).origin;
  } catch {
    // varsayılan
  }
  return { origin, path: (p) => `/karay${p === '/' ? '' : p}` };
}

/**
 * KARAY sayfası bu dağıtımda arama motoruna açılabilir mi (ortam kararı; KARAY ayarındaki "dizine ekle" tercihi ayrıdır)?
 * KARAY_HOSTS tanımlıysa sayfa yalnız o alan adlarında sunulur (başka adreste 404) ve dizinlenme KARAY ayarlarına bağlıdır.
 * KARAY_HOSTS tanımsızsa sayfa paylaşılan platform/önizleme adresinde (/karay) sunulur: orada yalnız production dizinlenir.
 * Başlık (X-Robots-Tag, proxy), meta robots, robots.txt ve site haritası bu karara ve host kararına birlikte uyar.
 */
export function karayIndexableHere(): boolean {
  return karayHostsFromEnv(process.env.KARAY_HOSTS).length > 0 || isIndexable();
}
