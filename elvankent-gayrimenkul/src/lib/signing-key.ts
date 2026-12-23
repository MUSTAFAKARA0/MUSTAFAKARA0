import 'server-only';
import { serverEnv } from '@/lib/server-env';

/**
 * Sunucu imzalarının (HMAC) ortak anahtarı: platform oturum alanı (session.ts), site önizleme belirteci (preview.ts) ve
 * alan adı doğrulama kodu (verification.ts). Amaç ayrımını her çağıranın mesaj öneki sağlar ("eg-scope|", "eg-site-preview|",
 * "eg-domain-verify|").
 *
 *  - `APP_SIGNING_SECRET` tanımlıysa yalnız o kullanılır: Supabase anahtarı yenilenince imzalar değişmez.
 *  - Tanımlı değilse (ya da boşsa) önceki davranış birebir sürer: SUPABASE_SERVICE_ROLE_KEY, o da yoksa IP_HASH_SALT.
 *  - 32 karakterden kısaysa anahtar YOKTUR (SUNUM_ZIYARETCI_ANAHTARI ile aynı kural): zayıf imza üretilmez, eski anahtara da
 *    sessizce dönülmez; imza isteyen işlemler kapalı kalır ve bir kez hata loglanır. Vercel derlemesi bu değeri zaten
 *    durdurur (next.config.ts).
 */
export const SIGNING_SECRET_MIN_LENGTH = 32;

let warned = false;

/** Ayrı sır yokken kullanılan anahtar (yalnız geriye uyum) */
export function legacySigningKey(): string | null {
  return serverEnv.supabaseServiceRoleKey || serverEnv.ipHashSalt || null;
}

export function signingKey(): string | null {
  const secret = serverEnv.appSigningSecret;
  if (!secret) return legacySigningKey();
  if (secret.length >= SIGNING_SECRET_MIN_LENGTH) return secret;
  if (!warned) {
    warned = true;
    console.error(`[guvenlik] APP_SIGNING_SECRET en az ${SIGNING_SECRET_MIN_LENGTH} karakter olmalı: imza üretilmiyor (platform girişi, site önizlemesi ve alan adı doğrulaması kapalı).`);
  }
  return null;
}

/** Yalnız birim testleri için: uyarı durumunu sıfırlar */
export function __resetSigningWarningForTests(): void {
  warned = false;
}
