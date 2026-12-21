/**
 * X-Robots-Tag kararı (dizinleme başlığı) — host'a göre, proxy'de ve statik dosya kurallarında AYNI mantık.
 *
 * Kural: production dışı ortamda (SITE_ENV≠production; demo, önizleme, yerel) her adres noindex'tir; TEK istisna
 * KARAY_HOSTS'taki alan adlarıdır (KARAYS'ın ana alan adı). Ofis (kiracı) alan adları, {slug}.{kök} adresleri,
 * platform kökü, *.vercel.app ve KARAY_HOSTS'a benzeyen ama listede olmayan adlar (karays.com.evil.test,
 * xkarays.com) noindex kalır. Karar YALNIZCA Host başlığından verilir (hostSurface → tam eşleşme); X-Forwarded-Host
 * gibi başlıklar kullanılmaz.
 *
 * Neden proxy: next.config.ts `headers()` istek adresini görür, proxy'nin sonradan /karay'a yeniden yazdığı yolu
 * görmez; ayrıca proxy yanıtına eklenen başlık yapılandırma başlığının yerine geçer ama onu SİLEMEZ. Bu yüzden
 * proxy'nin işlediği yollarda başlığı yalnız proxy verir (burada); proxy'nin atladığı statik dosya yollarında
 * next.config.ts, KARAY alan adını `missing` host koşuluyla dışarıda bırakan kural kullanır (robotsStaticHeaderRules).
 *
 * KARAY alan adında başlık YOKTUR; o adreste dizinleme KARAY ayarlarına (sayfanın robots etiketi, robots.txt,
 * site haritası) bırakılır. Ofisin kendi "dizine ekleme" tercihi (site ayarı) bu kararla değişmez.
 */
import { hostSurface, type KarayHostConfig } from './host';

export const ROBOTS_NOINDEX = 'noindex, nofollow';

/** KARAY alan adında bile dizinlenmeyecek özel yüzeyler (API, KARAY konsolu, site önizlemesi, ofis paneli, taslak önizleme) */
const PRIVATE_PREFIXES = ['/api', '/platform', '/site-onizleme', '/admin', '/onizleme'];
const isPrivatePath = (pathname: string) => PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * Bu Host için eklenecek X-Robots-Tag; null → başlık eklenmez (dizinlenebilir ortam ya da KARAY alan adı).
 * KARAY alan adında yalnız özel yüzeyler (`pathname` verilirse: /api, /platform…) noindex alır; herkese açık sayfalar açık kalır.
 */
export function robotsTagForHost(rawHost: string | null | undefined, config: KarayHostConfig, indexable: boolean, pathname?: string): string | null {
  if (indexable) return null;
  if (hostSurface(rawHost, config) !== 'karay') return ROBOTS_NOINDEX;
  return pathname !== undefined && isPrivatePath(pathname) ? ROBOTS_NOINDEX : null;
}

/**
 * Derleme uyarısı: KARAY sayfasının meta robots / canonical / site haritası DERLEME anında üretilir; KARAY_HOSTS derlemede
 * tanımlı değilken ve SITE_ENV≠production iken çıktı "paylaşılan adres, noindex" olur (karays.com dizinlenmez). Uyarı metni ya da null.
 */
export function karayHostsBuildWarning(env: Record<string, string | undefined>, indexable: boolean): string | null {
  if (indexable || (env.KARAY_HOSTS ?? '').trim()) return null;
  return 'UYARI: KARAY_HOSTS derleme ortamında tanımlı değil ve SITE_ENV production değil. KARAYS sayfasının meta robots, canonical ve site haritası derleme anında üretilir; bu derlemede KARAYS sayfası noindex olur. KARAYS ana alan adı için KARAY_HOSTS hem derlemede hem çalışma zamanında tanımlı olmalıdır (docs/KARAY_SITESI.md).';
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface HeaderRule {
  source: string;
  missing?: { type: 'host'; value: string }[];
  headers: { key: string; value: string }[];
}

/**
 * Proxy'nin çalışmadığı yollar (`source`) için noindex kuralı: KARAY_HOSTS dışındaki her Host. Yapılandırma derleme
 * anında okunur (hstsStaticHeaderRules gibi). Yalnız production dışında (çağıran) kullanılır.
 */
export function robotsStaticHeaderRules(source: string, config: KarayHostConfig): HeaderRule[] {
  const headers = [{ key: 'X-Robots-Tag', value: ROBOTS_NOINDEX }];
  const hosts = [...new Set(config.karayHosts)].filter((h) => h !== 'localhost').map(escapeRegex);
  if (hosts.length === 0) return [{ source, headers }];
  return [{ source, missing: [{ type: 'host', value: `(?:${hosts.join('|')})` }], headers }];
}
