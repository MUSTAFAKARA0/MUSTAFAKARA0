import 'server-only';
import { headers } from 'next/headers';
import { contactKeyOf, isAutomated, visitorKeyOf } from './core';

/**
 * P4 Akıllı Sunum · sunucu tarafı. Gizli anahtar SUNUM_ZIYARETCI_ANAHTARI (en az 32 karakter) yalnız sunucudadır;
 * IP_HASH_SALT yeniden kullanılmaz (amaç ayrımı). Anahtar yoksa etkileşimli uçlar kapalıdır; sunum yine okunur.
 */
const secret = () => (process.env.SUNUM_ZIYARETCI_ANAHTARI ?? '').trim();

export const presentationSecretReady = (): boolean => secret().length >= 32;

export async function requestVisitor(): Promise<{ visitor: string; userAgent: string; automated: boolean }> {
  const h = await headers();
  // Vercel istemci IP'sini kendi başlığında verir (istemci değiştiremez); yoksa proxy zincirinin ilk adresi
  const ip = h.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const userAgent = (h.get('user-agent') ?? '').slice(0, 400);
  return {
    visitor: visitorKeyOf(secret(), ip, userAgent),
    userAgent,
    automated: isAutomated(userAgent, h.get('sec-purpose') ?? h.get('purpose') ?? h.get('x-purpose') ?? h.get('x-moz')),
  };
}

export const requestContact = (phone: string, email: string): string | null => contactKeyOf(secret(), phone, email);
