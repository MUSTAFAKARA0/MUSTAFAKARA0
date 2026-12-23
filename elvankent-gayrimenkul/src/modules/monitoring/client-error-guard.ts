import { z } from 'zod';

/**
 * S-11: /api/monitoring/client-error kötüye kullanım sınırları (saf; birim testlerinde doğrudan içe aktarılır).
 * Uç nokta kimlik doğrulamasız kalır (herkese açık sayfalardaki hatalar da raporlanır); sınırlar burada.
 */

/** Gövde üst sınırı (bayt). Tarayıcı raporu alan sınırlarıyla en çok ~5,7 KB'tır (src/modules/monitoring/client.ts). */
export const CLIENT_ERROR_MAX_BYTES = 16000;

/** IP özeti başına dakikada en çok 20 rapor; anahtar tablosu 5000'i aşınca sıfırlanır (bellek sınırı) */
export const CLIENT_ERROR_RATE = { max: 20, windowMs: 60_000, maxKeys: 5000 } as const;

/** Alan sınırları: bilinmeyen alanlar atılır (rapora çerez / başlık taşınamaz) */
export const clientErrorSchema = z.object({
  message: z.string().max(1000),
  name: z.string().max(100).optional(),
  stack: z.string().max(4000).optional(),
  digest: z.string().max(100).optional(),
  path: z.string().max(500).optional(),
  source: z.enum(['window', 'promise', 'boundary']).optional(),
});

function sameHost(value: string, host: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.host === host;
  } catch {
    return false;
  }
}

/**
 * İstek aynı kaynaktan mı? Sec-Fetch-Site: cross-site her durumda ret. Origin varsa Host ile aynı olmalı; yoksa Referer;
 * ikisi de yoksa yalnız tarayıcının Sec-Fetch-Site: same-origin işareti kabul edilir. Hiçbir işaret yoksa ret.
 */
export function clientErrorOriginAllowed(headers: Headers): boolean {
  if (headers.get('sec-fetch-site') === 'cross-site') return false;
  const host = (headers.get('host') ?? '').trim().toLowerCase();
  if (!host) return false;
  const origin = headers.get('origin');
  if (origin) return sameHost(origin, host);
  const referer = headers.get('referer');
  if (referer) return sameHost(referer, host);
  return headers.get('sec-fetch-site') === 'same-origin';
}

/**
 * Gövdeyi en çok `max` bayt okur. Bildirilen Content-Length sınırı aşıyorsa hiç okumaz; bildirilmemiş ya da yanlış
 * bildirilmişse okuma sınırı aşan ilk parçada kesilir. Sınır aşılırsa null.
 */
export async function readBodyLimited(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Bellek içi sabit pencere hız sınırı (sunucu örneği başına; veritabanı gerektirmez). Dönen işlev anahtar sınırı aştıysa
 * true döner. Tablo `maxKeys`'e ulaşınca önce süresi dolmuş kayıtlar, tablo yine doluysa yeni
 * anahtar sınırlı sayılır (mevcut sayaçlar silinmez; çok sayıda farklı anahtarla sınır sıfırlanamaz).
 */
export function createFixedWindowLimiter(opts: {
  max: number;
  windowMs: number;
  maxKeys: number;
}): ((key: string, now?: number) => boolean) & { size(): number; has(key: string): boolean } {
  const hits = new Map<string, { count: number; start: number }>();
  const limited = (key: string, now = Date.now()): boolean => {
    const entry = hits.get(key);
    if (!entry || now - entry.start > opts.windowMs) {
      if (hits.size >= opts.maxKeys) {
        for (const [k, v] of hits) if (now - v.start > opts.windowMs) hits.delete(k);
        // Tablo hâlâ canlı kayıtlarla doluysa yeni anahtar reddedilir (kapalı başarısızlık): mevcut sayaçlar silinmez
        if (hits.size >= opts.maxKeys) return true;
      }
      hits.set(key, { count: 1, start: now });
      return false;
    }
    entry.count += 1;
    return entry.count > opts.max;
  };
  return Object.assign(limited, { size: () => hits.size, has: (key: string) => hits.has(key) });
}
