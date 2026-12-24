import 'server-only';
import { cache } from 'react';
import { cacheTags } from '@/lib/cache-tags';
import { showsDemoNotice } from '@/lib/site-env';
import { createServiceClient } from '@/lib/supabase/server';
import { isMarkedReal } from './real-office-mark';

/**
 * Bu ofiste demo şeridi kapalı mı? Yalnız "gerçek ofis" diye işaretlenen ofiste (real-office-mark.ts) true; her belirsizlikte
 * (tablo yok, anahtar yok, hata) false → şerit görünür. Şeridin zaten olmadığı ortamda (üretim) sorgu yapılmaz.
 * Sonuç ofis etiketiyle 5 dk saklanır (kiracı verisiyle aynı).
 */
export const isRealOffice = cache(async (orgId: string): Promise<boolean> => {
  if (!showsDemoNotice()) return false;
  const db = createServiceClient({ tags: [cacheTags.tenants, cacheTags.org(orgId)], revalidateSeconds: 300 });
  if (!db) return false;
  const { data, error } = await db.from('org_feature_grants').select('enabled, expires_at').eq('organization_id', orgId).eq('feature_key', 'org.demo').maybeSingle();
  return !error && isMarkedReal(data);
});
