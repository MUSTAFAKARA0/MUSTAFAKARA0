import 'server-only';
import { cache } from 'react';
import { cacheTags } from '@/lib/cache-tags';
import { isSupabaseConfigured } from '@/lib/env';
import { createPublicClient } from '@/lib/supabase/server';

/**
 * KARAYS'ın ofislere gösterilen iletişim yolları (Platform › KARAYS ayarları; tanıtım sayfasındaki herkese açık profille aynı
 * kaynak ve önbellek etiketi). Boş alan boş kalır: uydurma e-posta ya da numara üretilmez.
 */
export interface PlatformContactInfo {
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
}

export const getPlatformContact = cache(async (): Promise<PlatformContactInfo> => {
  if (!isSupabaseConfigured()) return { email: null, phone: null, whatsapp: null };
  const { data, error } = await createPublicClient([cacheTags.karay], 300).rpc('public_platform_profile', undefined, { get: true });
  const row = error ? null : data?.[0];
  return { email: row?.contact_email || null, phone: row?.contact_phone || null, whatsapp: row?.whatsapp || null };
});
