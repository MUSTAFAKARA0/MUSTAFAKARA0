/**
 * P6 · Webhook imza doğrulama çekirdeği (saf; ağ ve veritabanı yok).
 *
 *  - İmza HAM gövde üzerinden hesaplanır (JSON yeniden yazılmaz: alan sırası/boşluk imzayı bozar).
 *  - HMAC-SHA256; karşılaştırma sabit zamanlı (timingSafeEqual), uzunluklar önce eşitlenir.
 *  - Gövde boyutu üst sınırı (varsayılan 64 KB) aşılırsa imza hesaplanmaz.
 *  - Sır eksik ya da kısaysa doğrulama BAŞARISIZ olur (güvenli kapanma).
 *  - Dönen sonuçta sır, beklenen imza ya da gelen imza YOKTUR; yalnız neden kodu.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const MAX_WEBHOOK_BYTES = 64 * 1024;
export const MIN_SECRET_LENGTH = 32;

export type SignatureFailure = 'missing_secret' | 'body_too_large' | 'missing_signature' | 'malformed_signature' | 'bad_signature';
export type SignatureCheck = { ok: true } | { ok: false; reason: SignatureFailure };

export interface VerifyInput {
  rawBody: string;
  signature: string | null | undefined;
  secret: string | null | undefined;
  encoding?: 'hex' | 'base64';
  maxBytes?: number;
}

const HEX_64 = /^[0-9a-f]{64}$/i;
const BASE64_32 = /^[A-Za-z0-9+/]{43}=$/;

export function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function hmacSha256(secret: string, rawBody: string, encoding: 'hex' | 'base64' = 'hex'): string {
  return createHmac('sha256', secret).update(rawBody, 'utf8').digest(encoding);
}

export function verifyHmacSha256(input: VerifyInput): SignatureCheck {
  const encoding = input.encoding ?? 'hex';
  const maxBytes = input.maxBytes ?? MAX_WEBHOOK_BYTES;
  const secret = typeof input.secret === 'string' ? input.secret : '';
  if (secret.length < MIN_SECRET_LENGTH) return { ok: false, reason: 'missing_secret' };
  if (typeof input.rawBody !== 'string' || Buffer.byteLength(input.rawBody, 'utf8') > maxBytes) return { ok: false, reason: 'body_too_large' };
  let sig = typeof input.signature === 'string' ? input.signature.trim() : '';
  if (!sig) return { ok: false, reason: 'missing_signature' };
  if (sig.toLowerCase().startsWith('sha256=')) sig = sig.slice(7);
  if (encoding === 'hex' ? !HEX_64.test(sig) : !BASE64_32.test(sig)) return { ok: false, reason: 'malformed_signature' };
  const given = Buffer.from(encoding === 'hex' ? sig.toLowerCase() : sig, encoding);
  const expected = createHmac('sha256', secret).update(input.rawBody, 'utf8').digest();
  if (given.length !== expected.length) return { ok: false, reason: 'malformed_signature' };
  return timingSafeEqual(given, expected) ? { ok: true } : { ok: false, reason: 'bad_signature' };
}

export type BodyRead = { ok: true; text: string } | { ok: false; reason: 'too_large' | 'unreadable' };

/**
 * İstek gövdesini en çok `maxBytes` bayta kadar okur; Content-Length beyanı ya da akış sınırı aşarsa okumayı keser.
 * Gövde UTF-8 metin olarak döner (imza bu metin üzerinden doğrulanır).
 */
export async function readBodyWithLimit(request: Request, maxBytes: number = MAX_WEBHOOK_BYTES): Promise<BodyRead> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, reason: 'too_large' };
  if (!request.body) return { ok: true, text: '' };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: 'too_large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)) };
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
}
