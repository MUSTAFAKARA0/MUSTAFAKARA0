import { isIP } from 'node:net';

/**
 * İstemci IP adresini istek başlıklarından okuyan TEK yardımcı (S-10). Hız sınırı, IP özeti ve sunum ziyaretçi
 * anahtarı yalnız bunu kullanır; src/ altında başka hiçbir dosya bu başlıkları okumaz (birim testi denetler).
 *
 * Öncelik (ilk geçerli IP kazanır):
 *   1. x-forwarded-for — Vercel bu başlığı kendisi yazar ve istemcinin gönderdiğini ezer (belgelenmiş taklit
 *      koruması); listeyse İLK adres istemcidir.
 *   2. x-real-ip — Vercel'de 1 ile aynıdır; Vercel dışı ters vekillerde (nginx vb.) yedek.
 *   3. x-vercel-forwarded-for — Vercel'de 1 ile aynıdır. İstemci değerinin ezildiği belgede açıkça yazmadığı için
 *      SON sıradadır: yalnız 1 ve 2 yoksa kullanılır (taklit edilmiş değer önceliği ele geçiremez).
 *   4. Hiçbiri geçerli değilse UNKNOWN_CLIENT_IP ('unknown') — eski davranışla aynı yedek.
 *
 * Geçerlilik: değer net.isIP ile IPv4/IPv6 olarak doğrulanır; çöp/boş değer bir sonraki kaynağa düşer (çöp metin
 * özetlenip ayrı bir "kişi" sayılmaz). "[::1]:443" ve "1.2.3.4:5678" biçimlerindeki bağlantı noktası atılır.
 * Büyük/küçük harf korunur: üretimde aynı istemci için özet değerleri değişmez.
 *
 * Vercel dışında (yerel geliştirme) bu başlıkların hepsi istemci tarafından yazılabilir; bu yardımcı yalnız
 * Vercel arkasında güvenilirdir.
 */
export const UNKNOWN_CLIENT_IP = 'unknown';

/** Öncelik sırasıyla okunan başlıklar (küçük harf; Headers.get büyük/küçük harfe duyarsızdır) */
export const CLIENT_IP_HEADERS = ['x-forwarded-for', 'x-real-ip', 'x-vercel-forwarded-for'] as const;

type HeaderReader = { get(name: string): string | null | undefined };

/** Tek bir başlık değerinden ilk adresi alır; geçerli IP değilse null döner. */
export function parseClientIp(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  let ip = value.split(',')[0]?.trim() ?? '';
  if (!ip) return null;
  // [IPv6]:port veya [IPv6]
  const bracket = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(ip);
  if (bracket) ip = bracket[1];
  // IPv4:port (IPv6'da birden çok ':' olduğundan yalnız tek ':' içeren değerde)
  else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(ip)) ip = ip.slice(0, ip.indexOf(':'));
  return isIP(ip) ? ip : null;
}

/** İstemci IP adresi; belgelenen öncelikle, bulunamazsa UNKNOWN_CLIENT_IP. */
export function clientIp(headers: HeaderReader): string {
  for (const name of CLIENT_IP_HEADERS) {
    const ip = parseClientIp(headers.get(name));
    if (ip) return ip;
  }
  return UNKNOWN_CLIENT_IP;
}
