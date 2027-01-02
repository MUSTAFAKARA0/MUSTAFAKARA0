import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isAuthRetryableFetchError, type User } from '@supabase/supabase-js';
import { signingKey } from '@/lib/signing-key';
import type { DB } from '@/lib/supabase/server';

/**
 * E-postadaki şifre bağlantısının hangi hesaba ait olduğu. Bağlantı açılınca bu tarayıcıda başka bir hesabın oturumu
 * varsa önce kişiye sorulur (/admin/auth/onay). Kodun sahibi kod kullanılmadan öğrenilemediği için bağlantıya hesabı ve
 * kodu birlikte imzalayan bir etiket eklenir: etiket açık oturumun hesabını doğruluyorsa soru sorulmaz. Etiketi olmayan
 * bağlantı (eski ya da başka yoldan üretilmiş) açık oturum varken sorulur; oturum yoksa etikete bakılmaz.
 */
export const ACCOUNT_LINK_PARAM = 'hesap';

export function accountLinkTag(userId: string, tokenHash: string): string | null {
  const key = signingKey();
  return key && userId && tokenHash ? createHmac('sha256', key).update(`eg-account-link|${userId}|${tokenHash}`).digest('base64url') : null;
}

export function accountLinkMatches(tag: string | null, userId: string, tokenHash: string | null): boolean {
  const expected = tokenHash ? accountLinkTag(userId, tokenHash) : null;
  if (!expected || !tag) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(tag);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Şifre yenileme bağlantısının sonuna eklenen etiket; anahtar yoksa boş (bağlantı yine çalışır) */
export function accountLinkSuffix(userId: string | undefined, tokenHash: string): string {
  const tag = userId ? accountLinkTag(userId, tokenHash) : null;
  return tag ? `&${ACCOUNT_LINK_PARAM}=${tag}` : '';
}

/** Bu tarayıcıdaki açık oturumun hesabı; oturum yoksa null. Auth sunucusuna ulaşılamazsa 'unknown' (oturum yok sayılmaz). */
export async function openSessionUser(supabase: DB): Promise<User | 'unknown' | null> {
  const { data, error } = await supabase.auth.getUser();
  if (isAuthRetryableFetchError(error) || error?.status === 429) return 'unknown';
  // Geçersiz ya da süresi dolmuş oturum, oturum yok demektir
  if (error || !data.user) return null;
  return data.user;
}
